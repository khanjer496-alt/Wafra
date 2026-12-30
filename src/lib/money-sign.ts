/**
 * Whose money a sign is.
 *
 * "$", "¥", "£", "Rs" and "kr" belong to several countries. What a bank prints
 * beside the sign says whose it means: a code, a country, the money's name.
 * Both money readers (alert-draft.ts, world-money.ts) ask here. The pinned
 * list of currencies stays in currency-metadata.ts, which imports nothing.
 */
import { endsWithCardWord } from '@/lib/bank-amount-tokens';
import { currencyMinorUnits, type CurrencyCode } from '@/lib/currency-metadata';

const RUPEES = new Set(['INR', 'PKR', 'LKR', 'NPR', 'MUR', 'SCR']);
const CROWNS = new Set(['SEK', 'NOK', 'DKK', 'ISK']);
/** Whose money a sign may be. TOP and CUP are left out: "COFFEE CUP $4.50". */
const SHARERS: Readonly<Record<string, ReadonlySet<string>>> = {
  $: new Set(['USD', 'AUD', 'CAD', 'NZD', 'SGD', 'HKD', 'TWD', 'MXN', 'ARS', 'CLP', 'COP', 'UYU', 'DOP', 'BBD', 'BSD', 'BZD', 'BMD', 'JMD', 'TTD', 'XCD', 'GYD', 'SRD', 'LRD',
    'NAD', 'FJD', 'SBD', 'BND', 'KYD', 'MOP', 'ZWG', 'BRL', 'NIO']),
  '¥': new Set(['JPY', 'CNY']),
  '£': new Set(['GBP', 'EGP', 'LBP', 'SYP', 'SDG', 'SSP', 'GIP', 'FKP', 'SHP']),
  C$: new Set(['CAD', 'NIO']),
  '₨': RUPEES, 'रु': RUPEES, 'रु.': RUPEES, 'रू': RUPEES,
};
const sharersOf = (sign: string): ReadonlySet<string> | null =>
  Object.hasOwn(SHARERS, sign) ? SHARERS[sign] : /^rs\.?$/i.test(sign) ? RUPEES : /^kr\.?$/i.test(sign) ? CROWNS : null;
export const sharesSign = (sign: string, currency: string): boolean => !!sharersOf(sign)?.has(currency) && currencyMinorUnits(currency) !== null;

/**
 * The code in front of a sign: "USD $45.60", "USD: $45.60", "消費USD $45.60". A thin space, a direction mark or a line break
 * may part them, but no full stop: in "45 CAD. $1,250.00 available" a new sentence begins.
 */
const CODE_IN_FRONT = /(?<![\p{Script=Latin}\p{N}])([A-Z]{3}|[Uu]sd)\)?(?:[\s\u200e\u200f]{0,2}[:-]?[\s\u200e\u200f]{0,3}|\.)$/u;
const CODE_IN_BRACKETS = /^[ \u00a0]?\(\s?([A-Z]{3})\s?\)/;
/** "$28.50 USD": the figure has a code of its own. In "USD $45.60 CAD $62.10" the second is the next figure's. */
const CODE_BEHIND = /^[ \u00a0]{0,2}([A-Z]{3})(?![\p{Script=Latin}\p{N}])(?![ \u00a0]{0,2}(?:\p{Sc}|C\$|Rs\.?|kr\.?)?[ \u00a0]?\d)/u;
/** "US $45.60", "CDN$45.60", "HK $450": the dollar's country, in letters that are no code of any money. "NT" is Taiwan's, and in Australia a state. */
const NATIONS: Readonly<Record<string, string>> = {
  US: 'USD', 'U.S.': 'USD', CDN: 'CAD', CAN: 'CAD', CA: 'CAD', AU: 'AUD', NZ: 'NZD', HK: 'HKD', SG: 'SGD', NT: 'TWD', NTD: 'TWD', MX: 'MXN',
};
/** Money that is called dollar at home and is not America's. */
const OTHER_DOLLARS = new Set(['AUD', 'CAD', 'NZD', 'SGD', 'HKD', 'TWD', 'BBD', 'BSD', 'BZD', 'BMD', 'JMD', 'TTD', 'XCD', 'GYD', 'SRD', 'LRD', 'NAD', 'FJD', 'SBD', 'BND', 'KYD', 'ZWG']);
const NATION_IN_FRONT = /(?<![\p{Script=Latin}\p{N}])(US|U\.S\.|CDN|Cdn|CAN?|AU|NZ|HK|SG|NTD?|MX)[ \u00a0\u200e\u200f]{0,2}$/u;
/**
 * "$45.60 US at AMAZON", "45,60 $ US", "$45.60 US AT AMAZON", "$45.60 US DOLLARS"; not "$45.60 US FOODS". "45,60 $ AU" and "45,60 $ NZ" only
 * where nothing but a full stop or a small preposition follows: in "ACHAT DE 45,60 $ AU IGA" it is the French "au".
 */
const NATION_BEHIND = new RegExp(String.raw`^[ \u00a0]{0,2}(?:\(\s?(US|U\.S\.|CDN|Cdn|CA|AU|NZ|HK|SG)\s?\)|(US|U\.S\.|[ÉE]\.-?U\.|CDN|Cdn|américains?|AMÉRICAINS?)(?![\p{Script=Latin}\p{N}])` +
  String.raw`(?![ \u00a0]+(?!(?:AT|EN|CHEZ|IN|ON|WITH|TO|FROM|FOR|CON|AVEC|SUR|WAS|HAS|IS|DOLLARS?|Dollars|DLLS?|DLS)(?!\p{L}))\p{Lu})` +
  String.raw`|(AU|NZ|HK|SG)(?=[ \u00a0]{0,2}(?:$|[.,;:!?)\]\n])|[ \u00a0](?:chez|avec|par|sur|à|a|ont|dans|le|at|on|with|from|en|con|hos|bei|for|was|has|is)[ \u00a0]))`, 'u');
/** "消費美金$45.60", "港幣$450", "미화 $45.60": the money's name in front of the sign. */
const NAMES: Readonly<Record<string, string>> = {
  RMB: 'CNY', 人民幣: 'CNY', 人民币: 'CNY', 人民元: 'CNY', 위안화: 'CNY', 美金: 'USD', 美元: 'USD', 米ドル: 'USD', 미화: 'USD', 미국달러: 'USD', 미달러: 'USD',
  港幣: 'HKD', 港币: 'HKD', 港元: 'HKD', 香港ドル: 'HKD', 홍콩달러: 'HKD', 新台幣: 'TWD', 新臺幣: 'TWD', 新台币: 'TWD', 台幣: 'TWD', 臺幣: 'TWD', 台币: 'TWD', 대만달러: 'TWD',
  日圓: 'JPY', 日圆: 'JPY', 日元: 'JPY', 日幣: 'JPY', 日币: 'JPY', 엔화: 'JPY', 英鎊: 'GBP', 英镑: 'GBP', 澳幣: 'AUD', 澳币: 'AUD', 澳元: 'AUD', 豪ドル: 'AUD', 호주달러: 'AUD',
  加幣: 'CAD', 加币: 'CAD', 加元: 'CAD', カナダドル: 'CAD', 캐나다달러: 'CAD', 新加坡元: 'SGD', 新加坡幣: 'SGD', 新加坡币: 'SGD', 坡幣: 'SGD', 紐元: 'NZD', 纽元: 'NZD', 紐幣: 'NZD', 纽币: 'NZD',
};
const NAME_IN_FRONT = new RegExp(`(?<!\\p{Script=Latin})(${Object.keys(NAMES).sort((a, b) => b.length - a.length).join('|')})[:：]?[\\s\\u200e\\u200f]{0,2}$`, 'u');

/** The message's own words in front of an amount, in capitals or not. */
const MESSAGE_WORDS = new Set((
  'OF FOR POR PER DE DU DI DA TO FROM BY AT IN EN EM ON WITH USING WAS IS HAS YOU YOUR THE A AN AND CHEZ BEI HOS CON COM AVEC MIT SUR VIA ' +
  'PURCHASE SPENT SPEND PAID PAY PAYMENT CHARGE CHARGED DEBIT DEBITED CREDIT CREDITED RECEIVED SENT TRANSFER TRANSFERRED DEPOSIT DEPOSITED WITHDRAWAL WITHDRAWN WITHDREW CASH REFUND ' +
  'BOUGHT RETIRASTE COMPRASTE TRANSFERISTE ENVIASTE RECIBISTE DEPOSITASTE COBRAMOS DEBITAMOS DÉBITO DEBITO CRÉDITO CREDITO TRANSACCIÓN TRANSACCION TRANSAÇÃO ' +
  'INTERNATIONAL INTERNACIONAL INTERNATIONALE OVERSEAS FOREIGN ABROAD EXTERIOR EXTRANJERO ÉTRANGER WEB ' +
  'AMOUNT AMT TOTAL VALUE PRICE COST SUM FEE APPROX ABOUT LEAST BALANCE BAL AVAILABLE AVAIL AVL LIMIT TXN TRX TRANSACTION TRANS SALE AUTH APPROVED ONLINE INTERNET ATM POS CARD VISA MASTERCARD AMEX ENDING ' +
  'COMPRA COMPRAS PAGO CARGO ABONO COBRO RETIRO CONSUMO IMPORTE MONTO VALOR APROBADA APROVADA TARJETA SAQUE PAGAMENTO GASTO GASTASTE PAGASTE ' +
  'ACHAT PAIEMENT RETRAIT MONTANT CARTE KAUF ZAHLUNG BETRAG KARTE KARTENZAHLUNG LASTSCHRIFT ACQUISTO SPESA IMPORTO PRELIEVO PAGATO ' +
  'KJØP KÖP KORTKÖP KORTKJØP KØB BETALING BETALNING BELOPP BELØP BELØB AANKOOP BEDRAG OSTO ZAKUP PŁATNOŚĆ KWOTA NÁKUP PLATBA ČÁSTKA HARCAMA TUTAR ОПЛАТА ПОКУПКА СПИСАНИЕ СУММА'
).split(' '));
/** "TOYS R ", "Shein ", "TIM HORTONS ", "7-ELEVEN ", and in small letters "at walmart ": the text ends in a name. */
export const endsWithName = (text: string): boolean => {
  const word = (/(?<![\p{L}\d'’&.*-])((?:\p{Lu}|\d{1,3}(?:-\p{L}{3}|\p{L}{4}))[\p{L}\d'’&.-]*)\s$/u.exec(text) ?? /(?<!\p{L})(?:at|en|in|chez|bei|em|hos)\s(\p{Ll}[\p{L}\d'’&.-]{2,})\s$/u.exec(text))?.[1];
  return !!word && !MESSAGE_WORDS.has(word.toUpperCase()) && !/^\d{1,2}-?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(word);
};
/**
 * Behind an amount with its sign: "Dollar City", "DOLLAR RENT A CAR", "Euro Shop", "Dólar Loco" are shops. "DOLLAR AT AMAZON" and
 * "Dólar Americano" are money. In Spanish several dollars are never "Dólar", so there any other word behind it will do.
 */
const MONEY_IN_A_NAME = /^(?:(D(?:ollar|OLLAR|[oó]lar|[OÓ]LAR))|E(?:uro|URO)|P(?:ound|OUND|eso|ESO)|F(?:ranc|RANC)|R(?:upee|UPEE)|C(?:rown|ROWN))[ \u00a0-](\p{L}[\p{L}\d'’&.]*)/u;
const NATIONALITY = /^(?:u\.?s\.?a?\.?$|americ|estadounid|canad|austral|brit|sterl|esterl|zealand|singap|hong|mexic|argent|chilen|colomb|urugu|suiz|swiss)/iu;
const SMALL_WORD = /^(?:at|en|em|chez|bei|in|on|with|to|from|for|con|com|avec|sur|mit|por|para|was|has|is|and|y|e|el)$/iu;
export const isNameWithMoneyWord = (text: string): boolean => {
  const [, dollar, next] = MONEY_IN_A_NAME.exec(text) ?? [];
  if (!next || NATIONALITY.test(next) || SMALL_WORD.test(next)) return false;
  return !!dollar || (/^\p{Lu}/u.test(next) && !MESSAGE_WORDS.has(next.toUpperCase()));
};

/** "10/12/2026 ", "14:30 ", "12.10.2026 ", "12 Oct 2026 ", "*1234 ", "card 1234 ", "ref 1234567890 ": digits that are no amount. */
const NUMBER_OF_SOMETHING = /(?<!\p{L})(?:ref(?:erence|erencia)?|txn|trx|trace|rrn|id|invoice|order|folio|code|aut(?:h|oriza[cç][ií\u00e3]o|orizaci[oó]n)?|op(?:eraci[oó]n)?|store|terminal|tid|mid|no|nr|n[°º])\.?\s*[:#]?\s*$/iu;
const MONTH_BEFORE = /(?<!\p{L})(?:jan|feb|mar|mär|mrz|apr|abr|avr|may|mai|maj|mei|mag|jun|juin|giu|jul|lug|aug|ago|août|sep|set|oct|okt|out|ott|nov|dec|dez|dic|déc)\p{L}{0,7}\.?\s(?:\d{1,2},?\s)?$/iu;
/** "Monto:", "Importe: ", "Amount :": the label of an amount. Any other word with a colon may label a number just as well. */
const LABEL_BEFORE = /([\p{L}.]+)\s?[:：]\s?$/u;
/**
 * What the number in front of a code is. "spent 500 MXN $28.50", "(500 MXN) $28.50": money, and the code its unit. "card 1234 USD $45.60",
 * "12/10/2026 USD $45.60": the number of something, and the code belongs to the figure behind it. "AMAZON 500 MXN $28.50": nobody can say.
 */
export const figureBefore = (text: string): 'money' | 'number' | 'either' | null => {
  const figure = /(\d[\d.,'’]*)[\s\u200e\u200f]{0,2}\(?$/.exec(text);
  if (!figure) return null;
  const digits = figure[1]; const before = text.slice(0, figure.index);
  if (/^\d{1,2}\.\d{1,2}\.\d{2,4}$|^\d{8,}$/.test(digits) || /[*•●#…]$|[\p{L}\d][/-]$|\d:$|(?<![\p{L}\d])[xX]+$/u.test(before) ||
    (/\p{Script=Latin}$/u.test(before) && !/(?<!\p{L})(?:rs|kr|[a-z]{3})$/iu.test(before)) ||
    (/^(?:\d{1,2}|(?:19|20)\d\d)$/.test(digits) && MONTH_BEFORE.test(before)) || NUMBER_OF_SOMETHING.test(before)) return 'number';
  if (/[.,'’]/.test(digits)) return 'money';
  if (endsWithCardWord(before)) return digits.length > 3 ? 'number' : 'either';
  const label = LABEL_BEFORE.exec(before);
  return endsWithName(before) || (label && !MESSAGE_WORDS.has(label[1].toUpperCase())) ? 'either' : 'money';
};
/** "62.10 CAD $45.60", "500 MXN $28.50", "(500 MXN) $28.50": the code is, or may be, the unit of the figure in front of it. */
export const isUnitOfFigureBefore = (text: string): boolean => /^(?:money|either)$/.test(figureBefore(text) ?? '');

/**
 * "CLP $450.00 was debited": Hong Kong's power company, or 450 Chilean pesos? Where neither the words in front say that an amount
 * follows nor anybody else is named, only the reader knows. The big currencies are no company's name.
 */
const PLAIN_CODES = new Set(['USD', 'CAD', 'AUD', 'NZD', 'SGD', 'HKD', 'TWD', 'MXN', 'BRL', 'GBP', 'EGP', 'JPY', 'CNY', 'INR', 'PKR', 'LKR', 'NPR', 'SEK', 'NOK', 'DKK', 'ISK']);
/** "spent COP $45,600", "compra de ARS $4.500", "Importe: UYU $450", "消費CLP $4,500". */
const AMOUNT_PLACE = new RegExp(String.raw`(?:(?<!\p{L})(?:of|de|du|di|da|von|van|av|af|por|pour|per|über|spent|spend|charged|debited|credited|received|withdrew|withdrawn|sent|transferred|used|costs?|worth|is|was|` +
  String.raw`amount|amt|total|sum|value|price|importe|monto|valor|montant|betrag|importo|tutar|kwota|gastaste|compraste|pagaste|retiraste|enviaste|recibiste|transferiste)|消費|消费|金額|金额|刷卡|利用|승인|결제)[\s:：=(]*$`, 'iu');
const OTHER_PAYEE = /^[^.。\n]{0,24}?(?:(?<!\p{L})(?:to|at|for|in|en|em|chez|bei|hos|w|@)\s+(?!\d|your\b|my\b|full\b|card\b|acc|a\/c)\p{L}|[於于在](?!\s?(?:[戶户账帳本您]|\d)))/iu;
/** "COP $45.600 EXITO tarjeta 1234": the one who was paid stands right behind the amount. */
const NAME_BEHIND = /^\s{1,2}(\p{Lu}[\p{L}\d'’&.-]{2,})/u;
/** What everybody there means by it: Hong Kong's power company, British sick pay, an Indian railway. Hardly anyone pays in Chile, South Sudan or the Seychelles. */
const KNOWN_AT_HOME: Readonly<Record<string, string>> = { HKD: 'CLP', GBP: 'SSP', INR: 'SCR' };
/**
 * Whether the code beside a sign is a name instead: 'yes', 'no', or 'maybe'. `before` ends where the code starts, `after` begins behind the
 * whole amount, and `ledger` is the reader's own money.
 */
export const isPayeeCode = (code: string, before: string, after: string, ledger: string | null = null): 'yes' | 'no' | 'maybe' => {
  if (PLAIN_CODES.has(code) || code === ledger) return 'no';
  const name = NAME_BEHIND.exec(after)?.[1];
  const other = OTHER_PAYEE.test(after) || (!!name && !MESSAGE_WORDS.has(name.toUpperCase()));
  if (ledger && KNOWN_AT_HOME[ledger] === code) return other ? 'maybe' : 'yes';
  return other || AMOUNT_PLACE.test(before) ? 'no' : 'maybe';
};

/** "KOGAN.COM.AU", "QANTAS-AU", "KLOOK.COM/HK": letters joined to a name are its end. "Purchase-US $45.60" is none. */
const JOINED = /([\p{L}\p{N}][\p{L}\p{N}.'’&/-]*)["'’]?[./-]$/u;
/** "You spent ", "Amount: ", "(", "NETFLIX\n", "消費": what stands in front says that an amount follows. */
const BEFORE_AN_AMOUNT = /(?:^|[\n(（\[:：=~≈|•·*>–—-])[ \u00a0]{0,2}$|[^\p{Script=Latin}\p{N}\p{P}\p{S}\s][ \u00a0]?$/u;
const GREETING = /(?:^|\n)\s*(?:dear|hi|hello|hey|hola|estimad[oa]|bonjour|ch[eè]re?|hallo|ol[áa])(?!\p{L})[^\n,]{0,40},\s$/iu;
const LAST_WORD = /(?<![\p{L}\p{N}.&'’/-])(\p{L}[\p{L}'’]*)[.]?[ \u00a0]{1,2}$/u;
/** "KMART ONLINE ", "ZARA WEB ": a word of the message's own that shops end their names with too. */
const SHOP_ENDS_SO = /(?<![\p{L}\p{N}])(\p{Lu}[\p{L}\p{N}'’&.-]+)[ \u00a0](?:ONLINE|INTERNET|WEB|INTERNATIONAL|OVERSEAS)[ \u00a0]{1,2}$/iu;
/**
 * "AU $45.60", "US $45.60": Australian and American money, or the end of a shop's name and town in front of the reader's own?
 * "Purchase at KOGAN.COM.AU $63.38", "OXXO, CANCUN, MX $45.60" and "COLES SYDNEY AU $63.38" are the reader's own dollars. Only words that
 * announce an amount make the letters the money's. "US $" with a space is a usual way to write American dollars, so behind a name it stays theirs;
 * where the reader's own money is called dollar too ("SHEIN US $45.60" in Canada), and behind a town ("SEATTLE, US $45.60"), nobody can say.
 */
const nationInFront = (letters: string, front: string, after: string, ledger: string | null): 'yes' | 'no' | 'maybe' => {
  const american = /^U/.test(letters); const joined = JOINED.exec(front)?.[1];
  if (joined && !MESSAGE_WORDS.has(joined.toUpperCase())) return 'no';
  // "TOYS R US". "NT" is a state on an Australian account, and "TORONTO ON CAN" a province.
  if (/(?<!\p{L})["“]?[Rr]["”]?[ \u00a0]$/u.test(front) || (letters === 'NT' && ledger === 'AUD') || (letters === 'CAN' && /(?<!\p{L})ON[ \u00a0]$/u.test(front))) return 'no';
  // "SAN JOSE, CA $45.60" is California; "Transaction of CA $45.60" tells of Canadian dollars.
  if (letters === 'CA') return AMOUNT_PLACE.test(front) ? 'yes' : 'no';
  const shop = SHOP_ENDS_SO.exec(front)?.[1];
  if (shop && shop === shop.toUpperCase() && !MESSAGE_WORDS.has(shop)) return 'maybe';
  const word = LAST_WORD.exec(front)?.[1];
  if (joined || BEFORE_AN_AMOUNT.test(front) || GREETING.test(front) || (word && MESSAGE_WORDS.has(word.toUpperCase())) || (word && word === word.toLowerCase() && !endsWithName(front))) return 'yes';
  const number = figureBefore(front);
  if (number) return number === 'number' || american ? 'yes' : 'maybe';
  if (!american) return 'no';
  const settled = ledger === 'USD' || (!!ledger && after.slice(0, 24).includes(ledger));
  const town = /[,;][ \u00a0]$/.test(front) && !MESSAGE_WORDS.has((/(\p{L}[\p{L}'’]*)[,;][ \u00a0]$/u.exec(front)?.[1] ?? '').toUpperCase());
  return !settled && (town || (!!ledger && OTHER_DOLLARS.has(ledger) && endsWithName(front))) ? 'maybe' : 'yes';
};

/** "45.60 $ NZD", "kr45.60 SEK": the code behind the amount, and how far it reaches. */
export function codeBehindSign(sign: string, after: string): { currency: CurrencyCode; tail: number } | null {
  const code = CODE_BEHIND.exec(after);
  return code && sharesSign(sign, code[1]) ? { currency: code[1] as CurrencyCode, tail: code[0].length } : null;
}

/**
 * "USD $45.60", "JPY ¥4,500", "PKR Rs 4,500.00", "$45.60 (USD)", "US $45.60",
 * "45,60 $ US": what stands beside a sign several countries share says whose
 * money it is. Read by the sign alone it was the reader's own, and $45.60 came
 * out as 45.60 Mexican pesos. `before` ends where the sign starts, `after`
 * begins behind the whole amount; lead and tail are how far the words reach.
 * `doubt`: the letters may as well belong to a name, the payee's or a branch's.
 */
export function signOwner(sign: string, before: string, after: string, ledger: string | null = null): { currency: CurrencyCode; lead: number; tail: number; doubt?: true } | null {
  if (!sharersOf(sign) || codeBehindSign(sign, after)) return null;
  const front = CODE_IN_FRONT.exec(before); const code = front?.[1].toUpperCase();
  if (front && code && sharesSign(sign, code) && !isUnitOfFigureBefore(before.slice(0, front.index))) {
    const payee = isPayeeCode(code, before.slice(0, front.index), after, ledger);
    return payee === 'yes' ? null : { currency: code as CurrencyCode, lead: front[0].length, tail: 0, ...(payee === 'maybe' ? { doubt: true } : {}) };
  }
  const named = NAME_IN_FRONT.exec(before);
  if (named && sharesSign(sign, NAMES[named[1]])) return { currency: NAMES[named[1]] as CurrencyCode, lead: named[0].length, tail: 0 };
  const boxed = CODE_IN_BRACKETS.exec(after);
  if (boxed && sharesSign(sign, boxed[1])) return { currency: boxed[1] as CurrencyCode, lead: 0, tail: boxed[0].length };
  if (sign !== '$') return null;
  const lead = NATION_IN_FRONT.exec(before);
  if (lead) {
    const whose = nationInFront(lead[1], before.slice(0, lead.index), after, ledger);
    if (whose !== 'no') return { currency: NATIONS[lead[1].toUpperCase()] as CurrencyCode, lead: lead[0].length, tail: 0, ...(whose === 'maybe' ? { doubt: true } : {}) };
  }
  const tail = lead ? null : NATION_BEHIND.exec(after);
  const nation = tail?.[1] ?? tail?.[2] ?? tail?.[3];
  // "LOS ANGELES $45.60 (CA)" on an account in American dollars: California.
  if (nation === 'CA' && ledger === 'USD') return null;
  return tail && nation ? { currency: (NATIONS[nation.toUpperCase()] ?? 'USD') as CurrencyCode, lead: 0, tail: tail[0].length } : null;
}
