/**
 * The wording guards in best-effort-autopost.ts refuse a message on single
 * words: "cashback", "OTP", "request", "reversed", any link. In a payment the
 * worldwide reader has already read as done, those same words are often a
 * footer, a bank's name or the shop's own name:
 *
 *   "You spent £27.80 at Waitrose. You earned £0.27 cashback."
 *   "OTP banka: Priliv 1.362,15 EUR na racun ...4490"
 *   "Rs.38.00 is debited A/c XX1234 … click kotak.com/fraud"
 *
 * This blanks only those shapes, and only when the reader found one finished
 * payment, so every other refusal still stands. Blanked characters become
 * spaces: positions in the text do not move.
 */
import { NOT_YOU as NOT_YOUR_PAYMENT } from '@/lib/world-alert-doubt';
import { SPLIT_OFFER, type WorldReading } from '@/lib/world-alert-reader';

type Span = { start: number; end: number };
type Shape = readonly [pattern: RegExp, when?: (reading: WorldReading, source: string) => boolean];

const arrived = (reading: WorldReading): boolean => reading.direction === 'credit';
const returned = (reading: WorldReading): boolean => (reading.family === 'refund' || reading.family === 'cashback') && arrived(reading);
const spent = (reading: WorldReading): boolean => reading.direction === 'debit';
/** Its own card or account, or the balance after it: what a stranger's message does not carry. */
const accounted = (reading: WorldReading): boolean => reading.tail !== null || reading.balance !== null;

const SHAPES: readonly Shape[] = [
  // Names: OTP Bank and its sisters, a purchase made with the card's PIN, a card called "Cash Back".
  [/\bOTP(?=\s*(?:bank\p{L}*|group|leasing|direkt|smart|k[aá]rtya)(?!\p{L}))|^\s*OTP(?=\s?:\s?(?:k[aá]rty|sz[aá]ml|[aá]tutal|k[eé]szp[eé]nz|v[aá]s[aá]rl|terhel|j[oó]v[aá]))/giu],
  [/\bPIN(?=\s+(?:purchase|sale|pos|debit|transaction|withdrawal)\b)/giu],
  [/\bcash\s?back(?=\s+(?:visa|master\s?card|amex|world|infinite|platinum|signature|credit|debit|card)\b)/giu],
  [/(?<=\bpurchase\s?(?:&|and|with|\+)\s?)cash\s?back\b/giu, spent],
  [/\bsafaricom\s+offers\b|\bdata\s+processing\b|\babove\s+your\s+set\s+threshold\s+amount\b/giu],

  // Safety advice. A message that brings a code is read as a code, never as a payment.
  [/\b(?:do\s+not|don['’]?t|never)\s+(?:share|disclose|reveal|give|tell|provide|send)\b[^.!\n]{0,90}?\b(?:otp|pin|cvv|cvc|passwords?|passcodes?|details|codes?|information|number)\b[^.!\n]{0,60}/giu],
  [/(?<!\p{L})(?:no\s+compartas?|nunca\s+compartas?|n[ãa]o\s+(?:compartilhe|informe|forne[çc]a)|ne\s+(?:communiquez|partagez|donnez)\s+(?:jamais|pas)|никому\s+не\s+(?:сообщайте|говорите|передавайте)|jangan\s+(?:beritahu|berikan|bagikan|kongsi)\p{L}*|kh[ôo]ng\s+(?:cung\s+c[ấa]p|chia\s+s[ẻe])|لا\s+(?:تشارك|تفصح|تعطي|ترسل))[^.!\n]{0,110}/giu],

  // Orders and requests that were carried out.
  [/(?<!\p{L})(?:standing\s+(?:order|instruction)|pre-?authori[sz]ed\s+(?:debit|payment|withdrawal|contribution)|авто-?плат[её]ж|автоплат[іи]ж|dauerauftrag|e-?mandate|mandate|ordre\s+permanent|orden\s+permanente|ordine\s+permanente|doorlopende\s+(?:opdracht|overboeking))(?!\p{L})/giu],
  [/\brequest(?=\s+(?:of|for)\s+(?:[A-Z]{2,3}|tk|rs|ksh|[₹$£€])\.?\s?\d)/giu],
  [/(?<!\p{L})ل?طلبك(?=\s+(?:من|رقم)(?!\p{L}))/gu, spent],
  [/\breserved(?=\s+for\s+purchase\b)/giu, spent],
  // "You authorized a payment of $23.40 USD to Target" is what PayPal writes under a payment that was made.
  [/\bauthori[sz](?:ed|ation)(?=\s+(?:on|for|from|at|with)\b)|(?<=\b(?:was|been)\s)authori[sz]ed\b|(?<=(?:^|[:.\n])\s*you(?:['’]ve|\s+have)?\s)authori[sz]ed(?=\s+(?:an?|the|your)\s+(?:\S+\s+)?(?:payment|purchase|transaction|charge)\b)|(?<=(?:^|[:.\n])\s*(?:card\s+)?(?:payment|purchase|transaction)\s)authori[sz]ed(?=\s*[:.–—-]\s*\p{Sc}?\d|\s+\p{Sc}\s?\d)|(?<=^\s*)authori[sz]ed(?=:\s*\p{Sc}?\d)/giu, spent],
  [/\bto\s+reverse\b[^.\n]{0,60}/giu, spent],

  // Money that came back says how it had gone.
  [/(?<!\p{L})(?:rvsl(?:\s+failed)?|revers(?:al|ed|e)|cancell?(?:ed|ation)|estorn(?:ad[oa]|o)|extorn(?:ad[oa]|o)|devuelt[oa]|devolvid[oa]|cancelad[oa]|annul[ée]\p{L}*|storniert)(?!\p{L})|عكس|إلغاء|الغاء|승인취소|취소|取消|撤销/giu, returned],
  // A reward that has been paid out.
  [/(?<!\p{L})(?:cash\s?back|bonus|rewards?|promo|congrat(?:s|ulations?)|кешб[эе]к\p{L}*|бонус\p{L}*)(?!\p{L})|캐시백|ক্যাশব্যাক|कैशबैक/giu, returned],
  [/(?<!\p{L})(?:cash\s?back|кешб[эе]к\p{L}*)(?!\p{L})/giu, (reading) => arrived(reading) && accounted(reading)],
  [/^\s*congratulations?\b/giu, accounted],
  // "Kindly note this amount will be added to the card's balance and is not a payment of what is due."
  [/يرجى\s+ملاحظة\s+أن\s+هذا\s+المبلغ[^\n]*/gu, returned],

  // What a purchase earns, how it is split and what the bill will say.
  [/(?:\byou['’]?(?:ll|ve)?\s+(?:will\s+|have\s+|also\s+)?|\band\s+)?\bearn(?:ed)?\s+(?:up\s+to\s+)?(?:[^\s\d]{0,4}\s?\d[\d.,]*\s?%?\s*)?(?:(?:in|of)\s+)?(?:\p{L}+\s+){0,2}?(?:cash\s?back|points?|miles|rewards?)(?!\p{L})/giu],
  [/(?<!\p{L})(?:diferid[oa]\s+a|en|em|a)\s+\d{1,2}\s+(?:cuotas?|parcelas?|mensualidades|meses)(?!\p{L})/giu, spent],
  [/實際請款金額以帳單為準|实际(?:请款|入账)?金额以账单为准/gu, spent],
  [/\bso\s+we\s+haven['’]t\s+refunded\s+it\b/giu, spent],
  [/\brepayment\s+of\b[^\n]{0,40}?\bdue\s+(?:on|by)\b/giu, (reading) => reading.family === 'loan'],
  [/рассрочк\p{L}*/giu, spent],
  // Peru's Yape prints three digits both people compare; an electricity top-up prints the meter's own code.
  [/\bc[óo]d(?:igo)?\.?\s+de\s+seguridad(?:\s+es)?\s*:?\s*\d{3}(?!\d)/giu],
  [/\b(?:code|token|c[óo]digo|kode)\s*:?\s*\d(?:[\s-]?\d){15,23}(?!\d)/giu, (_reading, source) => /\bkwh\b|\bunit[sé]\b|\bunidades\b/iu.test(source)],
];

/** Refusing words inside a shop's or a person's name: "Safaricom Offers", "Discount Tire", "KCB DATA PROCESSING CENTRE". */
const IN_A_NAME = /(?<!\p{L})(?:offers?|discounts?|win|promo\p{L}*|vouchers?|coupons?|processing|pending|statement|reminder|requests?|hold|reserved|redeem|claim|bonus|rewards?|gifts?|cash\s?back|cancel\p{L}*|returns?|refunds?|scheduled|mandate|otp|pin)(?!\p{L})/giu;
/** An offer in a sentence of its own, under a payment that names its card, account or balance. */
const OFFER = /\b(?:avail|get|enjoy|earn|win|use|download|save|pay|buy|transfer|refer|shop|spend|register|sign\s+up)\b[\s\S]*\b(?:cash\s?back|discounts?|offers?|gifts?|prizes?|vouchers?|coins?|points|bonus|win|convenience|free)\b/iu;
/** "If this wasn't you", in a sentence that only says whom to call. */
const NOT_YOU = /^[\s¿¡*(]*(?:(?:si|se|if)\s+)?(?:t[úu]\s+)?(?:(?:no|n[ãa]o)\s+(?:(?:l[oa]s?|te)\s+)?(?:reconoc(?:es|e|iste)|reconhece(?:u)?|fuiste\s+t[úu]|foi\s+voc[êe]|hiciste|realizaste|autorizaste|realizou)|not\s+(?:you|done\s+by\s+you))(?!\p{L})/iu;
const ASKS_A_REPLY = /\b(?:respond[ae]|reply|contesta|envi[ea])\s+(?:con\s+|with\s+|a\s+|to\s+)?(?:["'“]?(?:s[íi]|sim|no|n[ãa]o|yes|y|n|1|2)\b)|\?[^?]*\?/iu;

const LINK = /(?:https?:\/\/|\bwww\.)[^\s"'<>)\]]+|(?<![@\w.-])(?:[a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,24}\/[^\s"'<>)\]]*/gu;
/** "click", "tap here", "visit", "download the app:" just before a link. */
const LINK_PROMPT = /(?:(?:please\s+|pls\s+)?(?:click|tap|visit|press)(?:\s+(?:here|below|(?:on\s+)?(?:this|the)\s+link))?|\bposmotret\b[^.\n]{0,20}|\bvisita)\s*[:.-]?\s*["'“]?\s*$/iu;
/** Words that push the reader to act on a link: the shape of every fake alert in the test sets. */
const PUSHES = /\b(?:verif(?:y|ique|icar|iez)|confirm(?:e|ar|ez)?|validate|unlock|suspend(?:ed)?|restrict(?:ed)?|unauthori[sz]ed|block(?:ed)?|claim|urgent(?:ly)?|immediately|inmediatamente|within\s+\d+|cancel(?:e|a|ar)?(?:lo|la)?|dispute|report|refund|update|if\s+not|not\s+you|not\s+done|wasn['’]?t\s+you)\b/iu;
/** Hosts anyone can write under, and words that are no bank's name. */
const SHARED_HOSTS = new Set(['tinyurl', 'cutt', 'shorturl', 'tiny', 'lnkd', 'page', 'google', 'apps', 'blogspot', 'weebly', 'wixsite', 'verify', 'confirm', 'secure', 'security',
  'account', 'bank', 'banking', 'card', 'cards', 'payment', 'payments', 'login', 'help', 'support', 'refund', 'claim', 'update', 'alert', 'alerts', 'service', 'online', 'mobile', 'money', 'visit', 'click', 'transaction']);
const letters = (text: string): string => text.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Country endings anybody may register a name straight under for a few coins; banks there use .com, .co.in, .bank.in, .com.co. */
const OPEN_ENDINGS = new Set(['in', 'co', 'me', 'ly', 'la', 'cc', 'ws', 'to', 'vc', 'ag', 'ai', 'sh', 'so', 'tv', 'pw', 'ml', 'ga', 'cf', 'gq', 'tk', 'gg', 'gd', 'ms', 'bz', 'nu']);

/**
 * The name a host is registered under: "kotak" of kotak.com and m.kotak.co.in.
 * Nothing for a host dressed up as another ("santander.es-verificar.com") or
 * under an ending of another country: those are cheap to register.
 */
const hostName = (link: string, country: string | null): string | null => {
  const host = /^(?:https?:\/\/)?([^/:?#]+)/iu.exec(link)?.[1]?.toLowerCase().replace(/\.$/, '');
  if (!host) return null;
  const parts = host.split('.'); const home = country === 'GB' ? 'uk' : country?.toLowerCase() ?? '';
  const last = parts.at(-1)!;
  if (last !== 'com' && last !== 'bank' && last !== home) return null;
  const second = last === home && /^(?:com|co|net|org|or|ne|gov|gob|bank)$/.test(parts.at(-2) ?? '');
  const name = second ? parts.at(-3) : parts.at(-2);
  return name && (second || !OPEN_ENDINGS.has(last)) && /^[a-z0-9-]{3,}$/.test(name) && !SHARED_HOSTS.has(name) ? name : null;
};
/** Banks whose own address has a hyphen. "hsbc-help.com" costs a few coins, so no other hyphen is believed on its looks. */
const HYPHENED_BANKS = new Set(['credit-agricole', 'caisse-epargne', 'deutsche-bank', 'co-operativebank']);
/** The short links that banks in India print behind their own name. */
const BANK_SHORT_LINK = /^(?:https?:\/\/)?(?:[\w-]+\.)*(?:hdfcbk|axbk)\.io(?=[/?#:]|$)/iu;
/** Three capitals that name no bank: an address made of them proves nothing. */
const NO_BANK = /^(?:atm|sms|otp|pin|usd|eur|gbp|inr|aud|cad|nzd|zar|php|you|not|now|pay|app|web|www|the|did|was)$/;
/** Whether the bank that writes, or that the message names with a capital, owns the host. */
const ownHost = (link: string, source: string, sender: string, country: string | null, exactly = false): boolean => {
  if (BANK_SHORT_LINK.test(link)) return true;
  const name = hostName(link, country);
  if (!name) return false;
  // "FNB … Click www.fnb.co.za", "… https://www.kvb.co.in -KVB": three letters must be the whole name.
  if (name.length === 3) {
    return !NO_BANK.test(name) && (sender.toLowerCase().split(/[^a-z0-9]+/).includes(name) || new RegExp(`(?<![A-Za-z0-9])${name.toUpperCase()}(?![A-Za-z0-9])`).test(source.replace(LINK, ' ')));
  }
  if (name.includes('-')) return HYPHENED_BANKS.has(name);
  const from = letters(sender);
  if (from.length >= 4 && (from.includes(name) || (exactly ? name === `${from}bank` : name.includes(from) && name.length - from.length <= 6 && !SHARED_HOSTS.has(name.replace(from, ''))))) return true;
  // "SBI Credit Card …" writes from sbicard.com, "KKBK" for kotak.com only when it names itself.
  return (source.replace(LINK, ' ').normalize('NFKD').match(/(?<![A-Za-z0-9])[A-Z][A-Za-z0-9]{2,}(?![A-Za-z0-9])/g) ?? []).some((word) => (word.length > 3 && word.toLowerCase() === name) || [`${word.toLowerCase()}card`, `${word.toLowerCase()}bank`].includes(name));
};
/**
 * "HSBC: Payment of £489.99 to AMAZON from card *1234. Not you? https://hsbc-help.com/stop": anybody can borrow a bank's
 * name as the sender. A text that says "not you?" and leads to an address that is not its bank's own is a question, in
 * every language.
 */
const NOT_YOU_IN_ENGLISH = /(?<!\p{L})(?:not\s+(?:you|u|yours|me)(?!\p{L})|(?:wasn['’]?t|isn['’]?t|was\s+not|is\s+not)\s+(?:you|me|done\s+by\s+you)(?!\p{L})|not\s+(?:done|made|authori[sz]ed|initiated|recogni[sz]ed)|(?:did\s+not|didn['’]?t|do\s+not|don['’]?t)\s+(?:you\s+)?(?:make|do|authori[sz]e|initiate|recogni[sz]e)|unrecogni[sz]ed|unauthori[sz]ed)/iu;
/** "Stornieren: dkbstorno.de", "Cancel at …": the same, told as an order. */
const CALL_IT_OFF = /(?<!\p{L})(?:cancel|stop|block|stornieren|sperren|annuler|bloquer|annulla|blocca|cancelar|cancele|bloquear|bloquea|bloqueie|anuluj|zablokuj|заблок\p{L}*|zrušit|iptal|отмен\p{L}*|скасув\p{L}*)(?:\s+(?:at|here|hier|ici|aquí|aqui|qui|it|this|via|on|auf|sur|en|na))*\s*[:>]?\s*(?=(?:https?:\/\/|www\.)?[a-z0-9-]+\.[a-z]{2,})/iu;
/** "Haven't made this payment? Go to …", "¿Cargo erróneo? Entre en …", "Fehler? …": any question that an address answers. */
const ASKS_THEN_LINKS = /[?？؟](?=[^?？؟\n]{0,60}?(?:https?:\/\/|www\.|(?<![@\w.-])[a-z0-9][a-z0-9-]{1,62}\.[a-z]{2,12}(?![\w@-])))/iu;
/** An address without "https" and without a page: only read behind the question, for a shop may be called booking.com. */
const BARE_HOST = /(?<![@\w.-])(?:[a-z0-9][a-z0-9-]{1,62}\.)+[a-z]{2,12}(?![\w@.-]*[\w@])/gu;
/** "You paid £45 for dinner so I owe you half", "Paid $45 for the pizza mate": a friend writes. A bank never says "I". */
const A_FRIEND = [
  /(?<!\p{L})[Ii](?:['’](?:ll|m|ve|d)|\s+(?:will|owe|paid|bought|sent|got|just|am|can|still))(?!\p{L})/u,
  /(?<!\p{L})(?:te\s+(?:debo|devo|devuelvo|devolver[ée])|(?:je\s+te|j['’]te)\s+(?:dois|rembourse\p{L}*|rends)|(?:schulde|gebe?)\s+(?:dir|euch)|ti\s+(?:devo|rid[òo])|ik\s+betaal\s+je)(?!\p{L})/iu,
  /(?<![\p{L}-])(?:mate|bro|babe|lol|haha+)(?=\s*(?:[.!?,]|$))/u,
];
export const leadsAstray = (source: string, sender: string | undefined, country: string | null): boolean => {
  if (A_FRIEND.some((words) => words.test(source))) return true;
  const asked = [NOT_YOUR_PAYMENT, NOT_YOU_IN_ENGLISH, CALL_IT_OFF, ASKS_THEN_LINKS].map((words) => words.exec(source)?.index ?? -1).filter((at) => at >= 0);
  if (!asked.length) return false;
  const behind = source.slice(Math.min(...asked));
  return [...source.matchAll(LINK), ...behind.matchAll(BARE_HOST)].some(([link]) => !ownHost(link, source, sender ?? '', country, true));
};
/** "…/receipt/DJB2KX81QR" beside "Your transaction number is DJB2KX81QR". */
const carriesReference = (link: string, source: string): boolean =>
  (link.match(/[A-Z0-9]{8,}/g) ?? []).some((code) => /\d/.test(code) && source.replace(LINK, ' ').includes(code));

const sentences = (source: string): Span[] => {
  const out: Span[] = []; let start = 0;
  for (const stop of source.matchAll(/[.!?](?=\s|$|\p{Lu})|\n+|[•|]|\*(?=\s|\p{Lu})/gu)) {
    const end = stop.index + stop[0].length;
    if (end > start) out.push({ start, end });
    start = end;
  }
  if (start < source.length) out.push({ start, end: source.length });
  return out;
};

/**
 * The message with its harmless words blanked, for the wording guards only.
 * `counterparty` is where the shop or person is named. For Review (`review`) any link under a
 * payment that names its account or balance is set aside too: a person looks
 * at the row before it counts. Never from a private telephone number.
 */
export const settledWording = (
  source: string, sender: string | undefined, reading: WorldReading | null,
  { country = null, counterparty = [], review = false }: { country?: string | null; counterparty?: readonly Span[]; review?: boolean } = {},
): string => {
  if (!reading || (reading.status !== 'posted' && reading.status !== 'likely') || !reading.principal || (reading.direction === 'unknown' && !review)) return source;
  const blanks: Span[] = [];
  for (const name of counterparty) for (const word of source.slice(name.start, name.end).matchAll(IN_A_NAME)) {
    blanks.push({ start: name.start + word.index, end: name.start + word.index + word[0].length });
  }
  const money: Span[] = [reading.principal, reading.balance, reading.tail].filter((span): span is NonNullable<typeof span> => span !== null);
  const holdsMoney = (span: Span): boolean => money.some((item) => item.start < span.end && item.end > span.start);
  for (const [pattern, when] of SHAPES) {
    if (when && !when(reading, source)) continue;
    for (const match of source.matchAll(pattern)) blanks.push({ start: match.index, end: match.index + match[0].length });
  }
  // "Hai pagato 4,50 € e ricevuto 0,45 € di Cashback": what the bank gives back for the payment, the figure and its word.
  if (spent(reading)) for (const { figure, role } of reading.figures) {
    const word = role === 'k' && figure !== reading.principal ? reading.marks.find(({ meaning, start, end }) => meaning === 'k' && (start >= figure.end ? start - figure.end <= 4 : end <= figure.start && figure.start - end <= 16)) : undefined;
    if (word) blanks.push({ start: Math.min(figure.start, word.start), end: Math.max(figure.end, word.end) });
  }
  const own = accounted(reading);
  const parts = sentences(source);
  const refusedLinks: Span[] = [];
  for (const link of source.matchAll(LINK)) {
    const span = { start: link.index, end: link.index + link[0].length };
    const part = parts.find((item) => item.start <= span.start && item.end > span.start) ?? span;
    const before = source.slice(part.start, span.start);
    const theirs = ownHost(link[0], source, sender ?? '', country);
    const harmless = (review && !/^\s*\+?[\d\s().-]{7,}$/.test(sender ?? '')) || theirs || (!PUSHES.test(before) && (carriesReference(link[0], source) || (reading.balance !== null && spent(reading))));
    if (!harmless || !(own || theirs)) { refusedLinks.push(span); continue; }
    const prompt = LINK_PROMPT.exec(before);
    // A sentence that only leads to the link goes with it; one that also holds the payment loses just the prompt.
    blanks.push(holdsMoney({ start: part.start, end: span.start }) ? { start: prompt ? part.start + prompt.index : span.start, end: span.end } : { start: part.start, end: span.end });
  }
  // "A $65.00 debit … was returned unpaid. An NSF fee of $10.00 has been charged": the sentence of the payment that failed.
  const charged = reading.family === 'fee' && spent(reading);
  for (const part of parts) {
    if (charged && !holdsMoney(part) && reading.marks.some(({ meaning, start, end }) => meaning === 'X' && start >= part.start && end <= part.end)) blanks.push(part);
    if (holdsMoney(part) || refusedLinks.some((link) => link.start < part.end && link.end > part.start)) continue;
    const text = source.slice(part.start, part.end);
    if ((own && OFFER.test(text)) || SPLIT_OFFER.test(text) || (NOT_YOU.test(text) && !ASKS_A_REPLY.test(text))) blanks.push(part);
  }
  if (!blanks.length) return source;
  let text = source;
  for (const { start, end } of blanks) if (end > start) text = text.slice(0, start) + ' '.repeat(end - start) + text.slice(end);
  return text;
};
