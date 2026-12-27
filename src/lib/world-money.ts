/**
 * Every amount an alert prints, in any country's spelling.
 *
 * The launch money reader knows ISO codes, symbols and the launch markets.
 * Banks elsewhere write "R1,200.00", "500 сум", "MT 1.250,00", "K500",
 * "Bs 45", "12.500 đ", "kr. 249,-" or no unit at all. A spelling that means
 * different money in different places ("Rs", "kr", "$", "дин", "ريال", a lone
 * "K" or "P") is read only as the person's own country's, or their ledger's,
 * never guessed. Separators are judged by the currency's own decimals; a
 * figure that reads two ways keeps both readings and is never chosen.
 *
 * Identifiers are not money: masked tails, references, dates, clocks,
 * percentages, phone numbers and rounded offers ("5K", "2 lakh") stay out.
 */
import { currencyMinorUnits } from '@/lib/currency-metadata';
import { restWord } from '@/lib/bank-amount-tokens';
import { endsWithName, figureBefore, isNameWithMoneyWord, isPayeeCode, isUnitOfFigureBefore, sharesSign, signOwner } from '@/lib/money-sign';
import { WORLD_COUNTRIES } from '@/lib/world-alert-data.generated';
import { asciiDigits } from '@/lib/world-fold';

export interface WorldMoneyValue { currency: string; minorUnits: string; exponent: number }

export interface WorldFigure {
  /** The whole amount in the original text, with its unit and sign. */
  start: number;
  end: number;
  /** The digits alone. */
  from: number;
  to: number;
  /** The unit as printed, or null for a bare number. */
  unit: string | null;
  value: WorldMoneyValue | null;
  /** More than one entry only when the separators read two ways; none when its digits fit no reading ("812.40 JPY") or its unit no currency. */
  readings: WorldMoneyValue[];
  /** Money of a known currency whose digits cannot be trusted. */
  garbled?: true;
  /** Several readings, and nobody but the reader can say which: whose money it is, or which of two numbers was paid. No other reader's word counts either. */
  doubt?: true;
  /** "Lidl 21 500 kr": what the figure is worth when its first group belongs to the word before it. */
  apart?: WorldMoneyValue[];
  /** "UGX 10,373.04": the whole shillings of a figure that prints hundredths nobody can pay. Good enough for what is left, never for what was paid. */
  rounded?: WorldMoneyValue;
  sign: -1 | 0 | 1;
}

export interface WorldMoneyContext { country: string | null; ledgerCurrency: string | null;
  /** Where a notification's title ends and its text begins: "COOP 365" over "249,00 kr" is not 365 249. */
  titleEnd?: number }

interface Unit { text: string; folded: string | null; currency: string; scale: number; letters: boolean; before: boolean; after: boolean; loose: boolean }
/** `wholeOnly`: the small coins of this money are no longer used, so a comma can only group (Iraq's "IQD 12,500"). */
interface Style { grouping: string; decimals: string; wholeOnly?: boolean }
interface Place extends Style { currency: string; written: string[]; where: string }
/** `before` by their last letter and `after` by their first: only those can stand at a given place. */
interface Units { before: Unit[]; after: Unit[]; byLast: Map<string, Unit[]>; byFirst: Map<string, Unit[]>; home: Place | null; local: Set<string> }

const place = (code: string | null): Place | null => {
  const row = code ? WORLD_COUNTRIES[code] : undefined;
  if (!row) return null;
  const [currency, written, where, grouping, decimals] = row.split('~');
  return { currency, written: written.split('|'), where, grouping: grouping ?? '', decimals: decimals ?? '', wholeOnly: currency === 'IQD' };
};

/** Symbols that name one currency wherever they are printed. */
const SYMBOLS: Readonly<Record<string, string>> = {
  '€': 'EUR', '£': 'GBP', '₹': 'INR', '₦': 'NGN', '₩': 'KRW', '₺': 'TRY', '₫': 'VND', '₱': 'PHP', '฿': 'THB', '₵': 'GHS', '₽': 'RUB', '₴': 'UAH',
  '₸': 'KZT', '₼': 'AZN', '₾': 'GEL', '৳': 'BDT', '₪': 'ILS', '₡': 'CRC', '₲': 'PYG', '₭': 'LAK', '₮': 'MNT', '؋': 'AFN', '៛': 'KHR', '֏': 'AMD',
  '⃁': 'SAR', 'US$': 'USD', '$ US': 'USD', '$US': 'USD', '$ CA': 'CAD', '$CA': 'CAD', '$ CAN': 'CAD', '$ (CA)': 'CAD', '$(CA)': 'CAD', '$AU': 'AUD', '$NZ': 'NZD', '$HK': 'HKD', '$b': 'BOB', 'U$S': 'USD', 'u$s': 'USD', 'USD$': 'USD', 'A$': 'AUD',
  'U$D': 'USD', 'u$d': 'USD', 'Us$': 'USD', 'us$': 'USD', 'U.S.$': 'USD', '$us': 'USD', '$Us': 'USD', '$usd': 'USD', 'Bds$': 'BBD', 'BDS$': 'BBD', 'G$': 'GYD', 'L$': 'LRD', 'CI$': 'KYD', 'SI$': 'SBD',
  'AU$': 'AUD', 'CA$': 'CAD', 'NZ$': 'NZD', 'HK$': 'HKD', 'NT$': 'TWD',
  'S$': 'SGD', 'E£': 'EGP', '£E': 'EGP', '$U': 'UYU', 'Bs.S': 'VES', 'Bs.D': 'VES', 'R$': 'BRL', 'MX$': 'MXN', 'RD$': 'DOP', 'J$': 'JMD', 'TT$': 'TTD', 'BZ$': 'BZD', 'EC$': 'XCD', 'N$': 'NAD', 'FJ$': 'FJD',
  'د.إ': 'AED', 'ر.س': 'SAR', 'د.ك': 'KWD', 'د.ب': 'BHD', 'ر.ع': 'OMR', 'ر.ق': 'QAR', 'ج.م': 'EGP', 'د.ع': 'IQD', 'د.م': 'MAD', 'د.ت': 'TND', 'د.ج': 'DZD',
  '人民币': 'CNY', '人民幣': 'CNY', '港币': 'HKD', '港幣': 'HKD', '港元': 'HKD', '新台幣': 'TWD', '新臺幣': 'TWD', '美元': 'USD', '欧元': 'EUR', '歐元': 'EUR',
  '日元': 'JPY', '日圓': 'JPY', '円': 'JPY', '원': 'KRW', '달러': 'USD', 'ドル': 'USD', 'ユーロ': 'EUR', 'บาท': 'THB', 'zł': 'PLN', 'Kč': 'CZK', 'GH₵': 'GHS',
  'دينار أردني': 'JOD', 'دينار اردني': 'JOD', 'دينار كويتي': 'KWD', 'دينار عراقي': 'IQD', 'دينار بحريني': 'BHD', 'ريال سعودي': 'SAR', 'ريال قطري': 'QAR',
  'ريال عماني': 'OMR', 'درهم إماراتي': 'AED', 'درهم اماراتي': 'AED', 'جنيه مصري': 'EGP', 'دولار': 'USD', 'يورو': 'EUR',
  'جنيه إسترليني': 'GBP', 'جنيه استرليني': 'GBP', 'ليرة تركية': 'TRY', 'ليره تركيه': 'TRY', 'ليرة لبنانية': 'LBP', 'ليرة سورية': 'SYP', 'درهم مغربي': 'MAD', 'دينار تونسي': 'TND',
  'دينار ليبي': 'LYD', 'دينار جزائري': 'DZD', 'ريال يمني': 'YER', 'روبية هندية': 'INR', 'روبية باكستانية': 'PKR', 'فرنك سويسري': 'CHF', 'ين ياباني': 'JPY', 'يوان صيني': 'CNY',
};
/** "6 ريالات عمانية", "60 ريالا عمانيا": behind a number both words take other endings. */
const ARABIC_COUNTED: Readonly<Record<string, readonly [string, string]>> = {
  ريال: ['ريالات', 'ريالا'], دينار: ['دنانير', 'دينارا'], درهم: ['دراهم', 'درهما'], جنيه: ['جنيهات', 'جنيها'], فرنك: ['فرنكات', 'فرنكا'], ليرة: ['ليرات', 'ليرة'], روبية: ['روبيات', 'روبية'],
};
const NAMES_AND_SIGNS: Readonly<Record<string, string>> = { ...SYMBOLS, دولارات: 'USD', دولارا: 'USD',
  ...Object.fromEntries(Object.entries(SYMBOLS).flatMap(([text, currency]) => {
    const [kind, whose] = text.split(' '); const forms = whose && Object.hasOwn(ARABIC_COUNTED, kind) ? ARABIC_COUNTED[kind] : null; const plain = whose?.replace(/ة$/, '');
    // "7.250 ديناراً كويتياً", "دينارًا كويتيًا": the same with its vowel signs, before the last letter or behind it.
    const signed = forms && forms[1].endsWith('ا') ? [[`${kind}ا\u064b ${plain}ا\u064b`, currency], [`${kind}\u064bا ${plain}\u064bا`, currency]] : [];
    return forms ? [[`${forms[0]} ${plain}ة`, currency], [`${forms[1]} ${plain}${forms[1].endsWith('ة') ? 'ة' : 'ا'}`, currency], ...signed] : [];
  })) };
/** The money people meet abroad, spelled out in the reader's own language. */
const SPELLED: Readonly<Record<string, string>> = {
  EUR: 'euro|euros|eura|euroa|euron|eurot|eurá|eurách|eurami|euró|eurót|evra|evrov|evrur|evrum|evrar|eiro|eurų|eurai|eurus|avro|yevro|евро|євро|еура|ευρώ|ευρω|ევრო|եվրո|אירו|יורו|یورو|यूरो|ইউরো|ยูโร|유로',
  USD: 'American dollars|dollars américains|dólares estadounidenses|dólares americanos|dolares americanos|US-Dollar|ABD doları|ABD Doları|Amerikan doları|불|US dollars|US dollar|US Dollars|US Dollar|U.S. dollars|dollars US|dollar US|dólares US|dollars (US)|US DLLS|US DLS|dollars|dollar|dollari|dollaria|dollarit|dollár|dollárt|dólares|dolares|dólar|dolar|dolara|dolary|dolarów|dolarů|dolarov|dolári|dolarja|dolarjev|dolari|долларов|доллара|доллар|доларів|долари|долар|долара|δολάρια|დოლარი|დოლარის|դոլար|דולר|דולרים|دلار|डॉलर|ডলার|ดอลลาร์|米ドル|美金|đô la|đô la Mỹ',
  GBP: 'British pounds|britische Pfund|İngiliz sterlini|livres britanniques|pounds sterling|pound sterling|pounds|sterlin|sterline|libras esterlinas|livres sterling|Pfund|funtów|фунтов|фунтів|파운드|ポンド|英鎊|英镑|ปอนด์|לירות שטרלינג|پوند',
  JPY: 'yenes|yen|иен|йен|єн|엔|日幣|日币|เยน|ین',
  CNY: 'yuan|юаней|юань|위안|人民元|หยวน|RMB', TRY: 'Turkish lira|livres turques|türkische Lira|турецких лир|лир|lira turca|liras turcas', RUB: 'российских рублей|рублей|рубля|рубль|rubles|rublos|rubli|rublių|rubļu|rubel|루블|ルーブル',
  BGN: 'лв.|лв|лева|лев|leva|levs',
  CHF: 'Schweizer Franken|Franken|francs suisses|franchi svizzeri|Swiss francs|francos suizos|швейцарских франков', SEK: 'Swedish kronor|Swedish krona|couronnes suédoises|schwedische Kronen|coronas suecas|Ruotsin kruunua|svenska kronor|svenske kroner', NOK: 'Norwegian kroner|Norwegian krone|couronnes norvégiennes|norwegische Kronen|coronas noruegas|Norjan kruunua|norske kroner|norska kronor', DKK: 'Danish kroner|Danish krone|couronnes danoises|dänische Kronen|coronas danesas|Tanskan kruunua|danske kroner|danska kronor',
  CAD: 'Canadian dollars|dollars canadiens|kanadische Dollar|dólares canadienses|Kanada doları',
  NZD: 'New Zealand dollars', SGD: 'Singapore dollars', HKD: 'Hong Kong dollars',
  AUD: 'Australian dollars|dollars australiens|australische Dollar|dólares australianos|Avustralya doları',
  CZK: 'Czech koruna|Czech crowns|couronnes tchèques|tschechische Kronen|coronas checas',
  PLN: 'Polish zloty|Polish zlotys|zlotys polonais|polnische Zloty',
  INR: 'Indian rupees|roupies indiennes|indische Rupien',
  EGP: 'Egyptian pounds|livres égyptiennes|ägyptische Pfund',
  DZD: 'dinars algériens|dinar algérien|Algerian dinars',
  TND: 'dinars tunisiens|dinar tunisien|Tunisian dinars',
  KWD: 'dinars koweïtiens|Kuwaiti dinars',
  MAD: 'dirhams marocains|dirham marocain|Moroccan dirhams|dirhams marroquíes',
  AED: 'dirhams émiratis|UAE dirhams|Emirati dirhams',
  SAR: 'riyals saoudiens|Saudi riyals',
  PEN: 'S/.|S/',
  CLP: 'CLP$',
  COP: 'COP$',
  ARS: 'ARS$',
  MXN: 'MXN$',
  UYU: 'UYU$',
  PAB: 'B/.',
};
const POUNDS = new Set(['GBP', 'EGP', 'SDG', 'SSP', 'SYP', 'LBP', 'FKP', 'GIP', 'SHP']);
/** "جنيه استرليني", "دولار كندي", "دينار ليبي": the word after a name several countries share says whose money it is. */
const NATIONS: Readonly<Record<string, string>> = {
  استرليني: 'GBP', مصري: 'EGP', سوداني: 'SDG', امريكي: 'USD', اميركي: 'USD', كندي: 'CAD', استرالي: 'AUD', نيوزيلندي: 'NZD', سنغافوري: 'SGD', سعودي: 'SAR', قطري: 'QAR', عماني: 'OMR',
  يمني: 'YER', ايراني: 'IRR', اماراتي: 'AED', مغربي: 'MAD', كويتي: 'KWD', بحريني: 'BHD', اردني: 'JOD', عراقي: 'IQD', ليبي: 'LYD', تونسي: 'TND', جزائري: 'DZD', صربي: 'RSD',
  تركي: 'TRY', لبناني: 'LBP', سوري: 'SYP', هندي: 'INR', باكستاني: 'PKR', سويسري: 'CHF', سويدي: 'SEK', نرويجي: 'NOK', دنماركي: 'DKK', صيني: 'CNY', ياباني: 'JPY',
};
const nationAfter = (source: string, end: number): { currency: string; end: number } | null => {
  // "12 ريالاً عمانياً": printed with its vowel signs, the unit may end behind the place where its letters were found.
  const word = /^(?:ا?[\u064b-\u0652]+ا?)?[ \u00a0](?:ال)?((?:\p{Script=Arabic}[\u064b-\u0652]*){4,11})(?!\p{L})/u.exec(source.slice(end, end + 24));
  const spelled = word?.[1].replace(/[\u064b-\u0652]/g, '').replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/[ةه]$/, '');
  // "12 ريالا عمانيا": behind a number the word takes another ending.
  const name = spelled && [spelled, spelled.replace(/ا$/, '')].find((form) => Object.hasOwn(NATIONS, form));
  return word && name ? { currency: NATIONS[name], end: end + word[0].length } : null;
};
/** ISO codes that are also ordinary capital-letter words: only at home, or on a figure printed like money. */
const WORD_CODES = new Set(['ALL', 'TRY', 'TOP', 'CUP', 'MAD', 'SOS', 'COP', 'PEN', 'GEL', 'BAM', 'MOP', 'LAK', 'RON', 'BOB', 'MUR', 'SRD', 'PAB', 'BIF']);
const DOLLARS = new Set(['USD', 'CAD', 'AUD', 'NZD', 'SGD', 'HKD', 'TWD', 'MXN', 'ARS', 'CLP', 'COP', 'UYU', 'DOP', 'JMD', 'TTD', 'BBD', 'BSD', 'BZD', 'XCD', 'GYD', 'SRD', 'FJD', 'SBD', 'WST', 'TOP', 'NAD', 'LRD', 'BND', 'NIO', 'BRL', 'CUP', 'PAB', 'CVE', 'KYD', 'BMD']);
/** Money its own people call dollars. "45.60 dólares" in Mexico, Chile or Brazil are American ones. */
const CALLED_DOLLAR = new Set(['USD', 'CAD', 'AUD', 'NZD', 'SGD', 'HKD', 'TWD', 'JMD', 'TTD', 'BBD', 'BSD', 'BZD', 'XCD', 'GYD', 'SRD', 'FJD', 'SBD', 'NAD', 'LRD', 'BND', 'KYD', 'BMD', 'ZWG']);
/** "US dollars", "dólares americanos", "美金", "British pounds": named in full, so never the reader's own dollar or pound. */
const NAMED_IN_FULL = /americ|américain|estadounid|^U\.?S\.?[ -]| US$|^ABD|Amerikan|^[米美]|Mỹ|\(US\)$|^brit|İngiliz|^livres brit|sterling|esterlin|российск/iu;
/** Mexico's short word for them: "45.60 DLS", "$45.60 dlls". */
const SHORT_DOLLARS = ['dls', 'DLS', 'Dls', 'dlls'];
/** Codes banks still print for today's money. */
const OLD_CODES: Readonly<Record<string, string>> = { CNH: 'CNY', RUR: 'RUB', ANG: 'XCG', VED: 'VES', MXP: 'MXN', GHC: 'GHS', TRL: 'TRY', NIS: 'ILS', NTD: 'TWD', ECD: 'XCD' };
/** Replaced at another value (1,250,000 BYR became 125.00 BYN): money, but never today's, so it gets no reading. */
const WITHDRAWN = new Set(['BYR', 'MRO', 'STD', 'ZMK', 'SLL', 'VEB', 'VEF', 'MZM', 'ROL', 'BGL', 'AZM', 'TMM', 'SDD', 'ZWD', 'ZWL', 'CUC']);
/**
 * Money on no country's list: a wallet's coins ("100.00 USDT"), Transnistria's roubles, Somaliland's shillings, Cuba's MLC.
 * Beside a figure it is never the ledger's own.
 */
const UNLISTED = /^(?:USDT|USDC|USDE|FDUSD|PYUSD|TUSD|BUSD|EURC|BTC|XBT|SATS?|sats?|ETH|BNB|XRP|LTC|BCH|DOGE|SHIB|MATIC|AVAX|RUP|PRB|SLSH|SLS|MLC)$/;
/** "5,92 RUP … 988,04 RUP": three capitals behind the sum and behind the balance too are a currency, whether anyone lists it or not. */
const NO_UNIT = /^(?:VAT|TAX|GST|IVA|TVA|FEE|BAL|POS|ATM|REF|DEB|CRE|CRD|NET|TOT|TTC|HTG)$/;
const standsBehindTwo = (source: string, code: string): boolean => /^[A-Z]{3}$/.test(code) && !NO_UNIT.test(code) &&
  [...source.matchAll(new RegExp(`\\d[.,]\\d{2}[ \\u00a0]?${code}(?![\\p{L}\\d])`, 'gu'))].length > 1;
/** Languages that hang case endings straight onto the unit ("so'mga", "теңгеге", "euroa"). */
const SUFFIXING = new Set(['UZ', 'KZ', 'KG', 'AZ', 'TM', 'MN', 'TR', 'FI', 'EE', 'HU', 'GE', 'AM']);
const LETTER = /\p{L}/u;
const CASED = /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{Script=Georgian}]/u;
const UNSPACED = /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const GAP = /[ \u00a0\u2007\u2009\u200e\u200f\u202a-\u202f\u061c\u2066-\u2069\u3000]/;
const TOMAN = /^(?:تومان|تومن|toman)$/iu;
/**
 * Korean and Japanese write "4,560원", "45ドル", never the other way round: "환불 4,560원" is a refund ("환불"), not dollars ("불"). So does Mexico
 * "249.00 M.N.": "Tarjeta M.N. 123" is the card for national money and its digits.
 */
const BEHIND_ONLY = /^(?:[\p{Script=Hangul}\p{Script=Katakana}ー]+|M\.?N\.?)$/u;

/** "$", "kr", "Rs", "ريال": more than one country's money is written with it. A code ("USD") never is. */
const owners = new Map<string, Set<string>>();
export const isSharedSign = (unit: string): boolean => {
  if (!owners.size) for (const row of Object.values(WORLD_COUNTRIES)) {
    const [currency, written] = row.split('~');
    for (const text of written.split('|')) owners.set(text, (owners.get(text) ?? new Set()).add(currency));
  }
  return !(/^[A-Z]{3}$/.test(unit) && currencyMinorUnits(unit) !== null) && (owners.get(unit)?.size ?? 0) > 1;
};

/** Large and small letter alike; "Σ" is "ς" at the end of a word. */
const sameLetter = (letter: string): string => { const small = letter.toLowerCase(); return small === 'ς' ? 'σ' : small[small.length - 1] ?? small; };
const grouped = (units: readonly Unit[], letter: (text: string) => string): Map<string, Unit[]> => {
  const groups = new Map<string, Unit[]>();
  for (const unit of units) { const key = sameLetter(letter(unit.text)); const group = groups.get(key); if (group) group.push(unit); else groups.set(key, [unit]); }
  return groups;
};
const NO_UNITS: readonly Unit[] = [];
const cache = new Map<string, Units>();
const unitsFor = ({ country, ledgerCurrency }: WorldMoneyContext): Units => {
  const key = `${country ?? ''}|${ledgerCurrency ?? ''}`;
  const known = cache.get(key);
  if (known) return known;
  const units = new Map<string, Unit>();
  const add = (text: string, currency: string, where = 'x', loose = false) => {
    if (!units.has(text)) units.set(text, { text, folded: /^(?:\p{L}{4,}|[\p{L}.-]+ [\p{L}. -]{2,})$/u.test(text) ? text.toLowerCase() : null, currency, scale: TOMAN.test(text) ? 10 : 1, letters: LETTER.test(text), before: where !== 'a' && !BEHIND_ONLY.test(text), after: where !== 'b', loose });
  };
  const home = place(country);
  const spelled = (source: Place | null, code: string | null) => {
    if (!source) return;
    for (const text of source.written) {
      const iso = text.toUpperCase();
      // "USD" printed in Panama or El Salvador is dollars, not the local name for them.
      const currency = /^[A-Z]{3}$/.test(text) && iso !== source.currency && currencyMinorUnits(iso) !== null ? iso : source.currency;
      // "€" and "$" stand on either side everywhere; a lone "K" or "р" only where the country writes it.
      const letters = [...text].filter((ch) => LETTER.test(ch)).length;
      const short = letters > 0 && letters < 3;
      // "AED. 500.00", but "902,118 VND. Thu phi …": behind the figure the dot ends the sentence.
      const dotted = /^\p{Lu}{2,3}\.$/u.test(text) && source.written.includes(text.slice(0, -1));
      add(text, currency, dotted ? 'b' : short ? source.where : 'x', !!code && SUFFIXING.has(code));
    }
  };
  // Balboas and dollars are one-to-one in Panama and both are written "$".
  if (home?.currency === 'PAB' && ledgerCurrency !== 'PAB') add('$', 'USD');
  // At home "$" is the national dollar; the ledger's own spelling comes next.
  spelled(home, country);
  // "45,60 Dhs" is what Morocco writes too; elsewhere it is Dubai's.
  if (home?.currency === 'MAD') for (const text of ['Dhs', 'dhs', 'DHs']) add(text, 'MAD');
  if (ledgerCurrency && ledgerCurrency !== home?.currency) {
    for (const code of Object.keys(WORLD_COUNTRIES)) {
      const other = place(code);
      if (other?.currency === ledgerCurrency && other.currency !== 'EUR') { spelled(other, code); break; }
    }
  }
  for (const [sign, codes] of [['₨', 'INR PKR LKR NPR MUR SCR'], ['﷼', 'IRR SAR QAR OMR YER'], ['₤', 'GBP EGP LBP SYP']]) {
    const own = [home?.currency, ledgerCurrency].find((code) => code && codes.includes(code));
    if (own) add(sign, own);
  }
  // "45,60 ¤": the euro sign after a text was sent in the wrong alphabet.
  if (home) add('¤', home.currency);
  // "E25.00": and the letter that stands for it where the alphabet has no such sign.
  if (home?.currency === 'EUR') add('E', 'EUR', 'b');
  // "R 88,50", "R¤ 99,90": so does "R$" there.
  if (home?.currency === 'BRL') { add('R¤', 'BRL', 'b'); add('R', 'BRL', 'b'); }
  // "120.00 EU": how an Israeli card company writes euros.
  if (home?.currency === 'ILS') add('EU', 'EUR', 'a');
  const yuan = home?.currency === 'CNY' || ledgerCurrency === 'CNY';
  add('¥', yuan ? 'CNY' : 'JPY'); add('￥', yuan ? 'CNY' : 'JPY');
  if (yuan) add('元', 'CNY');
  for (const [text, currency] of Object.entries(NAMES_AND_SIGNS)) add(text, currency);
  // "45,60 euro w LIDL", "45.60달러", "450 рублей": money of another country, spelled out. The country's own dollar, pound or rouble comes first.
  for (const [currency, words] of Object.entries(SPELLED)) {
    const own = home && ((currency === 'USD' && (CALLED_DOLLAR.has(home.currency) || (home.currency === 'PAB' && ledgerCurrency === 'PAB'))) || (currency === 'GBP' && POUNDS.has(home.currency)) || (currency === 'RUB' && home.currency === 'BYN')) ? home.currency : currency;
    for (const text of words.split('|')) add(text, NAMED_IN_FULL.test(text) ? currency : own);
  }
  if (home && DOLLARS.has(home.currency) && !CALLED_DOLLAR.has(home.currency)) for (const text of SHORT_DOLLARS) add(text, 'USD');
  for (const text of ['C$', 'c$']) add(text, home?.currency === 'NIO' ? 'NIO' : 'CAD');
  // "45.60 US $". In front of the figure money-sign.ts reads it, for "TOYS R US $45.60" names a shop.
  for (const text of ['US $', 'U.S. $']) add(text, 'USD', 'a');
  add('$', ledgerCurrency && DOLLARS.has(ledgerCurrency) ? ledgerCurrency : 'USD', 'x');
  const sorted = [...units.values()].sort((a, b) => b.text.length - a.text.length);
  const before = sorted.filter((unit) => unit.before); const after = sorted.filter((unit) => unit.after);
  const built: Units = { before, after, byLast: grouped(before, (text) => text[text.length - 1]), byFirst: grouped(after, (text) => text[0]), home,
    local: new Set([home?.currency, ledgerCurrency].filter((code): code is string => !!code)) };
  if (cache.size > 12) cache.clear();
  cache.set(key, built);
  return built;
};

/** Local spellings of every country's money, for a figure in a currency this person's country does not use. */
let everywhere: Map<string, Set<string>> | null = null;
/** "د.إ.", "R.O.", "đ", "रु": those a plain run of letters does not catch. */
const uneven = new Set<string>();
const spelledAbroad = (text: string): Set<string> | undefined => {
  if (!everywhere) {
    everywhere = new Map();
    for (const code of Object.keys(WORLD_COUNTRIES)) {
      const row = place(code)!;
      for (const written of row.written) {
        const key = written.toLowerCase().replace(/\.$/, '');
        // "ID", "LE", "km", "din" are words far more often than dinars, pounds or marks; Vietnam's "TK" is an account.
        if (([...key].filter((ch) => LETTER.test(ch)).length < 2 && !/^(?:[A-Za-z]\$|đ|원|円|रु|रू)$/.test(key)) || /^[A-Z]{3}$/.test(written) || /^(?:id|le|la|de|da|ar|km|so|do|st|mt|mts|mk|sh|db|lt|pt|tk|din|fr|ks)$/.test(key)) continue;
        if (!/^\p{L}{2,}$|[$\d(),]/u.test(key)) uneven.add(written.replace(/\.$/, ''));
        const known = everywhere.get(key);
        if (known) known.add(row.currency); else everywhere.set(key, new Set([row.currency]));
      }
    }
  }
  return everywhere.get(text.toLowerCase().replace(/\.$/, ''));
};
/** Every currency's own signs, wherever they are met: "R" for ZAR, "P" for PHP, "kr." for DKK, "MX$" for MXN. */
let signs: Map<string, Set<string>> | null = null;
const plainSign = (text: string): string => text.toLowerCase().replace(/\.$/, '');
const isSignOf = (sign: string, code: string): boolean => {
  if (sign === '$' || sharesSign(sign, code)) return sharesSign(sign, code);
  if (!signs) {
    signs = new Map();
    const rows = Object.keys(WORLD_COUNTRIES).map((country) => place(country)!);
    for (const [text, currency] of [...Object.entries(NAMES_AND_SIGNS), ...rows.flatMap((row) => row.written.map((text) => [text, row.currency] as const))]) {
      if (!/^[A-Z]{3}$/.test(text)) signs.set(currency, (signs.get(currency) ?? new Set<string>()).add(plainSign(text)));
    }
  }
  return !!signs.get(code)?.has(plainSign(sign));
};
/** "ZAR R 45.60", "PKR ₨45.60", "MXNMX$45.60" and "45.60 $ COP", "45.60 R ZAR": a code with its own sign between it and the figure. */
const CODE_THEN_SIGN = /(?<![\p{Script=Latin}\p{N}])([A-Z]{3})\)?(?::?[ \u00a0]{0,2}|\.)([^\s\d()[\]:;,+\-−–]{1,5})$/u;
const SIGN_THEN_CODE = /^[ \u00a0]{0,2}([^\s\d()[\]:;,+\-−–]{1,5}?)[ \u00a0]{0,2}\(?([A-Z]{3})(?![\p{L}\p{N}])\)?(?![ \u00a0]{0,2}(?:\p{Sc}|[A-Z]{1,2}\$)?[ \u00a0]?\d)/u;
/**
 * "325,69 kr SEK", "12 zł", "Rs 500" outside South Asia: a unit that is not this country's own. One possible
 * currency, or one named beside it, settles it; otherwise the figure stays money of an unknown kind, never the ledger's.
 */
const foreignUnit = (source: string, from: number, to: number): { start: number; end: number; text: string; currency: string | null } | null => {
  // "₨45.60" in Germany, "₿0.5": a money sign nobody here writes. Whose it is, only the reader can say. "5¢" are cents.
  // So is a sign with letters nobody knows, "$b 45.60" or "45.60 X$Y".
  const mark = /(?!¢)\p{Sc}(?:[A-Za-z]{1,3}\.?)?[ \u00a0]?$/u.exec(source.slice(Math.max(0, from - 6), from)); const behind = /^[ \u00a0]?(?:[A-Za-z]{1,3}\.?)?(?!¢)\p{Sc}(?![ \u00a0]?[+\-−–]?\d)/u.exec(source.slice(to, to + 8));
  if (mark) return { start: from - mark[0].length, end: from, text: mark[0].trim(), currency: null };
  if (behind) return { start: to, end: to + behind[0].length, text: behind[0].trim(), currency: null };
  const before = /(?<![\p{L}\d])([\p{L}]{2,7}\.?):?[ \u00a0]?$/u.exec(source.slice(Math.max(0, from - 10), from));
  const after = /^[ \u00a0]?([\p{L}]{2,7}\.?)(?![\p{L}\d])/u.exec(source.slice(to, to + 10));
  const spots: [text: string, start: number, end: number, behind: boolean][] = [];
  if (after) spots.push([after[1], to + after[0].length - after[1].length, to + after[0].length, true]);
  if (before) spots.push([before[1], from - before[0].length, from, false]);
  spelledAbroad('');
  const right = trimmed(source, to, 1, 2); const left = trimmed(source, from, -1, 2);
  const cents = /[.,]\d{2}/.test(source.slice(from, to));
  for (const text of uneven) {
    // "PAGO Q.R. 1234", "DHAKA B.D. 1207": two Latin letters with full stops are money only beside an amount with cents.
    if (!cents && /^[A-Z]\./.test(text)) continue;
    if (source.startsWith(text, right) && !/^\.?\p{L}/u.test(source.slice(right + text.length, right + text.length + 2))) spots.push([text, right, right + text.length, true]);
    const start = left - text.length - (source[left - 1] === '.' ? 1 : 0);
    if (start >= 0 && source.startsWith(text, start) && start + text.length + (source[left - 1] === '.' ? 1 : 0) === left && !/[\p{L}\d]/u.test(source[start - 1] ?? ' ')) spots.push([text, start, from, false]);
  }
  for (const [text, start, end, isBehind] of spots) {
    // "mts 297714402", "rand 1207": a word in small letters names foreign money behind its figure, never in front of a bare number.
    if (!isBehind && !cents && /^\p{Ll}{3,}$/u.test(text)) continue;
    if (isBehind && (ONTO_NEXT.test(source.slice(end)) || (/^\d+$/.test(source.slice(from, to)) && (NEXT_FIGURE.test(source.slice(end)) || NEXT_WHOLE.test(source.slice(end)))))) continue;
    // "25,00 RUP.": the full stop ends the sentence.
    const code = text.replace(/\.$/, '');
    if (UNLISTED.test(code) || (isBehind && cents && standsBehindTwo(source, code))) return { start, end: isBehind ? end - text.length + code.length : end, text: code, currency: null };
    const currencies = spelledAbroad(text);
    if (!currencies) continue;
    const near = /^[ \u00a0(]{0,2}([A-Z]{3})(?![A-Za-z])/.exec(source.slice(isBehind ? end : to))?.[1] ?? /(?<![A-Za-z])([A-Z]{3})[ \u00a0]?$/.exec(source.slice(Math.max(0, start - 5), start))?.[1];
    return { start, end, text, currency: near && currencies.has(near) ? near : currencies.size === 1 ? [...currencies][0] : null };
  }
  return null;
};
/** "وخصم 114 من محفظتك": taken from, or put into, the reader's own wallet or account: money even without its unit. */
const OWN_WALLET_BEFORE = /(?:خصم|سحب|[إا]يداع|[إا]ضاف[ةه]|تحويل)\s+(?:مبلغ\s+)?$/u;
const OWN_WALLET_AFTER = /^\s+(?:من|[إا]ل[يى]|في|ل)\s*(?:محفظ|حساب|رصيد)ت?ك(?!\p{L})/u;
/** "Ana te envió 6400, …", "tu recarga de 64000 en tu …": some wallets never print a unit; a whole number behind these words, and before a stop or "from", is money. */
const TOLD_BEFORE = /(?<!\p{L})(?:te\s+(?:envi[óo]|transfiri[óo]|pag[óo]|mand[óo])|enviaste|recibiste|pagaste|retiraste|recargaste|transferiste|enviou(?:-lhe)?|recebeu|pagou|recarga\s+de|you\s+(?:have\s+)?(?:received|sent|paid)|sent\s+you|t['’]a\s+envoy[ée]|vous\s+avez\s+(?:re[çc]u|envoy[ée])|hai\s+(?:ricevuto|inviato)|umepokea|umetuma)\s+$/iu;
const TOLD_AFTER = /^\s*(?:[,.;!](?!\d)|$|\n)|^\s+(?:en|a|al|de|del|desde|con|por|from|to|at|em|para|via|on|da|kutoka|kwa)(?!\p{L})/iu;
/** Whether a text holds such a sum: the only one it has may have no other sign of money. */
export const tellsWholeSum = (source: string): boolean => [...source.matchAll(/(?<![\p{Nd}.,])\p{Nd}{3,9}(?!\p{Nd}|[.,]\p{Nd})/gu)].some((figure) => !/^(?:19|20)\d\d$/.test(figure[0]) &&
  TOLD_BEFORE.test(source.slice(Math.max(0, figure.index - 32), figure.index)) && TOLD_AFTER.test(source.slice(figure.index + figure[0].length)));
/** "Amount: 2000", "المبلغ 2000": the label says it is money. */
const AMOUNT_LABEL = /(?<!\p{L})(?:amount|amt|sum|المبلغ|مبلغ|сумма|summa|сума|importe|monto|montant|betrag|valor|importo|tutar|miktar|jumlah|nominal|kwota|[cč][aá]stka|suma|bedrag|belopp|bel[øo]b|iznos|износ|összeg|ποσό|金額|金额|금액|จำนวนเงิน|จำนวน|số tiền|so tien|राशि)\s?[:=]\s?$/iu;

/** "CLP$45.600", "Gs. 45.000" from a bank abroad: money whose own country groups with the full stop and never uses it for hundredths. */
let pointed: Set<string> | null = null;
const groupsWithPoint = (currency: string | null): boolean => {
  if (!currency || currency === 'EUR') return false;
  if (!pointed) {
    const all = Object.keys(WORLD_COUNTRIES).map((code) => place(code)!);
    const plain = new Set(all.filter((row) => !row.grouping.includes('.') || row.decimals.includes('.')).map((row) => row.currency));
    pointed = new Set(all.map((row) => row.currency).filter((code) => !plain.has(code)));
  }
  return pointed.has(currency);
};

const codeCurrency = (text: string, local: ReadonlySet<string>, moneyShaped: boolean): string | null => {
  const upper = text.toUpperCase();
  if (text === upper && WITHDRAWN.has(upper)) return upper;
  const current = OLD_CODES[upper] ?? upper;
  if (currencyMinorUnits(current) === null) return null;
  if (WORD_CODES.has(current)) return text === upper && (local.has(current) || moneyShaped) ? current : null;
  if (text === upper) return current;
  return local.has(current) || current === 'USD' || current === 'EUR' || current === 'GBP' ? current : null;
};

/** "金额AB58.00元", "Amount: AB58.00 EUR": letters where the figure should open. That is a number of something. */
const LABELLED_NUMBER = /(?:金额|金額|금액|مبلغ|(?<!\p{L})(?:[Aa]mount|AMOUNT|[Aa]mt|AMT|[Ii]mporte|[Mm]onto|[Vv]alor|[Mm]ontant|[Bb]etrag|[Ii]mporto|[Tt]utar|[Сс]умма))\s?[:：]?\s?[A-Z]{1,6}$/u;
/** "Gate P3200", "Level P3", "Ref K500": a bay, a floor or a number, not pesos or kwacha. */
/** "Na-load na ang P100", "You paid P250": the words that lead to a sum. A lone "P250" is a parking bay or a form. */
const LEADS_TO_PESOS = /(?<![\p{L}\d])(?:ng|ang|nang|na|halagang|of|for|sent|send|paid|pay|received|got|worth|your|with|amount(?:ing)?(?:\s+to)?|spent|charged|credited|debited|deducted|added|loaded|and|at|may|kang|mong|[+:-])\s?$/iu;
const A_PLACE = /(?<!\p{L})(?:gate|level|floor|lvl|lot|slot|zone|room|unit|terminal|block|blk|bay|platform|building|bldg|tower|parking|basement|route|exit|counter|table|seat|pump|lane|phase|stand|stall|shop|store|site|no|nr|num|number|ref|code|id|serial|model|type|class)\.?[ \u00a0:#-]{0,2}$/iu;
interface UnitHit { start: number; end: number; currency: string; scale: number; text: string }
const isCode = (text: string): boolean => /^[A-Z]{3}$/.test(text) && currencyMinorUnits(OLD_CODES[text] ?? text) !== null;
const printed = (source: string, unit: Unit, start: number): boolean => start >= 0 && (source.startsWith(unit.text, start) ||
  (unit.folded !== null && source.slice(start, start + unit.text.length).toLowerCase() === unit.folded));
const unitBefore = (source: string, end: number, units: Units, moneyShaped: boolean): UnitHit | null => {
  for (const unit of units.byLast.get(sameLetter(source[end - 1] ?? '')) ?? NO_UNITS) {
    const start = end - unit.text.length;
    if (!printed(source, unit, start)) continue;
    const prior = source[start - 1] ?? ' ';
    // "بـSR 2500": an Arabic particle written onto a Latin unit.
    if (LETTER.test(unit.text[0]) && (LETTER.test(prior) || /\d/.test(prior)) && !UNSPACED.test(unit.text[0]) && !(/[A-Za-z]/.test(unit.text[0]) && (/[\u0620-\u064a]/.test(prior) || UNSPACED.test(prior)))) continue;
    // "COP$45.000", "AR$4.500,00": the code before the sign says whose dollar it is.
    const whose = unit.text === '$' ? /(?<![A-Za-z])([A-Z]{2,3})$/.exec(source.slice(Math.max(0, start - 4), start))?.[1] : undefined;
    const dollar = whose && (whose.length === 3 ? codeCurrency(whose, units.local, true) : WORLD_COUNTRIES[whose]?.split('~')[0]);
    if (whose && dollar && DOLLARS.has(dollar)) return { start: start - whose.length, end, currency: dollar, scale: 1, text: `${whose}$` };
    // "JA$450", "B$45.60": another country's way to write its dollar. Two countries' way is nobody's here.
    const theirs = unit.text === '$' ? /(?<![A-Za-z])[A-Za-z]{1,3}$/.exec(source.slice(Math.max(0, start - 4), start))?.[0] : undefined;
    const who = theirs ? spelledAbroad(`${theirs}$`) : undefined;
    if (theirs && who) return who.size === 1 ? { start: start - theirs.length, end, currency: [...who][0], scale: 1, text: `${theirs}$` } : null;
    if (unit.text.length === 1 && unit.letters && !moneyShaped && A_PLACE.test(source.slice(Math.max(0, start - 14), start))) continue;
    if (((unit.text === 'E' && unit.currency === 'EUR') || (unit.text === 'R' && unit.currency === 'BRL')) && !/^(?:\d{1,3}(?:[.,]\d{3})+|\d+)[.,]\d{2}(?![\d.,]?\d)/.test(source.slice(end + (unit.text === 'R' && source[end] === ' ' ? 1 : 0), end + 17))) continue;
    if (unit.text.length === 1 && unit.letters && (/[.'’/_*#]/.test(prior) || (prior === '-' && /[\p{L}\d]/u.test(source[start - 2] ?? ' ')))) continue;
    return { start, end, currency: unit.currency, scale: unit.scale, text: unit.text };
  }
  const code = /(?<![A-Za-z\d])([A-Za-z]{3})\.?$/.exec(source.slice(Math.max(0, end - 5), end));
  const currency = code ? codeCurrency(code[1], units.local, moneyShaped) : null;
  return code && currency ? { start: end - code[0].length, end, currency, scale: 1, text: code[1] } : null;
};
const unitAfter = (source: string, start: number, units: Units, moneyShaped: boolean): UnitHit | null => {
  for (const unit of units.byFirst.get(sameLetter(source[start] ?? '')) ?? NO_UNITS) {
    if (!printed(source, unit, start) || (unit.text === 'EU' && !moneyShaped)) continue;
    // "Tarjeta 1234 $U 45,60": here the dollar sign opens a longer one.
    const longer = unit.text === '$' ? units.before.find((other) => /^\$\p{L}/u.test(other.text) && printed(source, other, start) && !LETTER.test(source[start + other.text.length] ?? ' ')) : undefined;
    if (longer) return { start, end: start + longer.text.length, currency: longer.currency, scale: longer.scale, text: longer.text };
    // "Card 1234 $MXN 45.60": so does a sign with its code, when a figure follows the two.
    const coded = /^\p{Sc}$/u.test(unit.text) ? /^[ \u00a0]?([A-Z]{3})(?=\.?[ \u00a0]{0,2}\d)/.exec(source.slice(start + unit.text.length, start + unit.text.length + 9)) : null;
    if (coded && isCode(coded[1]) && isSignOf(unit.text, coded[1])) return { start, end: start + unit.text.length + coded[0].length, currency: coded[1], scale: 1, text: coded[1] };
    let end = start + unit.text.length;
    const last = unit.text[unit.text.length - 1];
    if (LETTER.test(last) && !UNSPACED.test(last)) {
      const tail = /^['’]?\p{L}*/u.exec(source.slice(end))![0];
      if (tail && !(unit.loose && unit.text.length >= 3 && tail.length <= 4) && !(tail === 'ا' || tail === 'اً') && !/^['’]/.test(tail)) continue;
      if (/\d/.test(source[end] ?? '') && !unit.letters) continue;
      end += unit.loose ? tail.length : 0;
    }
    if (UNSPACED.test(last) && unit.text.length === 1 && !/^[円원元]$/.test(last) && UNSPACED.test(source[end] ?? ' ')) continue;
    return { start, end, currency: unit.currency, scale: unit.scale, text: unit.text };
  }
  // "45.60 EC$", "45.60 AU$": a dollar with its country's letters, here behind the figure.
  const lettered = /^[A-Za-z]{1,3}\$(?![ \u00a0]?\d)/.exec(source.slice(start, start + 6))?.[0];
  const turned = lettered && units.before.find(({ text }) => text === lettered);
  if (turned) return { start, end: start + lettered.length, currency: turned.currency, scale: turned.scale, text: turned.text };
  const code = /^([A-Za-z]{3})(?![A-Za-z])/.exec(source.slice(start, start + 4));
  const currency = code ? codeCurrency(code[1], units.local, moneyShaped) : null;
  return code && currency ? { start, end: start + 3, currency, scale: 1, text: code[1] } : null;
};

/** "Amount (USD): 45.60", "45.60 (US$)": the unit stands in brackets. `at` is the edge next to the figure. */
const boxedUnit = (source: string, at: number, step: 1 | -1, units: Units): UnitHit | null => {
  const behind = step === 1;
  if (source[behind ? at : at - 1] !== (behind ? '(' : ')')) return null;
  const inside = trimmed(source, at + step, step, 1);
  const hit = behind ? unitAfter(source, inside, units, false) : unitBefore(source, inside, units, false);
  if (!hit) return null;
  const edge = trimmed(source, behind ? hit.end : hit.start, step, 1);
  if (source[behind ? edge : edge - 1] !== (behind ? ')' : '(')) return null;
  return behind ? { ...hit, start: at, end: edge + 1 } : { ...hit, start: edge - 1, end: at };
};

/** Every reading the separators allow for this currency, most natural first. */
export const readWorldDigits = (raw: string, exponent: number, style: Style | null, elsewhere: Style | null = null): string[] => {
  const text = raw.replace(/[\u00a0\u2007\u2009\u202f]/g, ' ').replace(/[’٬]/g, (ch) => (ch === '٬' ? ',' : "'")).replace(/٫/g, '.').replace(/،/g, ',');
  const parts = text.split(/[.,' ]/);
  const marks = text.replace(/\d/g, '');
  if (parts.some((part) => !part) || parts[0].length > 15) return [];
  const minor = (whole: string, fraction: string): string | null => {
    if (fraction.length > exponent) {
      if (!/^0*$/.test(fraction.slice(exponent))) return null;
      fraction = fraction.slice(0, exponent);
    }
    const digits = (whole + fraction.padEnd(exponent, '0')).replace(/^0+(?=\d)/, '');
    return digits.length <= 15 ? digits : null;
  };
  const keep = (values: (string | null)[]): string[] => [...new Set(values.filter((value): value is string => value !== null))];
  if (!marks) return keep([minor(parts[0], '')]);
  const grouped = (groups: string[]): boolean => {
    const rest = groups.slice(1);
    if (!/^\d{1,3}$/.test(groups[0]) || !rest.length || rest[rest.length - 1].length !== 3) return false;
    // 12,34,567 (South Asia) or 1,234,567.
    return rest.every((group) => group.length === 3) || (rest.length > 1 && groups[0].length <= 2 && rest.slice(0, -1).every((group) => group.length === 2));
  };
  const last = marks[marks.length - 1];
  const fraction = parts[parts.length - 1];
  const kinds = new Set(marks);
  if (kinds.size > 1) {
    const lead = parts.slice(0, -1);
    if (marks.indexOf(last) !== marks.length - 1 || new Set(marks.slice(0, -1)).size !== 1 || !/[.,]/.test(last)) {
      return kinds.size === 2 && grouped(parts) ? keep([minor(parts.join(''), '')]) : [];
    }
    return grouped(lead) && fraction.length <= 3 ? keep([minor(lead.join(''), fraction)]) : [];
  }
  // Where the full stop is the decimal mark, "QAR 1.500" and "KWD 1.234.500" are no figure anybody can trust.
  const habit = style ?? elsewhere;
  // (Emirates Islamic groups with the Arabic decimal sign, "١٫٥٠٠ درهم"; that one is a thousand and a half.)
  const stray = last === '.' && !raw.includes('٫') && !!habit && habit.decimals.includes('.') && !habit.grouping.includes('.');
  // "KWD 1,234,500", "1.234.500 TND": more than a million dinars, or a mistyped mark before the last three digits.
  // "1.918.00 TL": one mark for the thousands and the hundredths. Two digits behind the last of them are no thousands group.
  if (marks.length > 1 && fraction.length === 2 && exponent === 2 && /[.,]/.test(last) && parts.slice(1, -1).every((group) => group.length === 3) && /^\d{1,3}$/.test(parts[0])) return keep([minor(parts.slice(0, -1).join(''), fraction)]);
  if (marks.length > 1) return !grouped(parts) || stray ? [] : keep([minor(parts.join(''), ''), ...(exponent === 3 && /[.,]/.test(last) && !habit?.wholeOnly ? [minor(parts.slice(0, -1).join(''), fraction)] : [])]);
  if (!/[.,]/.test(last)) return grouped(parts) ? keep([minor(parts.join(''), '')]) : [];
  if (fraction.length !== 3) return fraction.length < 3 ? keep([minor(parts[0], fraction)]) : [];
  // One mark and three digits: "1.250" is a thousand or a three-decimal dinar.
  if (exponent !== 3) return stray || parts[0] === '0' || parts[0].length > 3 ? [] : keep([minor(parts.join(''), '')]);
  const asDecimal = minor(parts[0], fraction);
  const asGroup = parts[0].length <= 3 && parts[0] !== '0' ? minor(parts.join(''), '') : null;
  // Another country's dinar ("KWD 12.500" from a German bank) is clear only where that mark can be nothing but the decimal one.
  if (!style) return asGroup === null || (elsewhere ? elsewhere.decimals.includes(last) && !elsewhere.grouping.includes(last) : last === '.') ? keep([asDecimal]) : keep([asDecimal, asGroup]);
  const decimals = !style.decimals || style.decimals.includes(last);
  const grouping = style.grouping.includes(last);
  // "KWD 12,500" at home is twelve thousand dinars or a mistyped twelve and a half: nobody should guess between them.
  if (last === ',' && grouping && asGroup !== null && !style.wholeOnly) return keep([asGroup, asDecimal]);
  if (asGroup === null || (decimals && !grouping)) return keep([asDecimal]);
  // "45.500 TND": Tunisia groups with the point, yet its card systems print the three decimals behind one. A thousand would carry them too.
  return grouping && !decimals ? keep([style.wholeOnly ? asGroup : asDecimal]) : keep([asDecimal, asGroup]);
};

/** …and "EUR .93", ".800 OMR", which have no zero before their cents. */
const NUMBER = /\d(?:[\d.,'’٬٫،]*\d)?|(?<=(?:(?<![\p{L}\d])[A-Z]{3}|[$€£₹])\s?)\.\d{2,3}(?![\d.,])|(?<![\p{L}\d.,])\.\d{2,3}(?=\s?(?:(?:JOD|KWD|BHD|OMR|TND|LYD|IQD|USD|EUR|GBP|SAR|AED|QAR|EGP)(?![\p{L}\d])|[€£₹]))/gu;
/** "HKD450.00,12/10,SOGO", "EUR 45,60,12.10.26,REWE": a comma parts the fields of a line, and the day follows the amount. */
const DAY_BEHIND = /^(\d{1,3}(?:[.,'’]\d{3})*[.,]\d{2}|\d{1,3}(?:[.,]\d{3})+|\d+),(?=\d{1,2}(?:\/\d{1,2}(?:\/\d{2,4})?|\.\d{1,2}\.\d{2,4}|-\d{1,2}(?:-\d{2,4})?)(?![\d.,]?\d))/;
/** "1𝟚3.45", "12<zero-width>,300.00": digits of a second alphabet or a hidden character inside a figure. Nobody can say what it is. */
const BROKEN_AFTER = /^[.,]?(?:[\u200b-\u200d\u2060-\u2064\ufeff]+[.,]?\p{Nd}|[\u{1d7ce}-\u{1d7ff}])/u;
const BROKEN_BEFORE = /(?:\p{Nd}[.,]?[\u200b-\u200d\u2060-\u2064\ufeff]+[.,]?|[\u{1d7ce}-\u{1d7ff}][.,]?)$/u;
const MASK = /[*•●·xX#…⁎∗＊]/;
/** The three digits behind a comma and a space: a thousands group torn off, or the next thing told. */
const TORN_GROUP = /^,[ \u00a0]\d{3}(?:\.\d{2})?(?![\d,]|\.\d|[ \u00a0]?(?:points?|pts|miles|stars?|coins?|rewards?|bonus|[MGK]B|mins?|minutes|sms|units?|kwh)(?!\p{L}))/iu;
/** Rounded sums are offers, limits in adverts and headlines, never a booked figure. */
const SCALED = /^(?:m|bn|mn)(?![\p{L}\p{N}'’&-])|^[ \u00a0]?(?:(?:k|lakhs?|lacs?|crores?|millions?|mill[óo]n|millones|milh[ãa]o|milh[õo]es|millionen|milion[iye]?|milioni|milion[óo]w|milyon|миллион(?:а|ов)?|мільйон(?:а|ів)?|mln|mio|mrd|bn|juta|jt|ribu|rb|triệu|tr|nghìn|tỷ)(?!\p{L})|cr(?=\s+(?:loan|offer))|тыс|млн|만\s?원|만원|억|万|萬|億|亿|หมื่น|แสน|ล้าน|हज़ार|लाख|करोड़|হাজার|লাখ|ألف|الف|مليون|هزار|میلیون)/iu;
/** "EUR 1.679/l", "12.40 per kg": a price, never what was paid. */
const PER_MEASURE = /^\s?(?:\/|per|pro|je|par|al|por|za|за)\s?(?:l|lt|ltr|lit(?:er|re|ro|ri|ros)s?|л|kg|кг|g|kwh|квтч?|m3|gal(?:lon)?s?|km|miles?|shares?|units?|min(?:ute)?s?)(?!\p{L})/iu;
const NOT_MONEY_AFTER = /^\s?(?:%|٪|℅|°|:\d{2}\b)/;
/** "2 points for every INR 100 spent", "cada $500": the rate of a reward, never what was paid. */
const RATE_BEFORE = /(?<!\p{L})(?:every|each|cada|chaque|ogni|jede[nrs]?|każd\p{L}{1,2}|кажд\p{L}{2,3}|setiap|tiap|mỗi|ทุก\p{M}*|每|لكل|كل)\s*$/iu;
/** "CR A/C 1234 AED 7,500.00", "OTP 432111 AED 1,000.00": the unit after an account's, a card's or a code's digits belongs to the figure behind it. */
const NEXT_FIGURE = /^\s{0,2}[+\-−–]?(\d[\d.,'’]*[.,]\d{2,3})(?!\d|[./:-]\d)/;
const NEXT_WHOLE = /^\s{1,2}([1-9]\d{2,6}|[1-9]\d{0,2}(?:[ \u00a0\u202f]\d{3})+)(?!\d|[.,/:-]\d)/;
/** "STARBUCKS 12345 $4.50", "12/10/2026 NGN4,500.00": a sign or a code written onto the next figure is that figure's, and the number before it is a branch, a day or a clock. */
const ONTO_NEXT = /^\.?[+\-−–]?\d/;
/** "Card 1234 USD $45.60": a code, then a sign with its own figure. */
const SIGN_NEXT = /^\)?:?[ \u00a0]{0,2}([^\s\d()[\]:;,+\-−–]{1,5}?)[ \u00a0]{0,2}\d[\d.,'’]*(?:[ \u00a0]{0,2}([A-Z]{3})(?!\p{L}))?/u;
/** "WALMART 1234 CAD $45.60 on card 9876", "… $45.60 tarjeta *9876", "… $45.60 12/10/2026": the text goes on as it does behind any payment, and no word says that this is the balance or a fee. */
const GOES_ON = new RegExp(String.raw`^[\s.,;)]{0,3}(?:$|(?:cargo\s+a\s+|charged?\s+to\s+|(?:on|with|using|from|by|via|con|com|avec|mit|med|sur|de|auf)\s+)?(?:(?:your|my|the|tu|su|la|el|sua|seu|votre|deiner|ihrer|der)\s+)?(?:(?:credit|debit|visa|mastercard|amex)\s+)?` +
  String.raw`(?:card|visa|mastercard|amex|acc(?:oun)?t|a\/c|tarjeta|cuenta|cart[aã]o|conta|carte|compte|karte|konto|kort|ending|terminada|final)(?!\p{L})|(?:purchase|compra|paid|approved|aprobada)(?!\p{L})|\d{1,2}[/:.-]\d)`, 'iu');
/** The number is the end of a day or a clock: "12/10/2026", "11:50", "Oct 12", "12 Oct 2026". */
const DAY_OR_CLOCK_BEFORE = /\d[/:.-]$|(?<!\p{L})(?:jan|feb|mar|mär|mrz|apr|abr|avr|may|mai|maj|mei|maio|mag|jun|juin|jui|giu|jul|lug|aug|ago|août|sep|set|oct|okt|out|ott|nov|dec|dez|dic|déc|ene|янв|фев|мар|апр|ма[йя]|июн|июл|авг|сен|окт|ноя|дек)\p{L}{0,7}\.?(?:\s\d{1,2},?)?\s$/iu;
/** "12.10.2026", "2026.10.12". */
const WHOLE_DAY = /^(?:\d{1,2}\.\d{1,2}\.(?:19|20)?\d{2}|(?:19|20)\d{2}\.\d{1,2}\.\d{1,2})$/;
const CLOCK_OR_DAY = /^(?:(?:[01]?\d|2[0-3])\.[0-5]\d|(?:0?[1-9]|[12]\d|3[01])\.(?:0[1-9]|1[0-2]))$/;
const NUMBERED_BEFORE = /(?:(?<!\p{L})(?:a\/?c|acc(?:oun)?t?|card|cc|no|number|nr|ending|ends|otp|code|pin|konto|karte|compte|carte|cuenta|cta|tarjeta|conta|cart[aã]o|conto|carta|rekening|rek|kartu|hesap|kart|rachunek|karta|tk)|сч[её]т\p{L}*|карт\p{L}*|حساب\p{L}*|بطاق\p{L}*|رقم|账户|帳戶|账号|卡号|尾号|尾號|口座|カード|계좌|카드|บัญชี|บัตร)\.?\s*(?:(?:no|nr|number|ending|n[°ºo])\.?\s*)?[:#]?\s*$|[\d*•·xX]-$/iu;
/** The end of a clock or a day: "14:30 500 kr", "12/10 150,00 €", "14h30 500 FCFA". The figure behind it is another one. */
const CLOCK_OR_DAY_ENDS = /\d[:/hH-]$/;
/** One word and a space right before the digits, as in "COOP 365 249,00 kr". */
const WORD_BEFORE = /\p{L}[\p{L}\p{M}\d'’&.-]*\s$/u;
/** "K.1 145,60 zł", "PHARMACIE N°5 145,60 €", "SHELL-27 145,60 zł", "АЗС №12 500,00 ₴": a shop's own number. */
const TIED_TO_A_WORD = /(?:\p{L}[.°º-]|[№#°º])$/u;
/** Öre behind a colon, "249:50 kr". No crowns stand behind a clock, and in "14:30 kr 500" they belong to the next figure. */
const ORE_BEHIND_COLON = /^:(\d{2})(?=\s?(?:kr|SEK|NOK|DKK)(?!\p{L})(?!\.?\s?\d))/iu;
/** "*165*S*5000 RWF": the code of the menu the money was sent from stands before the amount. */
const MENU_CODE_BEFORE = /\*\d{3}\*\p{Lu}\*$/u;
/** "1 EURO SHOP", "TUTTO A 1 EURO", "TODO A 10 PESOS": the price every thing has there, in the shop's name. */
const EVERYTHING_AT = /(?<!\p{L})(?:TUTT[OI]|TOUT|TODOS?|TUDO|ALL(?:ES)?|VSE|VŠE|WSZYSTKO|EVERYTHING)(?:\s[AÀZOU]{1,2})?\s$/u;
const SHOP_BEHIND = /^[\s-](?:SHOP|STORE|MARKE?T|TREE|LAND|CITY|CENTER|CENTRE|BAZA+R|BUTI[KC]K?(?:EN)?|MAGASIN|TIENDA|LOJA|NEGOZIO)(?!\p{L})/u;
/** "NT＄１，２８０", "１，２８０元": a comma as wide as a character, inside a figure. In "14:30，450元" and "12日，450元" it parts two of them. */
const WIDE_GROUPS = /(?<![\d/／.．\-－月年日時时分第*＊xX，,]|\d[:：])\d{1,3}(?:，\d{3})+(?!\d)/g;
/** "3万8,500円", "4만 2,000원": the ten-thousands stand in front of their word, and the rest behind it. A round "3万円" is told in offers. */
const MYRIADS = /^\s?[万萬만]\s?(\d{1,3},\d{3}|\d{1,4})(?=\s?[円원元圓])/u;
/** "18€90": the sign stands where the comma would. */
const SIGN_IN_THE_MIDDLE = /^€(\d{2})(?![\d.,:/%]|\s?(?:€|EUR))/;
const trimmed = (source: string, from: number, step: 1 | -1, most: number): number => {
  let at = from;
  for (let used = 0; used < most; used += 1) { const ch = source[step === 1 ? at : at - 1]; if (!ch || !GAP.test(ch)) break; at += step; }
  return at;
};

/** "£1 = €1.15", "1 USD = 83.12 INR", "100 JPY = 0.61 EUR": what a currency is worth. Neither side is money that moved. */
const RATE_QUOTE = /(?:(?:\p{Sc}|(?<!\p{L})[A-Z]{3})\s?1|(?<![\d.,])1\s?(?:\p{Sc}|[A-Z]{3}(?!\p{L}))|(?<![\d.,])100\s?(?:JPY|KRW|HUF|¥|円|원|Ft))(?:[.,]0{1,4})?\s?(?:=|≈|equals)\s?(?:\p{Sc}|[A-Z]{3})?\s?\d[\d.,]*\d/gu;
/** "1 USD = 83.12 INR. Send money now": a rate, and no money beside it. */
export const quotesOnlyARate = (source: string, context: WorldMoneyContext): boolean => source.search(RATE_QUOTE) >= 0 && !scanWorldMoney(source, context).length;

/** Whether the money's unit stands right before or right behind a figure, a sign between them or not. */
const unitBeside = (source: string, from: number, to: number, units: Units): boolean => {
  let left = trimmed(source, from, -1, 2);
  if (/[+\-−–:]/.test(source[left - 1] ?? '')) left = trimmed(source, left - 1, -1, 2);
  return !!unitAfter(source, trimmed(source, to, 1, 2), units, true) || !!unitBefore(source, left, units, true);
};

/**
 * All money figures, in text order. `value` is set only when exactly one
 * reading exists. Bare numbers (no unit) are included when they are printed
 * like money; the caller decides whether anything may use them.
 */
export const scanWorldMoney = (original: string, context: WorldMoneyContext): WorldFigure[] => {
  const source = asciiDigits(original).replace(/[＄￡￦￠]/g, (sign) => '$£₩¢'['＄￡￦￠'.indexOf(sign)])
    .replace(WIDE_GROUPS, (figure) => figure.replace(/，/g, ',')).replace(/(?<=\d)．(?=\d)/g, '.').replace(RATE_QUOTE, (quote) => ' '.repeat(quote.length));
  const units = unitsFor(context);
  const { titleEnd } = context;
  const out: WorldFigure[] = [];
  let previousEnd = 0;
  /** Up to here every number and code belongs to something else already. */
  let settled = 0;
  /** The end of a code that follows a number which may be a branch's, and what was paid if it is not. */
  let unsure = 0; let numberWorth: WorldMoneyValue[] = [];
  NUMBER.lastIndex = 0;
  for (let match = NUMBER.exec(source); match; match = NUMBER.exec(source)) {
    const from = match.index;
    let to = from + match[0].length;
    const day = DAY_BEHIND.exec(source.slice(from, from + 40));
    // "45,10/12": forty-five and ten cents where the comma is the decimal mark.
    if (day && (/[.,]/.test(day[1]) || !units.home?.decimals.includes(','))) to = from + day[1].length;
    const room = titleEnd && from < titleEnd ? titleEnd : source.length;
    // A space groups only whole thousands: "12 500", "1 245 600,50".
    let behindFirst: string | null = null;
    // "O2 456 Kč", "HOTEL F1 250,00 €": a digit that ends a name opens no figure. Neither do the digits a mask leaves, "*234 250,00 zł".
    const written = source[from - 1] ?? ' ';
    const ofAWord = MASK.test(written) && !/\p{L}/u.test(written) ? true : (CASED.test(written) || TIED_TO_A_WORD.test(source.slice(Math.max(0, from - 3), from))) && !unitBefore(source, from, units, true);
    if (/^\d{1,3}$/.test(match[0]) && !ofAWord && !CLOCK_OR_DAY_ENDS.test(source.slice(Math.max(0, from - 2), from))) {
      const more = /^(?:[ \u00a0\u2007\u2009\u202f]\d{3})+(?!\d)(?:[.,]\d{1,3}(?!\d))?/.exec(source.slice(to));
      // "33 849 96 96" and "900 550 118" beside other digit groups are telephone numbers.
      // …but "*1234 1 250,00 zł", "12/10/2026 1 250,00 €" and "R1 250.00 12/10/2026" have the money's own unit beside the whole of it.
      const joined = more && to + more[0].length <= room && !/^\s\d{3}(?:-|\/|:(?!-(?!\d)|\d{2}\s?(?:kr|SEK|NOK|DKK)(?!\p{L})))/iu.test(source.slice(to)) ? to + more[0].length : 0;
      if (more && joined && ((!/^[ \u00a0-]\d/.test(source.slice(joined)) && !/(?:^|[^\p{L}\d-])\d{2,4}[ \u00a0-]$/u.test(source.slice(Math.max(0, from - 7), from))) || unitBeside(source, from, joined, units))) {
        // "ROBOT 46 755 ₽" with the narrow space of a figure in the middle and a plain one behind the name: the bank says itself where the sum begins.
        const tied = /^(?:[\u00a0\u2007\u2009\u202f]\d{3})+(?!\d)/u.test(more[0]) && source[from - 1] === ' ';
        if (more[0][1] !== '0' && !tied && WORD_BEFORE.test(source.slice(Math.max(0, from - 24), from))) behindFirst = more[0].slice(1);
        to += more[0].length;
      }
    }
    const ore = units.home && /^(?:SEK|NOK|DKK)$/.test(units.home.currency) ? ORE_BEHIND_COLON.exec(source.slice(to, to + 12)) : null;
    const myriads = /^[1-9]\d{0,3}$/.test(source.slice(from, to)) ? MYRIADS.exec(source.slice(to, to + 12)) : null;
    const raw = myriads ? String(Number(source.slice(from, to)) * 10_000 + Number(myriads[1].replace(',', ''))) : (source[from] === '.' ? '0' : '') + source.slice(from, to) + (ore ? `,${ore[1]}` : '');
    if (ore) to += 3;
    if (myriads) to += myriads[0].length;
    NUMBER.lastIndex = to;
    if (BROKEN_AFTER.test(source.slice(to, to + 8)) || BROKEN_BEFORE.test(source.slice(Math.max(0, from - 8), from))) {
      out.push({ start: from, end: to, from, to, unit: 'broken', value: null, readings: [], sign: 0, garbled: true });
      previousEnd = to; continue;
    }
    const prior = source[from - 1] ?? ' ';
    const after = source.slice(to, to + 24);
    // "xx1234" and "*1234" are tails; "UGX40,000" and "*165*S*15000 RWF" are not.
    if (MASK.test(prior) && (!/[xX]/.test(prior) || !/\p{L}/u.test(source[from - 2] ?? ' ') || /[xX]/.test(source[from - 2] ?? ' '))) {
      // "金额****58.00元": the digits that are left of a hidden number.
      const paid = prior === '*' && !/[\d*]/.test(source[from - 2] ?? ' ') ? unitAfter(source, trimmed(source, to, 1, 2), units, false) : null;
      if (!paid || /^\s{0,2}\d/.test(source.slice(paid.end)) || (/^\d{4}$/.test(raw) && !MENU_CODE_BEFORE.test(source.slice(Math.max(0, from - 7), from)))) { previousEnd = to; continue; }
    }
    // "+95 75 7712 4543" is a telephone number, and so is one with its middle hidden: "+558 50 *** 94 42".
    const phone = prior === '+' ? /^\d{1,3}(?:[ -]\(?\d{2,5}\)?){2,5}(?!\d|[.,]\d)/.exec(source.slice(from)) ??
      /^\d{1,3}[ -]?\(?\d{2,5}\)?[ -]?[*•xX]{2,5}(?:[ -]?[\d*•xX]{2,5}){1,3}(?!\d|[.,]\d)/.exec(source.slice(from)) : null;
    if (phone && phone[0].replace(/[^\d*•xX]/g, '').length >= 9 && !unitAfter(source, trimmed(source, from + phone[0].length, 1, 2), units, false)) { previousEnd = from + phone[0].length; NUMBER.lastIndex = previousEnd; continue; }
    if (NOT_MONEY_AFTER.test(after) || /^\d{1,2}[:]\d{2}/.test(source.slice(from, from + 5))) { previousEnd = to; continue; }
    const moneyShaped = /[.,' \u00a0]/.test(raw);
    // Cabo Verde writes the decimals after a dollar sign: 1.250$00.
    const escudo = units.home?.currency === 'CVE' ? /^\$(\d{2})(?!\d)/.exec(after) : /^\d{1,3}(?:[ .\u00a0\u202f]\d{3})+$|^\d+$/.test(raw) ? SIGN_IN_THE_MIDDLE.exec(after) : null;
    let signAt = from;
    let sign: -1 | 0 | 1 = 0;
    const readSign = (at: number): number => {
      const direct = source[at - 1] ?? '';
      const spaced = GAP.test(direct) ? source[at - 2] ?? '' : '';
      const mark = /[+\-−–]/.test(direct) ? direct : spaced === '+' || (spaced === '-' && /[):\n]\s?$/.test(source.slice(Math.max(0, at - 4), at - 2))) ? spaced : '';
      if (mark) {
        const start = at - (mark === direct ? 1 : 2);
        const lead = source[start - 1] ?? ' ';
        // "KAVINUKAS +++ €3.10", "CANAL +" over "48,55 €": the sign belongs to the name.
        if (lead === mark || (titleEnd && start < titleEnd && from >= titleEnd)) return at;
        if (!/[\p{L}\d*]/u.test(lead) || UNSPACED.test(lead) || (/[\p{L}]/u.test(lead) && unitBefore(source, start, units, moneyShaped))) { sign = mark === '+' ? 1 : -1; return start; }
      }
      const boxed = /\(\s?([+\-−–])\s?\)\s?$/.exec(source.slice(Math.max(0, at - 6), at));
      if (boxed) { sign = boxed[1] === '+' ? 1 : -1; return at - boxed[0].length; }
      return at;
    };
    signAt = readSign(from);
    const left = trimmed(source, signAt, -1, 2);
    const lead = source[left - 1] === ':' ? trimmed(source, left - 1, -1, 1) : left;
    let before = left >= previousEnd ? unitBefore(source, left, units, moneyShaped) ?? (lead !== left && source.slice(lead - 1, lead) !== ' ' ? unitBefore(source, lead, units, moneyShaped) : null) : null;
    if (!before && left >= previousEnd) {
      before = boxedUnit(source, lead, -1, units);
      // "Account (USD) 1234" is a number of something; "Amount (USD): 500" is not.
      if (before && !moneyShaped && !AMOUNT_LABEL.test(`${source.slice(Math.max(0, before.start - 16), before.start).trimEnd()}:`)) before = null;
    }
    if (before && before.start < previousEnd) before = null;
    const right = trimmed(source, to, 1, 2);
    let after1 = escudo ? { start: to, end: to + 3, currency: escudo[0][0] === '€' ? 'EUR' : 'CVE', scale: 1, text: escudo[0][0] } : unitAfter(source, right, units, moneyShaped) ?? (moneyShaped ? boxedUnit(source, right, 1, units) : null);
    if (after1 && !escudo && (after1.start >= room || (!before && right > to && ONTO_NEXT.test(source.slice(after1.end))))) after1 = null;
    // The code is the sign's behind it, unless that figure brings one along ("500 MXN $28.50 USD").
    const ahead = source.slice(Math.max(0, from - 24), from);
    const aDay = WHOLE_DAY.test(raw); const numbered = aDay || NUMBERED_BEFORE.test(ahead) || DAY_OR_CLOCK_BEFORE.test(ahead);
    const ahead1 = after1 && !before && isCode(after1.text) && /^\d+$/.test(raw) ? SIGN_NEXT.exec(source.slice(after1.end, after1.end + 40)) : null;
    const signed = !!after1 && !!ahead1 && isSignOf(ahead1[1], after1.currency) && !(ahead1[2] && isSignOf(ahead1[1], ahead1[2]));
    // "You spent 500 MXN $28.50" and "45 CAD. $1,250.00 left" are two amounts. In "AMAZON 500 MXN $28.50" the number may be a branch's, or
    // the price and the dollars what the bank made of it: there the reader is asked. "TIM HORTONS 1234 CAD $45.60 on card 9876" is a branch.
    // In "500 MXN $35.00 IVA" and "120 CAD $3.00 FEE" the three capitals are a word, not the figure's code.
    const reach = after1 && ahead1 ? after1.end + (ahead1[2] && !isCode(ahead1[2]) ? ahead1[0].lastIndexOf(ahead1[2]) : ahead1[0].length) : 0;
    const beyond = reach ? source.slice(reach, reach + 96) : '';
    let whose = !signed || !after1 ? null
      : aDay || (numbered && (NUMBERED_BEFORE.test(ahead) ? raw.length > 3 : /\d[/:.-]$/.test(ahead) || /^(?:\d{1,2}|20\d\d)$/.test(raw))) ? 'number' : figureBefore(source.slice(Math.max(0, from - 60), to));
    const own = !!after1 && units.local.has(after1.currency);
    // "… CAD $45.60 Available balance: CAD $900.00": the balance has a figure of its own, so 45.60 is the payment.
    const rest = whose === 'either' ? restWord(beyond) : null;
    if (whose === 'either' && own && endsWithName(ahead) && (rest === 'next' || GOES_ON.test(beyond))) whose = 'number';
    if (whose === 'either' && after1 && raw.length < 8 && (raw.length > 2 || own) && rest !== 'its') {
      unsure = after1.end; numberWorth = readWorldDigits(raw, currencyMinorUnits(after1.currency) ?? 2, null).map((minorUnits) => ({ currency: after1!.currency, minorUnits, exponent: currencyMinorUnits(after1!.currency) ?? 2 }));
      settled = to; previousEnd = to; continue;
    }
    const notIts = whose === 'number';
    if (notIts) { after1 = null; settled = to; }
    /** What the sign by itself would mean here, where nobody but the reader can say whose money it is. */
    let either: string | null = null;
    const front = escudo || left < previousEnd ? null : CODE_THEN_SIGN.exec(source.slice(Math.max(previousEnd, settled, left - 16), left));
    const opens = front ? left - front[0].length : 0;
    // "Your CLP $450.50 bill": pesos have no cents, so the code is a name and the dollars are the reader's own.
    const cannotBe = (code: string): boolean => !readWorldDigits(raw, currencyMinorUnits(code) ?? 2, null, units.home).length;
    if (front && isCode(front[1]) && isSignOf(front[2], front[1]) && !isUnitOfFigureBefore(source.slice(Math.max(settled, opens - 60), opens))) {
      const payee = isPayeeCode(front[1], source.slice(Math.max(settled, opens - 60), opens), source.slice(to, to + 48), context.ledgerCurrency);
      if (!before || (payee !== 'yes' && !(payee === 'maybe' && cannotBe(front[1])))) {
        if (before && (opens < unsure || payee === 'maybe')) either = before.currency;
        before = { start: opens, end: left, currency: front[1], scale: 1, text: front[1] };
      }
    }
    const back = escudo || before ? null : SIGN_THEN_CODE.exec(source.slice(to, to + 18));
    if (back && isCode(back[2]) && isSignOf(back[1], back[2])) after1 = { start: to, end: to + back[0].length, currency: back[2], scale: 1, text: back[2] };
    // "$450.00 DOLLAR TREE": the shop's name, not American money.
    if (before && after1 && isNameWithMoneyWord(source.slice(after1.start, after1.start + 32))) after1 = null;
    if (before && after1 && before.currency !== after1.currency) {
      // "$350.00 USD", "$45.00 CAD": the code says which dollar. "USD 50 EUR 20": the second unit belongs to the next figure.
      const code = isCode(after1.text) && !isCode(before.text); const follows = source.slice(after1.end);
      if (/^\s{0,2}[+\-−–]?\d/.test(follows) && !(code && !/^\s{0,2}[+\-−–]?\d[\d,]*(?:\.\d{1,3})?(?![\d./:-])/.test(follows))) after1 = null;
      // "$45.60 dólares", "£45.60 British pounds": so does the word behind it.
      else if (code || (/^[\p{L}. -]{3,}$/u.test(after1.text) && sharesSign(before.text, after1.currency))) before = { ...before, currency: after1.currency, scale: after1.scale, text: after1.text };
      else if (units.home?.where === 'a' && out.length && out[out.length - 1].end >= before.start - 1) before = null;
    }
    const told = before && !isCode(before.text) && !after1 ? /^\s?\(([A-Z]{3})\)/.exec(after) : null;
    if (before && told && currencyMinorUnits(told[1]) !== null) before = { ...before, currency: told[1], scale: 1 };
    if (before?.text === '$' && !after1 && units.home?.currency !== 'USD' && /^\s?d[óo]lar(?:es)?(?!\p{L})/iu.test(after) && !isNameWithMoneyWord(after.trimStart())) before = { ...before, currency: 'USD' };
    // "USD $45.60", "JPY ¥4,500", "PKR Rs 4,500.00", "$45.60 US": a sign several countries share, and the word that says whose it is.
    const shared = before ?? (escudo ? null : after1);
    const told1 = shared && !isCode(shared.text) ? signOwner(shared.text, before ? source.slice(Math.max(settled, before.start - 60), before.start) : '', source.slice(before ? to : shared.end, (before ? to : shared.end) + 48), context.ledgerCurrency) : null;
    const owner = told1?.doubt && cannotBe(told1.currency) ? null : told1;
    if (owner?.doubt && before) either = before.currency;
    // "Compra en AMAZON US $45.600" in Chile: 45,600 pesos at Amazon US, or as many dollars?
    if (owner && before && /^\d{1,3}(?:[.,]\d{3})+$/.test(raw) && /^U\.?S\.?\s?$/.test(source.slice(before.start - owner.lead, before.start)) && endsWithName(source.slice(Math.max(settled, before.start - 60), before.start - owner.lead))) either = before.currency;
    const ownerEnd = owner?.tail ? (before ? to : shared!.end) + owner.tail : 0;
    if (before && owner) before = { ...before, start: before.start - owner.lead, currency: owner.currency, scale: 1, text: owner.currency };
    else if (after1 && owner) after1 = { ...after1, currency: owner.currency, scale: 1, text: owner.currency };
    // "45.60 dollars USD", "45.60 dollars (CAD)": a word several countries share, and the code that says whose.
    const spelt = after1 && !owner && DOLLARS.has(after1.currency) && /^d[oó]l+ar\p{L}*$/iu.test(after1.text) ? /^[ \u00a0]\(?([A-Z]{3})\)?(?![\p{L}\d]|[ \u00a0]{0,2}(?:\p{Sc}|[A-Z]{1,2}\$)?[ \u00a0]?\d)/u.exec(source.slice(after1.end, after1.end + 16)) : null;
    if (after1 && spelt && DOLLARS.has(spelt[1])) after1 = { ...after1, currency: spelt[1], end: after1.end + spelt[0].length };
    const nation = after1 && /\p{Script=Arabic}/u.test(after1.text) ? nationAfter(source, after1.end) : null;
    if (after1 && nation) after1 = { ...after1, currency: nation.currency, end: nation.end };
    // "Rs. 24,300.00 k obage card eken": Sinhala's "an amount of", behind a sum told to the cent. No thousand is.
    const scaled = SCALED.test(after) && !(/^\s?k(?!\p{L})/iu.test(after) && /\d[.,]\d{2}$/.test(raw) && /[.,]00$|\d[.,]\d{3}[.,]\d{2}$/.test(raw));
    // "Ksh6, 250 from …": six shillings, or six thousand two hundred and fifty? Nobody but the reader can say. "$45, 250 points earned" is clear.
    const torn = before && /^\d{1,3}$/.test(raw) ? TORN_GROUP.exec(after) : null;
    if (before && torn) {
      out.push({ start: before.start, end: to + torn[0].length, from, to, unit: 'broken', value: null, readings: [], sign: 0, garbled: true });
      previousEnd = to + torn[0].length; NUMBER.lastIndex = previousEnd; continue;
    }
    // A number glued to letters is an identifier unless the letters are its unit; in "ACCOUNT020 BHD 50.000" the unit is the next figure's.
    const gluedLeft = !before && /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{Script=Georgian}]/u.test(prior);
    if (gluedLeft && after1 && /^\s{0,2}[+\-−–]?\d/.test(source.slice(after1.end))) after1 = null;
    if (gluedLeft && after1 && LABELLED_NUMBER.test(source.slice(Math.max(0, from - 16), from))) {
      out.push({ start: from, end: after1.end, from, to, unit: 'broken', value: null, readings: [], sign: 0, garbled: true });
      previousEnd = after1.end; NUMBER.lastIndex = previousEnd; continue;
    }
    if (after1 && !before && /^\d{1,3}$/.test(raw) && /^\p{Lu}{3,}$/u.test(source.slice(after1.start, after1.end)) && (EVERYTHING_AT.test(source.slice(Math.max(0, from - 16), from)) || SHOP_BEHIND.test(source.slice(after1.end, after1.end + 12)))) {
      previousEnd = after1.end; NUMBER.lastIndex = previousEnd; continue;
    }
    // An account's digits, a unit and a figure. Without the word "account" before them nobody can say whose the unit is.
    // Where the country writes its unit first ("KES 4,500.00"), the figure behind it has it.
    const first = units.home?.where === 'b' && after1?.currency === units.home.currency;
    const loneNumber = !before && after1 && !escudo && (aDay || (first ? /^\d{1,12}$/ : /^\d{2,12}$/).test(raw) || (first && CLOCK_OR_DAY.test(raw)));
    // "BIGGIE 1234 Gs 950": two whole numbers and one unit between them.
    // "RELAY TERMINAL 1 EUR 12,50": one digit behind a name, and the figure with the cents behind the unit.
    const oneDigit = !loneNumber && !before && after1 && !escudo && /^\d$/.test(raw) && WORD_BEFORE.test(ahead) && /(?<!\p{L})\p{Lu}[\p{Lu}\d'’&.-]+\s$/u.test(ahead) ? /^\s{0,2}(\d[\d.,\s]*[.,]\d{2})(?!\d)/.exec(source.slice(after1.end)) : null;
    // "Card 1234 USD. 45.60": behind a card's digits the full stop belongs to the code.
    const onward = after1 ? source.slice(after1.end + (numbered && source[after1.end] === '.' ? 1 : 0)) : '';
    const second = oneDigit ?? (loneNumber && after1 ? NEXT_FIGURE.exec(onward) ?? (first || numbered ? NEXT_WHOLE.exec(onward) : null) : null);
    if (second && after1 && (first || numbered || units.home?.where !== 'a' || !CLOCK_OR_DAY.test(second[1])) && !unitAfter(source, trimmed(source, after1.end + second[0].length, 1, 2), units, false)) {
      if (!numbered && !(first && /[.,]/.test(second[1]))) out.push({ start: from, end: to, from, to, unit: after1.text, value: null, readings: [], sign, garbled: true });
      previousEnd = to; continue;
    }
    const unit = before ?? after1;
    // "信用卡-4417": a dash that ties a card's digits to the word before them is no minus.
    if (!unit && sign !== 0 && /^\d{3,6}$/.test(raw) && UNSPACED.test(source[signAt - 1] ?? '')) { sign = 0; signAt = from; }
    if (unit && RATE_BEFORE.test(source.slice(Math.max(0, (before?.start ?? from) - 16), before?.start ?? from))) { previousEnd = Math.max(to, before ? to : unit.end); NUMBER.lastIndex = previousEnd; continue; }
    const next = source[to] ?? ' ';
    const gluedRight = !after1 && LETTER.test(next) && !UNSPACED.test(next) && !/^(?:cr|dr)\b/i.test(after);
    if (scaled || PER_MEASURE.test(source.slice(unit === after1 && after1 ? after1.end : to, (unit === after1 && after1 ? after1.end : to) + 16)) || (!unit && (gluedLeft || gluedRight)) || (!unit && /[/_#]/.test(prior)) || /^[/_]\d/.test(after)) { previousEnd = to; continue; }
    if (sign === 0 && before) signAt = readSign(before.start);
    if (sign === 0 && after1 && !before && /^[ \u00a0]?-(?!\s?[\p{L}\d])/u.test(source.slice(after1.end, after1.end + 3)) && !/^[ \u00a0]?-\s/.test(source.slice(after1.end, after1.end + 3))) sign = -1;
    // "BHD 50.000+", "BHD 9.500-": some core systems print the sign last.
    // …and Iran's banks print no unit with it: "10,260,042+".
    if (sign === 0 && moneyShaped && (before || (!after1 && /\d,\d{3}$/.test(raw))) && /^[+\-−](?:\s|$)/.test(after)) sign = after[0] === '+' ? 1 : -1;
    // "45.000,00 TL 1234 nolu hesabınıza": the unit had its figure already.
    const nearby = !unit && !gluedLeft && !gluedRight && !notIts ? foreignUnit(source, from, to) : null;
    const abroad = nearby && nearby.end <= from && nearby.start < previousEnd ? null : nearby;
    if (abroad && abroad.currency === null) {
      out.push({ start: Math.min(signAt, abroad.start), end: Math.max(to, abroad.end), from, to, unit: abroad.text, value: null, readings: [], sign });
      previousEnd = Math.max(to, abroad.end);
      continue;
    }
    // Nordic and Czech round sums: "249,-", "249:-".
    const round = !unit && /^(?:,|:)-/.test(after) && units.home && /^(?:SEK|NOK|DKK|CZK)$/.test(units.home.currency)
      ? { start: to, end: to + 2, currency: units.home.currency, scale: 1, text: ',-' } : null;
    const named = unit ?? (abroad ? { start: abroad.start, end: abroad.end, currency: abroad.currency!, scale: 1, text: abroad.text } : null) ?? round;
    // "¥45.60": yen have no hundredths, so the sign is the yuan's. "¥45.00" may be either.
    const hit = named && named.currency === 'JPY' && /^[¥￥]$/.test(named.text) && /\.(?!00)\d{2}$/.test(raw) ? { ...named, currency: 'CNY' } : named;
    const currency = hit?.currency ?? null;
    const style = currency && units.home?.currency === currency ? units.home : null;
    const target = currency ?? context.ledgerCurrency ?? units.home?.currency ?? null;
    const exponent = target ? currencyMinorUnits(target) : null;
    const digits = escudo ? `${raw.replace(/\D/g, '')}.${escudo[1]}` : raw;
    const worth = (written: string): WorldMoneyValue[] => (exponent === null ? [] : readWorldDigits(written, exponent, style ?? (currency ? null : units.home), groupsWithPoint(currency) ? null : units.home)
      .map((minorUnits) => ({ currency: target!, minorUnits: hit && hit.scale !== 1 ? String(BigInt(minorUnits) * BigInt(hit.scale)) : minorUnits, exponent }))
      .filter((value) => /^[1-9]\d*$|^0$/.test(value.minorUnits)));
    const values = worth(digits);
    const labelled = !hit && !moneyShaped && sign === 0 && raw.length <= 9 && (AMOUNT_LABEL.test(source.slice(Math.max(0, from - 16), from)) ||
      (OWN_WALLET_BEFORE.test(source.slice(Math.max(0, from - 20), from)) && OWN_WALLET_AFTER.test(after)) ||
      (raw.length > 2 && !/^(?:19|20)\d\d$/.test(raw) && TOLD_BEFORE.test(source.slice(Math.max(0, from - 32), from)) && TOLD_AFTER.test(after)));
    if (!hit && !moneyShaped && sign === 0 && !labelled) { previousEnd = to; continue; }
    // "+37322450603" is a telephone number and "(-4402)" a card's last digits.
    if (!hit && !moneyShaped && (/^\d{9,}$/.test(raw) || (/^\d{3,5}$/.test(raw) && source[from - 2] === '(' && source[to] === ')'))) { previousEnd = to; continue; }
    // A bare "12.10", "2026.09" or "13.24" is a day, a month or a clock.
    if (!hit && sign === 0 && (/^(?:0?[1-9]|[12]\d|3[01])\.(?:0[1-9]|1[0-2])$/.test(raw) || /^(?:19|20)\d\d\.(?:0[1-9]|1[0-2])$/.test(raw) ||
      (/^(?:[01]?\d|2[0-3])\.[0-5]\d$/.test(raw) && /(?:kl|klo|um|ora|ore|at|h)\.?\s?$/i.test(source.slice(Math.max(0, from - 5), from))))) { previousEnd = to; continue; }
    // "034" is part of something else, and so is "P1245" in the Philippines, whose banks print "P1,245.00".
    if (/^0\d+$/.test(raw) || (hit?.text === 'P' && currency === 'PHP' && !moneyShaped && !(raw.length > 1 && LEADS_TO_PESOS.test(source.slice(Math.max(0, hit.start - 16), hit.start))))) { previousEnd = to; continue; }
    if (!values.length) {
      // "812.40 JPY 7 SAKURA MART": the unit had its figure; the next number may not borrow it.
      if (!unit || !currency || exponent === null || !moneyShaped || !/^\d/.test(raw)) { previousEnd = to; continue; }
      previousEnd = Math.max(to, after1 && unit === after1 ? after1.end : 0);
      // "5077.189 FCFA": four figures without a group, so what stands behind the point is no group either.
      const whole = exponent === 0 ? /^(\d.*\d|\d)[.,]\d{1,2}$/.exec(raw) ?? /^(\d{4,})[.,]\d{3,6}$/.exec(raw)
        // "your balance is $12.345": a wallet that keeps a third place. (Where the full stop groups, that is a whole figure.)
        : exponent === 2 && (style ?? units.home)?.decimals.includes('.') && !(style ?? units.home)?.grouping.includes('.') ? /^((?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})\d{1,3}$/.exec(raw) : null;
      const rounded = whole ? worth(whole[1]) : [];
      out.push({ start: Math.min(signAt, before?.start ?? from), end: previousEnd, from, to, unit: unit.text, value: null, readings: [], sign, garbled: true, ...(rounded.length === 1 ? { rounded: rounded[0] } : {}) });
      if (previousEnd > to) NUMBER.lastIndex = previousEnd;
      continue;
    }
    const sure = values.length;
    if (either && either !== currency) {
      const places = currencyMinorUnits(either)!;
      values.push(...readWorldDigits(raw, places, units.home?.currency === either ? units.home : null, groupsWithPoint(either) ? null : units.home).map((minorUnits) => ({ currency: either!, minorUnits, exponent: places })));
    } else if (either && opens < unsure) values.push(...numberWorth.filter(({ minorUnits }) => !values.some((value) => value.minorUnits === minorUnits)));
    const doubt = values.length > sure;
    // "$61.00" on a Colombian ledger: a cent and a half in pesos, so it may as well be dollars. Nobody but the reader can say. ("$61,00" is written as pesos are.)
    // "Te devolvimos $180.19 a tu cuenta": interest and tax given back come in small change, and an account there holds pesos.
    if (hit?.text === '$' && currency === 'COP' && /\.\d{2}$/.test(raw) && values.every(({ minorUnits }) => Number(minorUnits) < 50_000) &&
      !/(?<!\p{L})(?:devolvimos|abonamos|consignamos|depositamos|regresamos|reintegramos|rendimientos?|intereses)(?:\s+(?:por|de))?\s*$/iu.test(source.slice(0, hit.start))) values.push(...values.map(({ minorUnits }) => ({ currency: 'USD', minorUnits, exponent: 2 as const })));
    if (currency === 'JPY' && hit && /^[¥￥]$/.test(hit.text) && /\.00$/.test(raw)) values.push(...values.map(({ minorUnits }) => ({ currency: 'CNY', minorUnits: `${minorUnits}00`, exponent: 2 as const })));
    const start = Math.min(signAt, before?.start ?? from, abroad?.start ?? from);
    // "$45.600 pesos en EXITO": the word repeats the sign, so it is part of the amount and not of what follows.
    const said = before && after1 && (before.currency === after1.currency || before.text === after1.text) && (/^\p{Ll}{4,}(?: \p{Ll}{4,})?$/u.test(source.slice(after1.start, after1.end)) ||
      // "счет RUB. 4270 RUB. TEATR.AFISHA": the same code on both sides, and no figure of its own behind the second.
      (isCode(before.text) && before.text === after1.text && !/^\s{0,2}[+\-−–]?\d/.test(source.slice(after1.end)))) ? after1.end : 0;
    const end = Math.max(to, ownerEnd, said, (after1 && unit === after1 ? after1.end : 0), abroad?.end ?? 0, round?.end ?? 0);
    const apart = behindFirst && hit && !before && sign === 0 ? worth(behindFirst) : [];
    out.push({ start, end, from, to, unit: hit?.text ?? null, value: values.length === 1 && hit ? values[0] : null, readings: values, sign, ...(doubt ? { doubt } : {}), ...(apart.length ? { apart } : {}) });
    previousEnd = end;
    // "$45 USD $62.10": the code is the first figure's, and the second has none.
    settled = Math.max(end, before && after1 && isCode(after1.text) && before.currency === after1.currency ? after1.end : 0);
    if (end > to) NUMBER.lastIndex = end;
  }
  return out;
};

/** Money of another country: a card used abroad or in a shop's own currency. */
const ABROAD_UNITS = String.raw`US\s?\$|U\$S|USD|EUR|€|GBP|£|\$|JPY|¥|CNY|RMB|CHF|CAD|AUD|NZD|HKD|SGD|TWD|KRW|THB|MYR|IDR|PHP|INR|PKR|TRY|RUB|PLN|SEK|NOK|DKK|CZK|HUF|RON|ILS|EGP|AED|SAR|QAR|KWD|BHD|OMR|JOD|ZAR|BRL|MXN|دولار|يورو|دينار|درهم|ريال|جنيه|ليره|ليرة`;
const ABROAD = new RegExp(`(?:${ABROAD_UNITS})[\\s.:]{0,3}[+-]?\\p{Nd}|\\p{Nd}[\\s\\u00a0\\u202f.]{0,3}(?:${ABROAD_UNITS})`, 'u');
/** A bank that prints no unit at all still prints what is left: "출금 184,320 … 잔액 913,500", "خرید:1,850,000- مانده:…". */
const BALANCE_WORD = /잔액|مانده|موجودی|余额|餘額|結餘|残高|رصيد|คงเหลือ|ใช้ได้|יתרה|ნაშთი|մնացորդ|(?<!\p{L})(?:so du|số dư|saldo|solde|sold|bakiye|bal(?:ance)?|остаток|баланс|залишок|z[uů]statek|zostatok|egyenleg|stanje|likutis|atlikums|j[äa]{2}k|υπ[όο]λοιπο|staða|gjendja|qal[ıi]q|qoldiq|baki)(?!\p{L})/iu;
/** "المبلغ: 40.00", "Сумма: 512.00": the label says it is money where no unit is printed. */
const LABELLED_AMOUNT = /(?:(?<!\p{L})(?:amount|amt|сумма|сума|износ|summa|importe|monto|valor|montant|betrag|importo|tutar|jumlah|kwota|bedrag|belopp|bel[øo][bp]|upph(?:æ|ae)[ðd]|(?:č|c)[aá]stka|(?:č|c)iastka|sum[aă]|[öo]sszeg|iznos|znesek|shuma|ποσ[όο]|m[əe]bl[əe][ğg]|s[ốo] ti[ềe]n)|מסכום|סכום|თანხა|գումար|مبلغ|จำนวน(?:เงิน)?|राशि|পরিমাণ|金额|金額|금액)\s?[:：=]\s?\p{Nd}[\p{Nd}.,٫٬ \u00a0\u202f]*[.,٫]\p{Nd}{2}(?!\p{Nd})/iu;
/** Nequi: "LAURA GOMEZ te envió 35.000", "Enviaste 20.000 a …": thousands right after a money verb. */
const SENT_THOUSANDS = /(?<!\p{L})(?:te\s+(?:envi[óo]|enviaron|transfiri[óo]|transfirieron|pag[óo]|pagaron)|recibiste|enviaste|pagaste|transferiste)\s\d{1,3}(?:\.\d{3})+(?!\d|[.,]\d)/iu;
/** Foreign money in words ("45,60 euro", "45.60달러", "450 рублей"), as the scanner reads it: the Android text receiver knows the same list. */
export const SPELLED_MONEY_WORDS: readonly string[] = [...new Set([...Object.values(SPELLED).flatMap((words) => words.split('|')), ...Object.keys(NAMES_AND_SIGNS).filter((text) => /^[\p{L} ]{2,}$/u.test(text) && !/^[A-Z]{2,4}$/.test(text))])];
let spelledNear: RegExp | null = null;
const holdsSpelledMoney = (source: string): boolean => {
  spelledNear ??= new RegExp(`\\p{Nd}[\\s\\u00a0\\u202f.]{0,3}(?:${[...SPELLED_MONEY_WORDS].sort((a, b) => b.length - a.length).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'iu');
  return spelledNear.test(source);
};
const hints = new Map<string, RegExp | null>();
/** "CLP$45.600", "Gs. 45.000" in an account kept in dollars: a figure beside the unit of any country at all. */
const holdsMoneyOfAnyone = (source: string): boolean => {
  for (const [, first, second] of source.matchAll(/(?<![A-Za-z])([A-Z]{3})\$?[\s\u00a0.:]?(?=\p{Nd})|(?<=\p{Nd})[ \u00a0]?([A-Z]{3})(?![A-Za-z])/gu)) if (currencyMinorUnits(first ?? second) !== null) return true;
  for (const figure of source.matchAll(/\p{Nd}[\p{Nd}.,']*/gu)) if (foreignUnit(source, figure.index, figure.index + figure[0].replace(/[.,']+$/, '').length)) return true;
  return false;
};
/**
 * Whether a message may hold money the way this country writes it ("250 kr",
 * "Q75.00", "៛", "1.500,00 TL"), or a masked account beside a figure with
 * decimals. A cheap gate for every inbox row: it admits, it never decides.
 */
export const mayHoldWorldMoney = (source: string, country: string | null): boolean => {
  if (!country || source.length > 2400 || !/\p{Nd}/u.test(source)) return false;
  let hint = hints.get(country);
  if (hint === undefined) {
    const written = WORLD_COUNTRIES[country]?.split('~')[1]?.split('|').filter(Boolean) ?? [];
    const units = written.filter((unit) => country !== 'PH' || unit !== 'P').map((unit) => unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|');
    hint = units ? new RegExp(`(?:${units})[\\s.:]{0,3}[+-]?\\p{Nd}|\\p{Nd}[\\s\\u00a0\\u202f.]{0,3}(?:${units})`, 'iu') : null;
    hints.set(country, hint);
  }
  return !!hint?.test(source) || (WORLD_COUNTRIES[country]?.startsWith('EUR~') && /(?<![\p{L}\p{N}])E\s?\d[\d.,]*[.,]\d{2}(?!\d)/u.test(source)) || (country === 'PH' && (/\bP\s?\d[\d,]*[.,]\d/.test(source) || [...source.matchAll(/\bP\s?\d{2,5}(?!\d)/g)].some((figure) => LEADS_TO_PESOS.test(source.slice(Math.max(0, figure.index - 16), figure.index))))) || ABROAD.test(source) || holdsSpelledMoney(source) || (/[*xX•·]{2,}\s?\d{2,6}|\b(?:a\/c|acct?)\b/iu.test(source) && /\d[.,]\d{1,2}(?!\d)/.test(source)) ||
    LABELLED_AMOUNT.test(source) || SENT_THOUSANDS.test(source) ||
    (BALANCE_WORD.test(source) && /\d{1,3}(?:[.,]\d{3})+(?!\d)|\d[.,]\d{1,2}(?!\d)/.test(source)) || holdsMoneyOfAnyone(source);
};
