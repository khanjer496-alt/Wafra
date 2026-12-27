/**
 * Reads one bank or wallet alert from anywhere, in any of 73 languages.
 *
 * It runs only when the launch grammars and the worldwide packs could not
 * settle a message, and it decides nothing about posting: world-alert-event.ts
 * turns the reading into the same UniversalBankEvent they produce, and the
 * same policy, Review and Possible-transaction steps judge it.
 *
 * Data, not grammar: the vocabulary says which words mean "taken out",
 * "came in", "balance", "declined", "your code is"; the shape of the message
 * says which figure each word governs. A figure belongs to the nearest label
 * before it. A completed movement needs a word that says so or the
 * unmistakable shape of a ledger line; anything less stays a question.
 */
import { tradesOf } from '@/lib/trade-words';
import { WORLD_COUNTRIES, WORLD_PLAIN, WORLD_WORDS } from '@/lib/world-alert-data.generated';
import { daysIn, monthAlone, namesDay } from '@/lib/world-days';
import { asciiDigits, foldText, foldWithMap } from '@/lib/world-fold';
import { namesAMovement, readNoticeTitle, tellsNoPayment } from '@/lib/notice-heading';
import { isYetToBeDone, saysItWentThrough, waitsToBeFetched, withoutGeneralNotes } from '@/lib/stated-outcome';
import { anothersMoney, asksToApprove, asksWhetherYou, cameBack, tapsToApprove, comparesPayments, countsOfALimit, A_LIMIT, GOT_SENT, isPaperwork, isSuspected, isUndone, LAST_TIME, namesSuspicion, orderAt, ordersToPay, PAST_PERIOD, requestAt, saysNot, saysNotDone, theyGotIt, titleUndoes, twoPayments, wasPutRight, wasUpdated, WILL_BE, withoutAdvice, wonders, madeBySomeone, supposes } from '@/lib/world-alert-doubt';
import { creditCalledOff, gaveSomebody, namesSomebody, takesBack, wasCalledOff, youGaveBack } from '@/lib/world-given-back';
import { couldHave, addsUpAPeriod, awaitsClearing, backToSender, countsOverATime, goesOverTheLimit, headedAsASum, leftToSpend, mayBeHad, mayBeSplit, mustBePaid, notBackYet, outOfASum, reachedAGoal, shopsCode, soldABundle, spentOnAKind, tellsAnAverage, tellsTerms, youCounted } from '@/lib/world-tallies';
import { scanWorldMoney, type WorldFigure, type WorldMoneyValue } from '@/lib/world-money';

/** What a vocabulary phrase means; the letters are the generated file's. */
type Meaning = string;
const DEBIT_DONE = 'd', CREDIT_DONE = 'c', DEBIT_NOUN = 'n', CREDIT_NOUN = 'h', NEUTRAL = 'z', NEUTRAL_DONE = 'Z', INTO_YOURS = 'w', RECEIPT = 'Y',
  PURCHASE = 'p', TRANSFER = 't', CASH = 'a', FEE = 'f', REFUND = 'r', SALARY = 's', BILL = 'b', TOPUP = 'u', SUBSCRIPTION = 'v', CASHBACK = 'k',
  LOAN = 'l', CARD_PAYMENT = 'y', INCOMING = 'i', OUTGOING = 'j', DEPOSIT = 'q', FAILED = 'X', PENDING = 'H', FUTURE = 'F', REQUEST = 'Q', CODE = 'O',
  PROMO = 'P', DUE = 'D', BALANCE = 'B', AVAILABLE = 'A', LIMIT = 'L', CARD = 'C', ACCOUNT = 'N', REFERENCE = 'R', SUMMARY = 'S', CONDITIONAL = 'I', THRESHOLD = 'T', TODAY = 'J', TAIL_BEFORE = 'E', NOTICE = 'W', SENDING = 'V', APPROVED = 'G', FINISHED = 'K', USED = 'M', ARRIVED = 'x',
  /** A refusing word inside what looks like a shop's name: "EMPORIO ESTORNO", "at CITY STORE DECLINED". */ DOUBTED = 'U',
  /** A fee that was not taken: "komissiyasız", "no transaction fee". */ NOTHING = '0';
/** Words that name or report a movement: a figure beside one is what moved. */
const MOVES = 'dcnhzZwYptarsbuvklyijq';
/** Words that own a figure which is not the movement. */
const SIDES = 'BALDSfR';
/** "at", "from", "to", "on": grammar, never evidence of a language on their own. */
const SMALL = 'mgoe';

/* ── vocabulary index ───────────────────────────────────────────────────── */

interface Entry { text: string; last: number; langs: number[]; meanings: string[] }
const LANGS = Object.keys(WORLD_WORDS);
const LANG = new Map(LANGS.map((lang, index) => [lang, index]));
/** What a language may hang on the end of a listed word ("débitée", "transferuri", "kartınızdan", "рахунку"). */
const ANY = (letters: number): RegExp => new RegExp(`^.{1,${letters}}$`, 'u');
const ENDINGS = LANGS.map((lang) => ({ en: /^s$/, fr: /^(?:e|s|es)$/, es: /^(?:s|es|a|o|as|os)$/, ca: /^(?:s|es|a|at|ada)$/, pt: /^(?:s|es|a|o|as|os)$/, it: /^[aeio]$/,
  ro: /^(?:a|e|i|ii|le|lui|ul|ului|ea|uri|urile)$/, de: /^(?:e|n|en|s|es|er|em)$/, nl: /^(?:e|en|s|t)$/, af: /^(?:e|s|te)$/, sv: /^(?:en|et|er|n|s|a|ar|or)$/,
  nb: /^(?:en|et|er|e|s|r|ne)$/, da: /^(?:en|et|er|e|s|r|ne)$/, ht: /^$/, pap: /^$/, sw: /^$/, vi: /^$/, id: /^(?:nya|an)$/, ms: /^(?:nya|an)$/, fil: /^$/ } as Record<string, RegExp>)[lang]
  ?? (/^(?:tr|az|kk|ky|uz|tk|mn|fi|et|hu|ka|hy|bn|ta|si)$/.test(lang) ? ANY(6) : /^(?:ar|he|fa|ur|am)$/.test(lang) ? ANY(4) : ANY(3)));
const UNSPACED = /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const LETTER = /\p{L}/u;
const letter = (ch: string | undefined): boolean => !!ch && ((ch >= 'a' && ch <= 'z') || (ch > '\u007f' && LETTER.test(ch)));

let index: Map<string, Entry[]> | null = null;
const vocabulary = (): Map<string, Entry[]> => {
  if (index) return index;
  const byText = new Map<string, Entry>();
  for (const [lang, packed] of Object.entries(WORLD_WORDS)) {
    const id = LANG.get(lang)!;
    for (const group of packed.split('~')) {
      const meaning = group[0];
      for (const text of group.slice(2).split('|')) {
        let entry = byText.get(text);
        if (!entry) { entry = { text, last: text.length - (text.lastIndexOf(' ') + 1), langs: [], meanings: [] }; byText.set(text, entry); }
        const at = entry.langs.indexOf(id);
        if (at < 0) { entry.langs.push(id); entry.meanings.push(meaning); } else entry.meanings[at] += meaning;
      }
    }
  }
  index = new Map();
  for (const entry of byText.values()) {
    const key = entry.text.slice(0, 2);
    const bucket = index.get(key);
    if (bucket) bucket.push(entry); else index.set(key, [entry]);
  }
  for (const bucket of index.values()) bucket.sort((a, b) => b.text.length - a.text.length);
  return index;
};

interface Hit { from: number; to: number; /** Its first letter. */ first: string; langs: number[]; meanings: string[]; loose: number }
export interface WorldMark { start: number; end: number; from: number; to: number; meaning: Meaning; loose: number; /** "not", "will be" beside a finished word */ undoes?: true }

/** Vowel signs and stops of India's scripts belong to the word: what follows one is the middle of it, and no new word. */
const SIGN = /[\u0900-\u0dff]/u;
const signOfWord = (ch: string | undefined): boolean => !!ch && SIGN.test(ch) && /\p{M}/u.test(ch);
/** "848.00 EGPعند", "בNETFLIX", "UPIद्वारे": where Latin letters meet those of another alphabet, one word ends and the next begins. */
const meets = (left: string | undefined, right: string | undefined): boolean => !!left && !!right && (left < '\u0250' ? right >= '\u0530' && letter(left) : right < '\u0250' && left >= '\u0530' && letter(right));

const wordStarts = (text: string, glued: (index: number) => boolean): number[] => {
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (!letter(ch)) { if (ch === '+' || ch === '-' || ch === '@' || ch === '#' || ch === '%') out.push(i); continue; }
    if (UNSPACED.test(ch)) { out.push(i); continue; }
    if ((letter(text[i - 1]) || signOfWord(text[i - 1])) && !UNSPACED.test(text[i - 1]) && !meets(text[i - 1], ch) && !glued(i)) continue;
    // בחו"ל, ש"ח, ארה"ב: the letter behind that sign ends an abbreviation and is no "to" or "in".
    if (ch >= '\u05d0' && ch <= '\u05ea' && /["\u05f4\u201d]/.test(text[i - 1] ?? '') && text[i - 2] >= '\u05d0' && text[i - 2] <= '\u05ea' && !letter(text[i + 1])) continue;
    out.push(i);
    // و + ال…, ب, ل, ك, ف, س and the Hebrew prefixes are written onto the word.
    if (ch >= '\u0600' && ch <= '\u06ff') {
      for (let skip = 1; skip <= 4 && letter(text[i + skip]); skip += 1) { if (/^[وف]?[بلكس]?(?:ال|ل)?$/.test(text.slice(i, i + skip))) out.push(i + skip); }
    } else if (ch >= '\u05d0' && ch <= '\u05ea') {
      for (let skip = 1; skip <= 2 && letter(text[i + skip]); skip += 1) { if (/^[ובלמהשכ]+$/.test(text.slice(i, i + skip))) out.push(i + skip); }
    }
  }
  return out;
};

/** Which letters a word is written in: 0 for Latin, else the block of the alphabet. */
const scriptOf = (first: string): number => { const code = first.codePointAt(0)!; return code < 0x370 ? 0 : code < 0x400 ? 1 : code < 0x530 ? 2 : code >> 7; };

const findHits = (text: string, glued: (index: number) => boolean): Hit[] => {
  const words = vocabulary();
  const hits: Hit[] = [];
  for (const from of wordStarts(text, glued)) {
    const buckets = [words.get(text.slice(from, from + 2)), letter(text[from + 1]) && !meets(text[from], text[from + 1]) ? undefined : words.get(text[from])];
    for (const bucket of buckets) {
      if (!bucket) continue;
      for (const entry of bucket) {
        if (!text.startsWith(entry.text, from)) continue;
        const to = from + entry.text.length;
        const last = text[to - 1];
        let tail = 0;
        if (letter(last) && !UNSPACED.test(last)) while (tail <= 6 && letter(text[to + tail]) && !UNSPACED.test(text[to + tail]) && !meets(text[to + tail - 1], text[to + tail])) tail += 1;
        if (tail === 0) { hits.push({ from, to, first: text[from], langs: entry.langs, meanings: entry.meanings, loose: 0 }); continue; }
        // "NORTH BRIDGE LIMITED" is a company, and not Spain's "límite".
        if (entry.text === 'limite' && text.startsWith('limited', from)) continue;
        if (entry.last < 4) { if (entry.last < 3 || !(last >= '\u0590' && last <= '\u06ff')) continue; }
        const langs: number[] = []; const meanings: string[] = [];
        const ending = text.slice(to, to + tail);
        entry.langs.forEach((lang, i) => { if (ENDINGS[lang].test(ending)) { langs.push(lang); meanings.push(entry.meanings[i]); } });
        if (langs.length) hits.push({ from, to, first: text[from], langs, meanings, loose: tail });
      }
    }
  }
  return hits;
};

/** The languages this message is written in: the best match, and any other nearly as good (two scripts, or mixed English). */
const spokenLanguages = (hits: readonly Hit[], country: string | null): Set<number> => {
  const score = new Array<number>(LANGS.length).fill(0);
  const script = new Array<number>(LANGS.length).fill(0);
  for (const hit of hits) hit.langs.forEach((lang, i) => {
    if ([...hit.meanings[i]].every((meaning) => SMALL.includes(meaning))) return;
    score[lang] += hit.to - hit.from; script[lang] = Math.max(script[lang], scriptOf(hit.first));
  });
  // A country's own languages settle what a short alert could be in two (Dutch or Afrikaans, Croatian or Serbian).
  const local = new Set(((country && WORLD_COUNTRIES[country]?.split('~')[5]?.split('|')) || []).map((lang) => LANG.get(lang)));
  for (const lang of local) if (lang !== undefined) score[lang] *= 1.6;
  const best = Math.max(...score);
  // "$12.34 at Coles", "12,34 € bei REWE": nothing but a small word, which belongs to the country's own language.
  if (!best) return new Set([...local].filter((lang): lang is number => lang !== undefined));
  const english = LANG.get('en')!;
  // "P2P TRANSFER / ნაშთი: 12.00 GEL": one word of the country's own language, in letters no other language here has.
  const leading = script[score.indexOf(best)];
  // "$12.34 at Coles. Tap to see more": one short word that happens to be a far language's, where the country's own say nothing.
  // "Af: € 12,34 Albert Heijn" opens with its heading, and that is no accident.
  const opens = hits.some((hit) => hit.from === 0 && hit.langs.some((lang) => score[lang] === best));
  if (best < 6 && leading === 0 && !opens && local.size && [...local, english].every((lang) => lang === undefined || !score[lang])) return new Set([...local].filter((lang): lang is number => lang !== undefined));
  return new Set(score.map((value, lang) => ({ value, lang })).filter(({ value, lang }) => value > 0 && (value >= best * (lang === english ? 0.3 : !local.size || local.has(lang) ? 0.62 : 0.9) || (local.has(lang) && script[lang] !== leading && script[lang] !== 0))).map(({ lang }) => lang));
};

/** Phrases that speak for the words inside them: "credit limit" is no credit, "insufficient balance" no balance. */
const GOVERNS = new Set([CARD, ACCOUNT, LIMIT, AVAILABLE, BALANCE, REFERENCE, DUE, FUTURE, FAILED, PENDING, REQUEST, CODE, PROMO, SUMMARY, CONDITIONAL, RECEIPT, NOTICE]);
const SAYS_SIDE = new Set([DEBIT_DONE, CREDIT_DONE, DEBIT_NOUN, CREDIT_NOUN]);
/** Words inside a link or an address, and names made of alert words (OTP Bank, Panama's Clave cash machines), say nothing about money. */
const LINK = /\byou have received a (?:new )?(?:notification|message|alert)\b|\botp\s?(?:bank|banka|banki|banca|direkt|leasing|mobil)\p{L}*|^\s*otp(?=\s?:?\s?(?:kartya|szamla|atutalas|keszpenz|vasarlas|terheles|jovairas))|\b(?:atm|red|sistema|tarjeta) clave\b|(?:https?:\/\/|www\.)\S+|\S+@\S+\.\p{L}{2,}|(?<![\p{L}\d.])(?:[\p{L}\d-]+\.)+(?:com|net|org|info|co|io|me|ly|app|xyz|top|cc|click|link|site|online|shop|club|vip|ru|ua|de|fr|es|it|nl|br|mx|in|id|vn|jp|kr|cn|tw|hk|tr|pl|cz|ke|ng|za|uk|au|ca|us|eu)(?:\/\S*)?(?![\p{L}\d])/gu;
/** One word typed with letters of two alphabets ("Оplata", "лiмiт") is read in the alphabet most of it uses. */
const LATIN_TWINS = 'aeopcxyikmthb'; const CYRILLIC_TWINS = 'аеорсхуікмтнв';
const oneAlphabet = (text: string): string => text.replace(/[a-z\u0400-\u04ff]{2,}/g, (word) => {
  const latin = (word.match(/[a-z]/g) ?? []).length;
  if (latin === 0 || latin === word.length) return word;
  const [from, to] = latin * 2 >= word.length ? [CYRILLIC_TWINS, LATIN_TWINS] : [LATIN_TWINS, CYRILLIC_TWINS];
  return word.replace(/./g, (ch) => (from.includes(ch) ? to[from.indexOf(ch)] : ch));
});
/** "Bonifico di 50 euro: fatto!", "Overboeking van € 50: gelukt!": the last word, behind a colon. */
const AND_DONE = /(?<=\d[^\n:!?]{0,60}:\s?)(?:fatt[oa]|done|gelukt|klaar|listo|lista|hecho|hecha|feito|feita|pronto|fait|hotovo|erledigt|geschafft|gotowe|kesz|gotovo|готово|сделано|зроблено|gata|klart|klar|ferdig|valmis|tamam|hazir|gatavs|padaryta|έγινε|εγινε|xong|selesai|beres)(?=\s?!)/gu;
/** "Vaše platba kartou 120 Kč u NORTHSHOP prošla.", "Плаќањето од 500 ден. помина.": it went through. "Splatnost částky 500 Kč prošla" did not. */
const WENT_THROUGH = /(?<!(?:platnost|lhut|termin|waznosc|срок|термин|рок)[^\n.!?]{0,120})(?<=\d[^\n!?]{0,80}\s)(?:prosl[aoy]|prosel|presl[ao]|presiel|przeszl[ao]|przeszedl|прошл[ао]|пройшл[ао]|премина|помина|мина)(?=\s?(?:[.!\n]|$))/gu;
const CUT_DOWN = /(?<=(?<!\p{L})(?:purchase|payment|transaction|charge|order|fare)\s(?:was|has\sbeen)\s)(?:decreased|reduced|lowered)(?=\sby\s(?:[\p{Sc}a-z]{1,4}\.?\s?)?\d)/giu;
/** A word that means a payment only with what follows its figure: "وخصم 114 من محفظتك" takes money, "وخصم 20 على مشترياتك" is a discount. */
const AROUND_FIGURE: readonly (readonly [Meaning, RegExp])[] = [
  [FINISHED, AND_DONE], [NEUTRAL_DONE, AND_DONE],
  [DEBIT_DONE, /(?<=\d[^\n:!?]{0,60}:\s?)(?:pagat[oa]|pagad[oa]|pag[oa]|paye|bezahlt|betaald|zaplacen[oa]|zaplacon[oa]|oplacen[oa]|placen[oa]|оплачен[оа]?|сплачено|платено|πληρωθηκε|platit[a]?|odendi|maksettu|betalt|fizetve|makstud|apmaksats|paid)(?=\s?!)/gu],
  [FINISHED, WENT_THROUGH], [NEUTRAL_DONE, WENT_THROUGH],
  // "Your ride was decreased by £5": that much of it came back.
  [REFUND, CUT_DOWN], [CREDIT_DONE, CUT_DOWN],
  // "£5 from £20 spent", "10% off £50": so much off when so much is spent.
  [PROMO, /(?<=(?:\p{Sc}\s?\d[\d.,]*|\d[\d.,]*\s?(?:\p{Sc}|%|(?:usd|eur|gbp|cad|aud|nzd|inr|aed|sar|zar|ngn|kes|php|myr|sgd|hkd)))\s)(?:from|off|back\son|back\sfrom|back)(?=\s(?:every\s|the\s|your\s|a\s)?(?:\p{Sc}\s?\d[\d.,]*|\d[\d.,]*\s?(?:\p{Sc}|(?:usd|eur|gbp|cad|aud|nzd|inr|aed|sar|zar|ngn|kes|php|myr|sgd|hkd)))\s(?:spent|spend)(?!\p{L}))/gu],
  // "결제금액 120,000원 (10/12기준)": what a statement asks for, counted up to that day.
  [DUE, /(?<=결제\s?(?:예정\s?)?금액\s?:?\s?[\d,]+\s?원[^\n]{0,40}\(?\d{1,2}[./]\d{1,2}\s?)기준/gu],
  // "Você cobrou R$ 20 de Ana Silva", "Ana Silva cobrou R$ 20 de você": asked for between two people, where a shop's "cobrou" takes it.
  [REQUEST, /(?<=(?<!\p{L})voce\s(?:ja\s)?)cobrou|(?<!\p{L})cobrou(?=\s[^\n.!?]{0,8}?\d[\d.,]*\s(?:de|a)\svoce(?!\p{L}))/gu],
  // "Your card has been authorized by NORTHSHOP in the amount of $50.00".
  [DEBIT_DONE, /(?<=(?<!\p{L})card\s(?:(?:ending\s)?(?:in\s)?[x*.\d]{3,8}\s)?(?:has\sbeen|was)\s)authori[sz]ed(?=\s(?:by|at)\s)/gu],
  // "12,40 PLN mniej na koncie", "10,00 PLN więcej na koncie": so much less there, and so much more.
  [DEBIT_DONE, /(?<=\d\s?(?:zl|pln|eur|usd|gbp|chf)\s)mniej(?=\s+na\s+(?:\p{L}+\s+)?(?:kon[ct]|rach))/gu],
  [CREDIT_DONE, /(?<=\d\s?(?:zl|pln|eur|usd|gbp|chf)\s)wiecej(?=\s+na\s+(?:\p{L}+\s+)?(?:kon[ct]|rach))/gu],
  // "您账户3301于10月11日18:20向周敏(尾号7754)转账人民币2,000.00元": at that minute, to that person.
  [DEBIT_DONE, /(?<=[于於在][^，。,\n]{2,24}向[^，。,\n]{1,30})转[账帳賬]|(?<=[于於在][^，。,\n]{2,24}向[^，。,\n]{1,30})轉[账帳賬]/gu],
  [CREDIT_DONE, /(?<=จาก[a-z]{2,6}\s?\/?\s?[x*]{0,4}-?\d{3,12}\s?)เข้า(?=\s?(?:บ\/ช|บช\.?|บัญชี)?\s?[x*]{1,4}-?\d{3,6}(?!\d))/gu],
  // "已从尾号5518账户足额扣收", "已於12/10自帳號末五碼66402轉繳": taken from there, whatever the word for the taking.
  [DEBIT_DONE, /(?<=已(?:[于於][^，。！!\n]{2,16})?[从從自由][^，。！!\n]{2,30}?)(?:扣收|扣款|扣除|[扣代]缴|[扣代轉]繳|划扣|代扣|转出|轉出|支付|付款|还款|還款|缴费|繳費)/gu],
  // "TK *1234 nhận 1.500.000 VND từ NGUYEN THI LAN": got the sum from somebody. "xác nhận" is to confirm it.
  [CREDIT_DONE, /(?<!(?<!\p{L})(?:xac|ghi|chap|cong|tiep|nguoi|ben|de|hay|se|duoc|can|muon|moi|co the|vui long|quy khach|yeu cau)\s)(?<!\p{L})nhan(?=\s+\+?\s?\d[\d.,]*\s?(?:vnd|dong|d|₫)\s+tu\s+\p{L})/gu],
  // "to your GCash wallet", "in your Everyday Saver account": whose it is, with the name between.
  [INTO_YOURS, /(?<!\p{L})(?:in|into|to|on|onto|back\s+to)\s+your\s+(?:(?!from\s)[\p{L}\d&'’.-]+\s+){1,3}(?:accounts?|a\/c|acct?|wallet|balance|pot|savings|saver)(?!\p{L})/gu],
  // "Target issued a $34.99 credit to your Visa", "issued you a refund of $20".
  [CREDIT_DONE, /(?<!\p{L})issued(?=\s+(?:you\s+)?an?\s+(?:\S{1,14}\s+(?:statement\s+|account\s+|partial\s+)?)?(?:credit|refund)(?!\p{L}))/gu],
  // "您已為 0900-000-000 儲值 NT$300": filled, for that number.
  [FINISHED, /(?<=已[為为幫帮替][^，。\n]{2,24}?)(?:儲值|储值|充值|加值)/gu], [NEUTRAL_DONE, /(?<=已[為为幫帮替][^，。\n]{2,24}?)(?:儲值|储值|充值|加值)/gu],
  // "在 港鐵 支付HKD5.9": paid, right before the sum and with nothing that asks for it.
  [DEBIT_DONE, /(?<![请請需待应應未可须須将將要代能法才低再先])支付(?=\s?(?:HKD?|NTD?|TWD|RMB|CN[YH]|MOP|SGD|US)?\s?[¥￥$＄]?\s?\d)/giu],
  // "Crédito por Q.200.00 en la Agencia": money in. "Tarjeta de crédito por $50" is what paid.
  [CREDIT_NOUN, /(?<!(?<!\p{L})(?:de|a|con|al|del|su|tu)\s)(?<!\p{L})cr[eé]dito\s+por(?=\s+(?:[\p{Sc}A-Z]{1,4}\.?\s?)?\d)/giu],
  [DEBIT_DONE, /(?<![\u0620-\u064a])[وف]?خصم(?=\s+(?:مبلغ\s+)?\d[\d.,]*\s*(?:[^\s\d]{1,8}\s+){0,2}من\s*(?:محفظ|حساب|بطاق|رصيد)ت?ك(?![\u0620-\u064a]))/gu],
];
/**
 * "Zahlung nicht erfolgreich", "Pago no completado", "Оплата не прошла", "支付未完成", "सफल नहीं हुआ": the word beside a finished one that
 * undoes it, by language, as folded text. `later` puts it off instead: "será procesado", "genehmigt werden", "请完成支付".
 * One pair stands before the finished word, one behind it.
 */
interface Undone { not?: RegExp; later?: RegExp; notAfter?: RegExp; laterAfter?: RegExp }
const UNDONE_SOURCE: Readonly<Record<string, readonly [string, string?, string?, string?]>> = {
  en: ["(?:not|never|cannot|unable to|(?<=\\p{L})n't)(?: (?:yet|been|be|fully|have|has|successfully))*", '(?:to|must|should|will|would|can|may|needs? to) be(?: \\p{L}+)?|(?:is|are|still|now) being|until|unless|once|before'],
  'es gl ca': ['no(?: (?:ha|han|fue|fueron|ser|sido|se|pudo|puede|pudieron|esta|logro|podido|aun|todavia|sera))*', '(?:sera|seran|siendo|para ser|debe ser|puede ser|pendiente de ser)'],
  pt: ['nao(?: (?:foi|foram|ser|sido|pode|podera|esta|ainda|se|houve))*', '(?:sera|serao|sendo|a ser|deve ser|pode ser)'],
  fr: ['(?:pas|non|jamais)(?: (?:ete|encore|pu|etre|bien))*', '(?:sera|seront|doit etre|peut etre|va etre)'],
  it: ['non(?: (?:e|stato|stata|stati|ancora|puo|essere|andato|andata|sono|si))*', '(?:sara|saranno|verra|deve essere|puo essere)'],
  ro: ['nu(?: (?:a|s-a|au|fost|putut|fi|este|e|inca))*', '(?:va fi|vor fi|sa fie|trebuie)'],
  de: ['(?:nicht|kein|keine|nie)(?: (?:mehr|vollstandig|erfolgreich|korrekt|ganz))*', '(?:wird|werden)(?: \\p{L}+){0,3}', undefined, 'werden(?!\\p{L})'],
  'nl af': ['(?:niet|nie)(?: (?:volledig|correct|succesvol|meer))*', '(?:wordt|worden|zal)(?: \\p{L}+){0,3}', undefined, '(?:worden|wordt)(?!\\p{L})'],
  'da nb': ['ikke(?: (?:blitt|blevet|bli|vaere|helt|korrekt))*', '(?:bliver|blir|vil bli|vil blive|skal)(?: \\p{L}+)?'],
  sv: ['(?:inte|ej|icke)(?: (?:blivit|ha|kunnat|helt|annu|korrekt))*', '(?:blir|ska|skall|kommer att)(?: \\p{L}+){0,2}'],
  is: ['ekki(?: \\p{L}+)?', 'verdur(?: \\p{L}+)?'],
  fi: ['(?:ei|eivat)(?: (?:ole|voitu|viela|saatu))*'], et: ['ei(?: (?:ole|olnud|saanud|veel))*'],
  lv: ['(?:nav|netika|nevareja)(?: \\p{L}+)?', 'tiks'], lt: ['(?:nebuvo|nera|negalejo)(?: \\p{L}+)?', 'bus'],
  pl: ['nie(?: (?:zostala|zostalo|zostal|moze|byc|moglo|mogla|mogl|udalo|sie|jest|byla|bylo))*', '(?:zostanie|zostana|bedzie|beda)'],
  cs: ['(?:nebyl[aoiy]?|neni|nelze|nemohl[ao]?)(?: (?:byt|jeste|dosud))*', '(?:bude|budou)'],
  sk: ['(?:nebol[aoi]?|nie je|nie|nemohl[ao]?)(?: (?:byt|este))*', '(?:bude|budu)'],
  hu: ['(?:nem|nincs)(?: (?:lett|volt|kerult|meg))*'],
  'hr bs sr cnr': ['(?:nije|nisu|nece|ne)(?: (?:bil[aoi]?|bio|mogl[ao]|mogao|biti|jos))*', '(?:bice|bit ce|ce biti|mora biti)'],
  sl: ['(?:ni|niso|ne)(?: (?:bil[aoi]?|mogoce|se|biti|bo))*', '(?:bo|bodo)'],
  'ru uk be bg mk': ['(?:не|ни|ne)(?: (?:е|беше|бе|бил[аио]?|был[аио]?|був|була|було|може|может|быть|бути|бъде|да|са))*', '(?:будет|будут|буде|будуть|будзе|ще бъде|да бъде|ќе биде)'],
  el: ['(?:δεν|μη|μην)(?: (?:εχει|μπορεσε|μπορει|να|ηταν))*', '(?:θα|να)(?: \\p{L}+)?'],
  sq: ['nuk(?: (?:eshte|u|ka|mund|te))*', 'do te(?: \\p{L}+)?'], hy: ['(?:չի|չէ)(?: \\p{L}+)?'], ka: ['(?:ვერ|არ)(?: \\p{L}+)?'],
  ar: ['(?:لم|لا|غير|ليس|ليست|لن|ما)(?: (?:يتم|تتم|يكن|تكن|تمت))*', '(?:سيتم|سوف|ستتم)(?: \\p{L}+)?'],
  he: ['(?:לא|טרם|אינה|אינו)(?: (?:ניתן|היתה|הייתה|היה))*', '(?:יהיה|תהיה|יש)(?: \\p{L}+)?'],
  fa: ['(?:نا|غير)', undefined, '\\s?ن(?:شد|مي)\\p{L}*'], ur: ['نه', undefined, '\\s(?:نهيں|نهین|نه)'],
  'hi mr ne': ['', undefined, '\\s?(?:नहीं|नही|नाही|भएन|हुन सकेन)'], bn: ['', undefined, '\\s?(?:হয়নি|হয়নি|হয় নি|নয়)'],
  'id ms': ['(?:tidak|belum|tak|tiada|gagal)(?: (?:dapat|bisa|boleh|telah))*', '(?:akan|sedang|sila|mohon|harap|segera|untuk)'],
  fil: ['(?:hindi|di)(?: (?:pa|na|naging))*'], vi: ['(?:khong|chua)(?: (?:duoc|the))*', '(?:se|dang|vui long|can)(?: duoc)?'],
  th: ['(?:ไม่|มิได้)(?:ได้รับการ|ได้รับ|ได้)?', '(?:จะ|กําลัง|โปรด|กรุณา)'], lo: ['(?:ບໍ່|ບໍ່ໄດ້)'], km: ['(?:មិន|មិនទាន់|មិនបាន)'],
  'zh-Hans zh-Hant': ['(?:未|不|没|沒|没有|沒有|未能|无法|無法|未被)', '(?:请|請|尽快|儘快|待|将|將|正在|去|继续|繼續)\\p{L}?'],
  ja: ['未', undefined, '(?:して|されて|できて)?(?:いません|いない)|(?:しま|できま|されま)せん', 'して(?:ください|下さい)|待ち|予定|する|します'],
  ko: ['(?:미|안 ?|못 ?)', undefined, '(?:가 |이 )?(?:되지|하지) ?(?:않|못)|에? ?실패', ' ?(?:해 ?주세요|하세요|하려면|될 예정|예정|대기)'],
  'tr az uz kk ky': ['', undefined, '\\s(?:degil|deyil|olmadi|emas|emes|емес|эмес|болмады)'],
  sw: ['(?:haija|hayaja|haikuwa|si)(?: \\p{L}+)?', '(?:ita|yata)\\p{L}*'], ht: ['pa(?: te)?'], mg: ['tsy'], mn: ['', undefined, '\\s?(?:үгүй|болсонгүй)'],
};
const UNDONE = new Map<number, Undone>(Object.entries(UNDONE_SOURCE).flatMap(([codes, [not, later, notAfter, laterAfter]]) => {
  const spaced = !/^(?:th|lo|km|zh|ja|ko)/.test(codes);
  const before = (words: string | undefined): RegExp | undefined => (words ? new RegExp(`${spaced ? '(?<![\\p{L}\\p{M}\\d])' : ''}(?:${words.replace(/ /g, spaced ? '\\s' : ' ')})${spaced ? '\\s' : ''}$`, 'u') : undefined);
  const after = (words: string | undefined): RegExp | undefined => (words ? new RegExp(`^${spaced && !words.startsWith('\\s') ? '\\s' : ''}(?:${words})`, 'u') : undefined);
  const rule: Undone = { not: before(not), later: before(later), notAfter: after(notAfter), laterAfter: after(laterAfter) };
  return codes.split(' ').map((code): [number, Undone] => [LANG.get(code) ?? -1, rule]);
}));
/**
 * "will automatically be debited", "será automaticamente debitado", "bliver automatisk trukket", "akan otomatis didebit": whatever stands
 * between the two words, the money has not left yet. By language, as folded text that ends right before the finished word.
 */
const ANY_WORD = "(?: (?:\\p{L}[\\p{L}'-]*|[^\\p{L}\\s]*\\d[^\\p{L}\\s]*|\\p{Sc}|[*•#]+))";
const AHEAD_SOURCE: Readonly<Record<string, string>> = {
  en: "(?:will|shall|(?<=\\p{L})'ll)(?: [\\p{L}-]+){0,2} (?:be|get)(?: [\\p{L}-]+){0,2}|(?:is|are) (?:going|due|set|scheduled|about) to(?: [\\p{L}-]+){0,2} (?:be|get)(?: [\\p{L}-]+){0,2}|(?<!\\bto )gets?(?: [\\p{L}-]+)?|(?:is|are)(?: [\\p{L}-]+)? (?:being|getting)(?: [\\p{L}-]+)?",
  'es gl ca': '(?:sera|seran)(?: \\p{L}+){0,2}|(?:va|van) a(?: \\p{L}+)? ser(?: \\p{L}+){0,2}',
  pt: '(?:sera|serao)(?: \\p{L}+){0,2}|(?:vai|vao)(?: \\p{L}+)? ser(?: \\p{L}+){0,2}',
  fr: '(?:sera|seront)(?: \\p{L}+){0,2}|(?:va|vont)(?: \\p{L}+)? etre(?: \\p{L}+){0,2}',
  it: '(?:sara|saranno|verra|verranno)(?: \\p{L}+){0,2}',
  ro: '(?:va|vor)(?: \\p{L}+)? fi(?: \\p{L}+){0,2}|(?:o sa|urmeaza sa)(?: \\p{L}+)? fie?(?: \\p{L}+){0,2}',
  // These put the card, the day and the sum in between: "wird am 20.10. mit 24,90 € belastet".
  de: `(?:wird|werden)${ANY_WORD}{0,8}`, 'nl af': `(?:wordt|worden|word|zal|zullen|sal)${ANY_WORD}{0,8}`,
  'da nb': `(?:bliver|blir|skal|vil(?: \\p{L}+)? bli(?:ve)?)${ANY_WORD}{0,5}`, sv: `(?:blir|ska|skall|kommer(?: \\p{L}+)? att)${ANY_WORD}{0,5}`, is: '(?:verdur|verda)(?: \\p{L}+){0,2}',
  lv: 'tiks(?: \\p{L}+){0,2}', lt: 'bus(?: \\p{L}+){0,2}', pl: '(?:zostanie|zostana|bedzie|beda)(?: \\p{L}+){0,2}',
  'cs sk': '(?:bude|budou|budu)(?: \\p{L}+){0,3}',
  // …and so do "wants to", "tried to" and "may": "Blue Door Books želi da naplati 24,90", "θέλει να χρεώσει", "сака да наплати".
  // The languages of the Balkans share their verbs: "naplati" is filed as Macedonian and read in Croatian.
  'hr bs sr cnr sl mk bg': "(?:bice|bit ce|ce(?: \\p{L}+)? biti|bo|bodo|ще бъдат?|ќе бидат?|ќе биде)(?: \\p{L}+){0,2}|(?:ce|cu|cemo|ће|ћу|ћемо|ќе|ще)(?: \\p{L}+)?|(?:zeli|zele|zelimo|жели|желе|moze|mogu|може|могу|lahko|hoce|хоће|planira(?:ju)?|планира(?:ју|ат)?|namj?erava(?:ju)?|намерава(?:ју)?|pokusava(?:ju)?|покушава(?:ју)?|poskusil[ao]?|pokusa(?:o|la|lo|li)|покуша(?:о|ла|ло|ли)|сака(?:ат)?|иска(?:т)?|можат|могат|се обиде|се обидува|се опита|се опитва|пробва)(?: (?:je|је|se|се))?(?: (?:da|да))?(?: \\p{L}+)?",
  'ru uk be': "(?:будет|будут|буде|будуть|будзе|будуць)(?: \\p{L}+){0,2}|(?:хочет|хотят|может|могут|пытал(?:ся|ась|ись)|пытается|попытал(?:ся|ась)|планирует|собирается|хоче|хочуть|може|можуть|намага(?:вся|лася|ється)|спробува(?:в|ла)|збирається|планує)(?: \\p{L}+)?",
  el: 'θα(?: \\p{L}+){0,2}|να(?: \\p{L}+)?', sq: '(?:do|mund|deshiron|tentoi|kerkon|perpiqet|planifikon) te(?: \\p{L}+){0,2}',
  ar: `(?:سيتم|سوف|ستتم)(?: \\p{L}+){0,2}|(?:تريد|يريد|عايز|عايزه|عاوز|حاول|حاولت|يحاول|تحاول|بيحاول|يمكن|ممكن|ترغب|يرغب|تنوي|ينوي|تعتزم|يعتزم)${ANY_WORD}{0,6}`,
  // "לחייב": Hebrew writes "to" in one piece with the verb.
  he: '(?:(?:יהיה|תהיה|יהיו)(?: \\p{L}+)? |ל)$',
  'id ms': '(?:akan|ingin|mau|mahu|hendak|bakal|mencoba|cuba|mencuba|berusaha|dapat|bisa|boleh|berencana|bercadang|berhak)(?: \\p{L}+){0,2}', vi: 'se(?: \\p{L}+){0,3}|(?:muon|co gang|co the|du dinh)(?: \\p{L}+){0,2}',
  ka: `(?:სურს|სურთ|შეუძლია|შეუძლიათ|შეიძლება|სცადა|სცადეს|ცდილობს|აპირებს|გეგმავს|უნდა)${ANY_WORD}{0,4}`, hy: "(?:ցանկանում է|ուզում է|կարող է|փորձեց|փորձում է|պատրաստվում է|պլանավորում է)(?: \\p{L}+)?",
  // These write no spaces: "จะหักเงิน", "想要扣款", "នឹងកាត់".
  th: '(?:จะ|ต้องการ|พยายาม|อาจ|อาจจะ|สามารถ|กําลังจะ|ประสงค์จะ)$', lo: '(?:ຈະ|ຕ້ອງການ|ຢາກ|ອາດ|ພະຍາຍາມ|ສາມາດ)$', km: '(?:នឹង|ចង់|អាច|ព្យាយាម)$',
  'zh-Hans zh-Hant': '(?:将|將|会|會|要|想|尝试|嘗試|试图|試圖|可|可能|可以|准备|準備|拟|擬|计划|計劃|打算|待|欲)$',
};
const AHEAD = new Map<number, RegExp>(Object.entries(AHEAD_SOURCE).flatMap(([codes, words]) => {
  const spaced = !/^(?:th|lo|km|zh)/.test(codes);
  const rule = new RegExp(`${spaced ? '(?<![\\p{L}\\p{M}\\d])' : ''}(?:${words.replace(/ /g, '\\s')})${words.endsWith('$') ? '' : '\\s$'}`, 'u');
  return codes.split(' ').map((code): [number, RegExp] => [LANG.get(code) ?? -1, rule]);
}));
/** The same behind the verb: "برداشت خواهد کرد", "کاٹے گا", "काटेगा". By language, as folded text that begins right after the word. */
const BEHIND = new Map<number, RegExp>(Object.entries({
  fa: '\\s(?:خواهد|خواهند|كند|كنند|كنيم|نمايد|نمايند|شود|شوند|گردد|ميكند|ميكنند|ميشود|ميشوند|ميگردد)(?!\\p{L})',
  ur: '\\s(?:گا|گي|گے|سكتا|سكتي|سكتے|چاهتا|چاهتي|چاهتے|جائے\\sگا|جائے\\sگي|جائيں\\sگے)(?!\\p{L})', hi: '(?:गा|गी|गे|\\s(?:सकता|सकती|सकते|चाहता|चाहती|चाहते|जाएगा|जाएगी|जाएंगे|जाएँगे|जायेगा|जायेगी|होगा|होगी))(?![\\p{L}\\p{M}])',
  mr: '\\s(?:जाईल|जातील|होईल)(?![\\p{L}\\p{M}])', ne: '(?:नेछ|\\s(?:हुनेछ|गरिनेछ|जानेछ))(?![\\p{L}\\p{M}])', bn: '\\s(?:হবে|যাবে|নেওয়া\\sহবে)(?![\\p{L}\\p{M}])',
}).map(([code, words]): [number, RegExp] => [LANG.get(code) ?? -1, new RegExp(`^(?:${words})`, 'u')]));
/** What is a noun in these languages and as often the verb: "將扣款", "ต้องการหักเงิน", "تريد … خصم 24.90", "برداشت کند". */
const TAKES = new Map<number, RegExp>(Object.entries({ 'zh-Hans zh-Hant': '扣|收取|划|劃', th: 'หัก|เรียกเก็บ|ตัด', lo: 'ຫັກ|ຕັດ', ar: 'خصم|سحب', fa: 'برداشت|كسر' })
  .flatMap(([codes, words]) => codes.split(' ').map((code): [number, RegExp] => [LANG.get(code) ?? -1, new RegExp(words, 'u')])));
/** What finishes a movement, and so what "not" undoes. */
const FINISHES = 'dcZKGY';
/** The refusing or delaying words around a finished one: where they start and end, and which of the two they are. */
const undoneBy = (text: string, lang: number, from: number, to: number, finishes: boolean): { from: number; to: number; meaning: Meaning } | null => {
  const rule = UNDONE.get(lang);
  if (!rule) return null;
  const [left, right] = [text.slice(Math.max(0, from - 48), from), text.slice(to, to + 32)];
  // "Not authorised by you? Call …" asks the reader; the payment stands.
  const asks = (): boolean => /^[^.!?؟？。\n]{0,40}[?؟？]/.test(right);
  const not = rule.not?.exec(left) ?? null; const notAfter = rule.notAfter?.exec(right) ?? null;
  if ((not || notAfter) && !asks()) return { from: from - (not?.[0].length ?? 0), to: to + (notAfter?.[0].length ?? 0), meaning: FAILED };
  if (!finishes) return null;
  const later = rule.later?.exec(left) ?? null; const laterAfter = rule.laterAfter?.exec(right) ?? null;
  return later || laterAfter ? { from: from - (later?.[0].length ?? 0), to: to + (laterAfter?.[0].length ?? 0), meaning: PENDING } : null;
};
/** A sum, as folded text prints it: "$12.40", "12,40 €", "r$ 12,40", "2 490 ft-ot", "124,00 tl". */
const A_SUM = String.raw`[^\s\d]{0,4}\s?\d(?:[\d.,\s]{0,14}\d)?(?:\s?\p{Sc}|\s?[\p{L}'’]{1,5}\.?(?:-\p{L}{1,3})?)?`;
/** Where "of your Food benefits" ends: before the shop, or with the sentence. */
const POT_ENDS = String.raw`(?=\s(?:at|in|with|on|for|to|chez|aupres|dans|a|al|alla|en|em|no|na|nos|nas|da|dal|presso|nel|nella|bei|mit|bij|op|la|w|we|u|v|ve|pri|hos|i|pa|kod|te|ne|di|tai|στο|στη|στην|στον|στα|σε|в|во|у|при|на|кај|код|في|لدي|عند|ใน|ที่)(?!\p{L})|\sב|\s?[.,;:!\n(]|\s*$)`;
const potOf = (lead: string): string => String.raw`(${lead}(?:\s[\p{L}\p{M}&+/'’-]+){1,6}?)${POT_ENDS}`;
/** What holds money: a balance, a wallet, a card, an account, meal vouchers, a benefit. */
const HOLDS_MONEY = new RegExp(String.raw`(?<!\p{L})(?:${[
  String.raw`balances?|funds?|money|(?:e-?)?wallets?|cards?|accounts?|vouchers?|benefits?|hsa|fsa|hra|otc|(?:meals?|food|lunch|grocer\p{L}*|wellness|wellbeing|dining|transport|commuter|healthy?|clothing)\s(?:[\p{L}&]+\s)?allowances?`,
  String.raw`sald\p{L}*|sold(?:e|ul|ului)|guthaben\p{L}*|\p{L}*tegoed\p{L}*|\p{L}*egyenleg\p{L}*|zust\p{L}*|zostat\p{L}*|stanj\p{L}*|srodk\p{L}*|dofinansowani\p{L}*|inneign\p{L}*|atlikum\p{L}*|likut\p{L}*|gjendj\p{L}*|balan[cs]\p{L}*|bakiye\p{L}*|baki|so\sdu|salio`,
  String.raw`moneder\p{L}*|billeter\p{L}*|carter\p{L}*|carteir\p{L}*|portafogli\p{L}*|portefeuilles?|portemonn\p{L}*|geldborse|\p{L}*lompak\p{L}*|planbok\p{L}*|lommebok\p{L}*|tegnebog\p{L}*|portfel\p{L}*|penezen\p{L}*|tarc\p{L}*|novcanik\p{L}*|denarnic\p{L}*|portofel\p{L}*|cuzdan\p{L}*|dompet|pitaka|pochi|vi`,
  String.raw`tarjetas?|target(?:a|es)|cart(?:ao|oes|a|e|es)|\p{L}*karte\p{L}*|\p{L}*kaart\p{L}*|\p{L}*kort\p{L}*|kart\p{L}*|kad|kadi`,
  String.raw`cuentas?|comptes?|contas?|cont(?:o|i|ul|ului)|\p{L}*kont[ousa]\p{L}*|\p{L}*rekening\p{L}*|\p{L}*tili\p{L}*|uct\p{L}*|\p{L}*szamla\p{L}*|racun\p{L}*|llogari\p{L}*|saskait\p{L}*|hesa[bp]\p{L}*|akaun\p{L}*|tai\skhoan`,
  String.raw`vales?|buon[oi]|titres?(?:-\p{L}+)?|tickets?|\p{L}*cheques?|\p{L}*gutschein\p{L}*|essensmarken|bons?|bony|bonov\p{L}*|stravenk\p{L}*|gastrol\p{L}*|\p{L}*(?:lounas|ravinto|liikunta)\p{L}*|utalvany\p{L}*|tichet\p{L}*`,
  String.raw`welfare|benefici[oa]s?|avantages?|benefit\p{L}*|juttat\p{L}*|fond[oi]s?|fonds|fundos|dinero|dinheiro|denaro|argent|geld\p{L}*|penz\p{L}*|peniz\p{L}*`,
  String.raw`баланс\p{L}*|остатк\p{L}*|салд\p{L}*|кошел\p{L}*|карт\p{L}*|сч[её]т\p{L}*|рахунк\p{L}*|гаман\p{L}*|залишк\p{L}*|сметк\p{L}*|наличност\p{L}*|ваучер\p{L}*|портфейл\p{L}*|ста[њн][еа]\p{L}*|рачун\p{L}*|новчаник\p{L}*|средств\p{L}*`,
  String.raw`υπολοιπ\p{L}*|πορτοφολ\p{L}*|καρτ\p{L}*|λογαριασμ\p{L}*|κουπον\p{L}*|διατακτικ\p{L}*|\p{L}*(?:יתרה|יתרת|ארנק|כרטיס|חשבונ)\p{L}*|\p{L}*(?:رصيد|محفظ|بطاق|حساب|قسائم|قسيم)\p{L}*`,
].join('|')})(?!\p{L})|बैलेंस|वॉलेट|खाते|कार्ड|残高|ウォレット|ポケット|ยอด|กระเป๋า|บัญชี|สิทธิ`, 'u');
/** And what only counts: a limit, a budget, an overdraft, a goal. "You've used $124 of your card limit" tells of no payment; points and gifts were nobody's money. */
const ONLY_COUNTS = new RegExp(String.raw`(?<!\p{L})(?:${A_LIMIT}|${[
  String.raw`overdr\p{L}*|decouvert|descubierto|scoperto|fido|dispo|dispositions?\p{L}*|dispokredit\p{L}*|tope|objetivo|metas?|goals?|targets?|advances?|loans?|lines?|promo\p{L}*|credits?(?!\s(?:cards?|unions?)(?!\p{L}))|data|minutes`,
  String.raw`(?<!(?:meals?|food|lunch|grocer\p{L}*|otc|wellness|wellbeing|dining|transport|commuter|healthy?|clothing)\s(?:[\p{L}&]+\s)?)allowances?`,
  String.raw`овердрафт\p{L}*`,
  String.raw`points?|rewards?|cash\s?back|miles|coins?|bonus\p{L}*|gifts?|punkt\p{L}*|puntos|pontos|punti|punten|poang\p{L}*|poeng\p{L}*|puncte\p{L}*|pont(?:ok|jai)\p{L}*|bod(?:y|ov|ova)|балл\p{L}*|бал[іи]\p{L}*|точки|puan\p{L}*|xal\p{L}*|נקודות|\p{L}*نقاط\p{L}*|poin|diem`,
].join('|')})(?!\p{L})|सीमा|लिमिट|बजट|วงเงิน|งบ|แต้ม|คะแนน|枠|限度|予算|ポイント`, 'u');
/**
 * "You used $12.40 of your Food benefits at NORTHSHOP", "Hai usato 12,40 € dei tuoi buoni pasto", "Bakiyenizden 124 TL kullandınız": money spent out
 * of what a meal, benefit or prepaid card holds. The verb and the pot, as they stand; `true` where the verb comes first.
 */
const USED_OF_YOURS: readonly (readonly [RegExp, boolean])[] = [
  ...([
    [String.raw`you(?:['’]ve|\shave)?(?:\sjust)?\sused`, String.raw`(?:of|from|in|on|out\sof)\s(?:your|the)`],
    [String.raw`(?:vous\savez|tu\sas)\sutilise`, String.raw`(?:de|sur|avec)\s(?:votre|vos|ton|ta|tes)`],
    [String.raw`(?:ha|has)\s(?:usado|utilizado|consumido)|usaste|utilizaste|consumiste`, String.raw`(?:de|con|desde)\s(?:tu|tus|su|sus)`],
    [String.raw`has\s(?:utilitzat|consumit|fet\sservir)`, String.raw`(?:del?|dels|de\sles)\s(?:teus?|teves?|seus?|seves?)`],
    [String.raw`(?:usou|utilizou|consumiu|usaste|utilizaste)`, String.raw`d[oae]s?\s(?:seus?|suas?|teus?|tuas?|saldo\sde)`],
    [String.raw`(?:hai|ha)\s(?:usato|utilizzato|consumato)`, String.raw`(?:dei|del|dal|dai|delle|della|dalla|di|con\sil|con\si)\s(?:tuo|tua|tuoi|tue|suo|sua|suoi|sue)`],
    [String.raw`(?:ati|ai)\s(?:folosit|utilizat|consumat)`, String.raw`(?:din|de\spe|de\sla)`],
    [String.raw`(?:wykorzystal|uzyl|wydal)\p{L}*`, String.raw`ze?\s(?:swo\p{L}+|two\p{L}+|srodkow|dofinansowania)`],
    [String.raw`(?:utratil|pouzil|vyuzil|vycerpal|cerpal|minul)\p{L}*\s(?:jste|jsi|ste|si)`, String.raw`z[eo]?\s(?:sv\p{L}+|vas\p{L}+|tv\p{L}+)`],
    [String.raw`(?:iskoristil|potrosil|upotrijebil|upotrebil|porabil|uporabil)\p{L}*\s(?:ste|si)`, String.raw`(?:sa?|iz|od|z)\s(?:sv\p{L}+|vas\p{L}+|tv\p{L}+)`],
    [String.raw`(?:искористил|потрошил|употребил)\p{L}*\s(?:сте|си)|(?:искористивте|потрошивте)`, String.raw`(?:са?|из|од)\s(?:св\p{L}+|ваш\p{L}*|тв\p{L}+)`],
    [String.raw`(?:использовал|потратил)\p{L}*`, String.raw`(?:со?|из)\s(?:сво\p{L}+|ваш\p{L}+|тво\p{L}+)`],
    [String.raw`(?:використал|витратил)\p{L}*`, String.raw`(?:зі?|із)\s(?:сво\p{L}+|ваш\p{L}+|тво\p{L}+)`],
    [String.raw`(?:използвахте|използва|похарчихте|изразходвахте)`, String.raw`от`],
    [String.raw`(?:χρησιμοποιησατε|χρησιμοποιησες)`, String.raw`απο\s(?:το|τα|την|τις|τον)`],
    [String.raw`du\shar\s(?:brugt|brukt|benyttet|anvant|nyttjat|utnyttjat)`, String.raw`(?:af|av|fra|fran)\s(?:din|dit|ditt|dina|dine)`],
    [String.raw`(?:thu\s)?notadir`, String.raw`af\s(?:thinum|thinni|thinu)`],
    [String.raw`(?:kasutasite|kasutasid)`, String.raw`oma`], [String.raw`izmantojat`, String.raw`no\ssav\p{L}*`], [String.raw`(?:panaudojote|isnaudojote|panaudojai)`, String.raw`is\ssavo`],
    [String.raw`(?:keni|ke)\sperdorur`, String.raw`nga`],
    [String.raw`(?:anda|kamu)\s(?:telah\s|sudah\s)?(?:menggunakan|memakai|guna)`, String.raw`(?:dari|daripada|dengan)`],
    [String.raw`(?:quy\skhach|ban)\s(?:da\s|vua\s)?(?:su\sdung|dung)`, String.raw`(?:tu|trong)`],
    [String.raw`gumamit\ska\sng`, String.raw`(?:mula\s)?sa\siyong`],
    [String.raw`umetumia`, String.raw`kutoka(?:\skwenye)?`],
    [String.raw`(?:استخدمت|استعملت|صرفت|انفقت)`, String.raw`من`],
  ] as const).map(([verb, lead]) => [new RegExp(String.raw`(?<!\p{L})(${verb})\s${A_SUM}\s${potOf(lead)}`, 'gu'), true] as const),
  // "Rs 124 used from your Food wallet", "2 490 Ft-ot használt fel egyenlegéből", "השתמשת ב-₪49.90 מהיתרה שלך", "ใช้ 249 บาท จากยอด…".
  [new RegExp(String.raw`(?<=${A_SUM}\s(?:was\s|were\s|has\sbeen\s|have\sbeen\s)?)(used)\s${potOf(String.raw`(?:of|from|in)\s(?:your|the)`)}`, 'gu'), true],
  [new RegExp(String.raw`(?<=${A_SUM}\s)(hasznalt(?:al)?\sfel|koltott(?:el)?\sel)\s(\p{L}*(?:egyenleg|juttatas|szamla)\p{L}*)`, 'gu'), true],
  [new RegExp(String.raw`(השתמשתם?)\sב-?${A_SUM}\s(מ(?:ה)?\p{L}+(?:\sשלך|\sשלכם)?)`, 'gu'), true],
  [new RegExp(String.raw`((?:คุณ)?ใช้(?:เงิน|ยอด|จ่าย)?(?:ไป)?)\s?${A_SUM}\s?(จาก(?:ยอด|กระเป๋า|บัญชี|สิทธิ์?)\S{0,24})`, 'gu'), true],
  [new RegExp(String.raw`(?<!\p{L})(kaytit(?:te)?|olet\skayttanyt|olette\skayttaneet)\s${A_SUM}\s(\p{L}*(?:lounas|saldo|etu|tili|ravinto)\p{L}*)`, 'gu'), true],
  // "Sie haben 12,40 € Ihres Guthabens bei NORTHSHOP eingelöst", "Je hebt € 12,40 van je tegoed gebruikt".
  [new RegExp(String.raw`(?<=(?:sie\shaben|du\shast|haben\ssie|hast\sdu|ihr\shabt)\s${A_SUM}\s)((?:von\s|aus\s)?(?:ihr|dein|eur)\p{L}*\s\p{L}[\p{L}-]+)(?:\s[^\n.!?]{0,60}?)?\s(eingelost|genutzt|verwendet|verbraucht|benutzt|ausgegeben)(?!\p{L})`, 'gu'), false],
  [new RegExp(String.raw`(?<=(?:je|jij|u|jy)\s(?:hebt|heeft|het)\s${A_SUM}\s)((?:van|uit)\s(?:je|jouw|uw|jou)\s\p{L}[\p{L}-]+)(?:\s[^\n.!?]{0,60}?)?\s(gebruikt?|verbruikt|besteed?|uitgegeven)(?!\p{L})`, 'gu'), false],
  [new RegExp(String.raw`(?<!\p{L})(\p{L}*(?:bakiye|kart|hesab|cuzdan|balans|hesap)\p{L}*(?:dan|den))\s${A_SUM}\s(kullan(?:diniz|din|ildi|mis\p{L}*)|harca(?:diniz|din|ndi)|istifade\s(?:etdiniz|olundu)|xercl(?:ediniz|endi))(?!\p{L})`, 'gu'), false],
  [new RegExp(String.raw`((?:बैलेंस|वॉलेट|खाते|कार्ड)\sसे)\s${A_SUM}\s((?:का\s|की\s|के\s)?(?:उपयोग|इस्तेमाल|खर्च)\sकि\p{L}?\p{M}*)`, 'gu'), false],
  [new RegExp(String.raw`((?:残高|ウォレット|ポケット)(?:から|より))、?${A_SUM}(?:を|が|の)?\s?(ご?利用(?:しました|されました|済み)|使用(?:しました|されました)|使いました)`, 'gu'), false],
];
const marksIn = (source: string, folded: string, at: readonly number[], country: string | null, voices: Set<number>): WorldMark[] => {
  const text = oneAlphabet(folded.replace(LINK, (match) => ' '.repeat(match.length)));
  const upper = (index: number): boolean => /\p{Lu}/u.test(source[at[index]] ?? '');
  // "4:30 PMWithdraw Ksh4,000": a capital that starts a new word inside a run of letters.
  const hits = findHits(text, (index) => upper(index) && /\p{Ll}/u.test(source[at[index + 1]] ?? '') && upper(index - 1) && upper(index - 2));
  if (!hits.length) return [];
  const spoken = spokenLanguages(hits, country);
  for (const lang of spoken) voices.add(lang);
  const marks: WorldMark[] = [];
  const seen = new Set<string>();
  const english = LANG.get('en')!;
  for (const hit of hits) hit.langs.forEach((lang, i) => {
    // "Bal:", "Card", "Avl" stand in alerts of every language.
    const borrowed = !spoken.has(lang) && lang === english && !hit.loose && hit.to - hit.from >= 3;
    // A one-time code told in another script beside a Latin card line: "VISA ••4588 … 認証番号：123456".
    const foreignCode = !spoken.has(lang) && !hit.loose && hit.meanings[i].includes(CODE) && hit.to - hit.from >= 3 && text[hit.from] > '\u036f';
    if (!spoken.has(lang) && !borrowed && !foreignCode) return;
    const finishes = [...hit.meanings[i]].some((said) => FINISHES.includes(said)); const word = text.slice(hit.from, hit.to);
    // "Jou intekening … word op 20 Oktober hernu": a subscription that will be renewed.
    if (!foreignCode && (finishes || TAKES.get(lang)?.test(word) || (hit.meanings[i].includes(SUBSCRIPTION) && RENEWED.test(word)))) {
      const undone = finishes ? undoneBy(text, lang, hit.from, hit.to, /[KG]/.test(hit.meanings[i])) : null;
      const key = undone && `${undone.from}:${undone.to}:${undone.meaning}`;
      if (undone && key && !seen.has(key)) { seen.add(key); marks.push({ start: at[undone.from], end: at[undone.to - 1] + 1, from: undone.from, to: undone.to, meaning: undone.meaning, loose: 0, undoes: true }); }
      // "בקשה לעסקה בחו\"ל": the same letter before a noun is "for".
      const ahead = undone || borrowed || /^(?:עסק|רכיש|קני|העבר|משיכ)/u.test(word) ? null : AHEAD.get(lang)?.exec(text.slice(Math.max(0, hit.from - 96), hit.from));
      if (ahead) marks.push({ start: at[hit.from - ahead[0].length], end: at[hit.to - 1] + 1, from: hit.from - ahead[0].length, to: hit.to, meaning: FUTURE, loose: 0, undoes: true });
      const behind = undone || borrowed || ahead ? null : BEHIND.get(lang)?.exec(text.slice(hit.to, hit.to + 32));
      if (behind) marks.push({ start: at[hit.from], end: at[hit.to + behind[0].length - 1] + 1, from: hit.from, to: hit.to + behind[0].length, meaning: FUTURE, loose: 0, undoes: true });
    }
    for (const said of hit.meanings[i]) {
      if (foreignCode && said !== CODE) continue;
      // …and so do "REFUNDED", "PENDING" and "DECLINED": enough to doubt, not to say what happened.
      const meaning = borrowed && 'XHr'.includes(said) && hit.to - hit.from >= 6 ? DOUBTED : said;
      if (borrowed && meaning !== DOUBTED && !'BACN'.includes(meaning) && !(meaning === CASH && hit.to - hit.from === 3)) continue;
      // A title and its text are joined by a space: "Payment sent" + "You paid" is not "sent you".
      if (SAYS_SIDE.has(meaning) && !upper(hit.from + 1) && text.slice(hit.from, hit.to).endsWith(' you') && upper(hit.to - 3)) continue;
      const key = `${hit.from}:${hit.to}:${meaning}`;
      if (seen.has(key)) continue;
      seen.add(key);
      marks.push({ start: at[hit.from], end: at[hit.to - 1] + 1, from: hit.from, to: hit.to, meaning, loose: hit.loose });
    }
  });
  for (const [meaning, pattern] of AROUND_FIGURE) for (const match of asciiDigits(text).matchAll(pattern)) {
    if (!marks.some((mark) => mark.meaning === meaning && mark.from <= match.index && mark.to >= match.index + match[0].length)) marks.push({ start: at[match.index], end: at[match.index + match[0].length - 1] + 1, from: match.index, to: match.index + match[0].length, meaning, loose: 0 });
  }
  for (const [pattern, verbFirst] of USED_OF_YOURS) for (const match of asciiDigits(text).matchAll(pattern)) {
    const to = match.index + match[0].length; const front = [match.index, match.index + match[1].length] as const; const back = [to - match[2].length, to] as const;
    const [verb, pot] = verbFirst ? [front, back] : [back, front]; const what = text.slice(...pot);
    if (!HOLDS_MONEY.test(what) || ONLY_COUNTS.test(what)) continue;
    // What it was taken from is no balance told, nor a credit, nor anybody's wages.
    for (let index = marks.length - 1; index >= 0; index -= 1) {
      const { from, to: end, meaning } = marks[index];
      if ((from < pot[1] && end > pot[0] && !'CNjg'.includes(meaning)) || (from < verb[1] && end > verb[0] && meaning === USED)) marks.splice(index, 1);
    }
    for (const [meaning, [from, end]] of [[DEBIT_DONE, verb], [NOTHING, pot]] as const) marks.push({ start: at[from], end: at[end - 1] + 1, from, to: end, meaning, loose: 0 });
  }
  // "Pagamento bolletta luce", "Betaling van je energierekening", "Elektrik faturası ödemesi": the payment beside what it was for is money spent, and
  // no bill that waits. "Invoice for payment", "Счёт на оплату" is one: with a small word between them the payment has to come first.
  for (const bill of marks.filter((mark) => mark.meaning === BILL)) for (const pay of marks.filter((mark) => (mark.meaning === NEUTRAL || mark.meaning === PURCHASE) && PAYMENT_NAMED.test(text.slice(mark.from, mark.to)))) {
    const between = pay.to <= bill.from ? text.slice(pay.to, bill.from) : bill.to <= pay.from ? text.slice(bill.to, pay.from) : null;
    if (between === null || !(pay.to <= bill.from ? /^\s?(?:\p{L}{1,4}(?:['’]|\s)){0,2}$/u : /^\s?$/).test(between)) continue;
    // "Fatura ödemesi İSKİ faturanız", "Bayaran bil TNB": who it is paid to, in capitals beside small letters.
    const small = /\p{Ll}/u.test(source.slice(pay.start, pay.end));
    if (small && (/\p{Lu}{2}/u.test(source.slice(Math.min(pay.end, bill.end), Math.max(pay.start, bill.start))) || /^\p{Lu}{2,}$/u.test(source.slice(bill.start, bill.end)))) continue;
    const [from, to] = [Math.min(pay.from, bill.from), Math.max(pay.to, bill.to)];
    if (!marks.some((mark) => mark.meaning === DEBIT_NOUN && mark.from <= from && mark.to >= to)) marks.push({ start: at[from], end: at[to - 1] + 1, from, to, meaning: DEBIT_NOUN, loose: 0 });
  }
  // "Rent payment from Sam Smith": the tenant's, and money that came in. "Rent payment from your account" is the reader's own.
  for (let i = 0; i < marks.length; i += 1) {
    const mark = marks[i];
    if (mark.meaning !== DEBIT_NOUN || !PAYMENT_NAMED.test(text.slice(mark.from, mark.to)) || !(marks.some((bill) => bill.meaning === BILL && bill.from >= mark.from && bill.to <= mark.to) || text.slice(mark.from, mark.to).split(/\s+/).some((word) => WHAT_FOR.test(word)))) continue;
    const from = marks.find((other) => other.meaning === 'g' && /^\s$/.test(text.slice(mark.to, other.from)));
    if (from && /^\s\p{Lu}[\p{L}\p{M}'’.-]*/u.test(source.slice(from.end)) && !marks.some((own) => (own.meaning === ACCOUNT || own.meaning === CARD || own.meaning === 'w') && own.start >= from.start && own.start - from.end <= 40 && !/[.!?\n]/.test(source.slice(from.end, own.start)))) marks[i] = { ...mark, meaning: NOTHING };
  }
  // "83,40 € već je kod primatelja: Marko Jurić", "kod Konzuma": in Croatian, Bosnian, Serbian and Montenegrin "kod" is "at" as well as "code".
  const atSomebody = (mark: WorldMark): boolean => mark.meaning === CODE && /^(?:HR|BA|RS|ME)$/.test(country ?? '') && /^(?:kod|код)$/iu.test(source.slice(mark.start, mark.end)) &&
    /^\s+(?:(?!(?:PIN|SMS|OTP|CVC|CVV|QR)(?!\p{L}))\p{Lu}[\p{Ll}]|\p{Lu}{3,}(?![\p{L}\d]*\d)|primatelj|primaoc|примаоц|trgov|prodav|продав|тргов)/u.test(source.slice(mark.end));
  // "Kurum ödemeniz alınmıştır: TurkNet": a bill's payment, and not the card's.
  // "Pagamento de fatura: EDP": the credit card's bill in Brazil, any bill in Portugal, Angola and Mozambique.
  const ofABill = (mark: WorldMark): boolean => mark.meaning === CARD_PAYMENT && (marks.some((other) => other.meaning === BILL && other.from < mark.from && other.to > mark.from) ||
    (country !== undefined && country !== 'BR' && /fatura$/u.test(text.slice(mark.from, mark.to)) && !/^\s(?:d[oe]\s)?(?:seu\s)?cart/u.test(text.slice(mark.to))));
  // "点击查看账单详情": a list to look at, and nothing due.
  // "你有一笔35.80元的支出，点击领取7个积分": points to collect for a payment that was told before. Money to collect is another matter.
  const pointsToCollect = (mark: WorldMark): boolean => mark.meaning === PROMO && /[领領]取$/u.test(source.slice(mark.start, mark.end)) && /^\s?\d{0,6}\s?[个個张張枚]?\p{Script=Han}{0,6}?(?:[积積]分|[优優]惠券|卡券|林[图圖])/u.test(source.slice(mark.end)) &&
    marks.some((other) => (other.meaning === DEBIT_DONE || other.meaning === OUTGOING || other.meaning === DEBIT_NOUN) && other.to <= mark.from);
  const onlyToLookAt = (mark: WorldMark): boolean => mark.meaning === DUE && (/(?:查看|查閱|查阅)$/u.test(source.slice(0, mark.start)) || /^(?:详情|明细|詳情|明細)/u.test(source.slice(mark.end)));
  // "ご利用取消", "消费撤销": what was called off, in scripts that leave no space, is not told as a purchase of its own.
  const isCalledOff = (mark: WorldMark): boolean => (mark.meaning === PURCHASE || mark.meaning === DEBIT_NOUN || mark.meaning === USED) && UNSPACED.test(source[mark.start] ?? '') && marks.some((other) => other.meaning === REFUND && other.from === mark.to) && marks.some((other) => other.meaning === CREDIT_DONE || other.meaning === CREDIT_NOUN);
  // "請求書払い" is a bill that was paid; "今月のお給料", "本月工资" one salary, and no sum of the month.
  const paidByBill = (mark: WorldMark): boolean => (mark.meaning === REQUEST || mark.meaning === DUE) && marks.some((other) => other.meaning === BILL && other.from <= mark.from && other.to > mark.to) && UNSPACED.test(source[mark.start] ?? '');
  // "12月应还本息4,862.37元已从尾号5518账户足额扣收": what was due, and taken since.
  const paidSince = (mark: WorldMark): boolean => mark.meaning === DUE && /^[应應](?:还|還|缴|繳|付)/u.test(source.slice(mark.start)) && marks.some((other) => other.meaning === DEBIT_DONE && other.from >= mark.to && /已[^。！!\n]{0,40}$/u.test(source.slice(mark.end, other.end)) && !/[。！!\n]/u.test(source.slice(mark.end, other.start)) && !/^[^。！!\n]{0,20}\d[\d,.]*\s?元/u.test(source.slice(other.end)));
  const ofOnePay = (mark: WorldMark): boolean => mark.meaning === SUMMARY && UNSPACED.test(source[mark.start] ?? '') && marks.some((other) => (other.meaning === SALARY || other.meaning === CASHBACK) && other.from >= mark.to && /^(?:分|份)?(?:の|的)?お?$/u.test(source.slice(mark.end, other.start)));
  // "โอนเงินให้คุณสมชาย", "ໂອນໃຫ້ທ່ານ ສົມສັກ": "you" and "Mr" are one word in Thai and in Lao, and a name behind it says which.
  const somebodysTitle = (mark: WorldMark): boolean => (SAYS_SIDE.has(mark.meaning) || mark.meaning === INTO_YOURS) && /(?:คุณ|ท่าน)$/u.test(source.slice(mark.start, mark.end)) &&
    /^(?!แล้ว|เรียบร้อย|จำนวน|จํานวน|สำเร็จ|สําเร็จ|เป็น|ผ่าน|จาก|ใน|เมื่อ|ที่|ตาม|โดย|ถูก|วันที่|เวลา|ยอด|เงิน|ทาง|บาท|และ|เพื่อ|ได้|มี|ครบ|ทันที|ไป|มา)\p{Script=Thai}/u.test(source.slice(mark.end)) ||
    ((SAYS_SIDE.has(mark.meaning) || mark.meaning === INTO_YOURS) && /ທ່ານ$/u.test(source.slice(mark.start, mark.end)) && /^\s?(?!ແລ້ວ|ຮຽບຮ້ອຍ|ຈຳນວນ|ຈໍານວນ|ສຳເລັດ|ສໍາເລັດ|ຈາກ|ຜ່ານ|ໃນ|ວັນທີ|ເວລາ|ພາຍໃນ|ກີບ|ເງິນ|ແລະ|ທີ່|ໂດຍ|ໄດ້|ຢູ່|ມູນຄ່າ|ປະຈຳ|ມີ|ໄປ|ມາ|ທັນທີ)\p{Script=Lao}/u.test(source.slice(mark.end)));
  return marks.filter((mark) => !somebodysTitle(mark) && !atSomebody(mark) && !ofABill(mark) && !onlyToLookAt(mark) && !pointsToCollect(mark) && !isCalledOff(mark) && !paidByBill(mark) && !ofOnePay(mark) && !paidSince(mark)).filter((mark) => !(mark.loose && marks.some((other) => !other.loose && other.to > mark.to && (other.from === mark.from ||
    // "u kreditua me 78,500.00 ALL": credited, and no loan.
    // "Slikaj in plačaj": snap and pay, and nobody's wages.
    ((mark.meaning === LOAN || mark.meaning === BILL || mark.meaning === SALARY) && other.from < mark.from && other.to >= mark.to + mark.loose))))).filter((mark) => !marks.some((other) => other.from <= mark.from && other.to >= mark.to && other.to - other.from > mark.to - mark.from &&
    // "Merci d'avoir utilisé votre carte": here "avoir" is no credit note.
    other.meaning !== mark.meaning && ((GOVERNS.has(other.meaning) && !SMALL.includes(mark.meaning)) || (other.meaning === USED && mark.meaning === REFUND) || (SAYS_SIDE.has(other.meaning) && (SAYS_SIDE.has(mark.meaning) || mark.meaning === PENDING ||
      // "Odbijeno sa računa" is taken from the account, "odbijeno" by itself declined.
      ((other.meaning === DEBIT_DONE || other.meaning === CREDIT_DONE) && (mark.meaning === FAILED || mark.meaning === REQUEST)) || mark.meaning === CODE || mark.meaning === DUE || mark.meaning === PROMO || mark.meaning === PURCHASE || mark.meaning === LIMIT || mark.meaning === THRESHOLD || mark.meaning === BALANCE || mark.meaning === AVAILABLE || (other.meaning === DEBIT_NOUN && (mark.meaning === CASHBACK || mark.meaning === DEPOSIT ||
      // "School fees payment", "Biztosítási díj befizetés": what is paid there is no fee of the bank's.
      // "İşlem ücreti", "עמלת פעולה": what the payment itself cost stays one.
      (mark.meaning === FEE && !COST_OF_IT.test(text.slice(other.from, other.to)) && (PAYMENT_NAMED.test(text.slice(other.from, other.to)) || /befizet|oplat|плат/u.test(text.slice(other.from, other.to)))) ||
      // "Betalning försäkring", "Apdrošināšanas maksājums": what is paid for is named, and nobody it was sent to.
      // …but "Izejošais maksājums", outgoing, is still a transfer.
      (mark.meaning === TRANSFER && PAYMENT_NAMED.test(text.slice(mark.from, mark.to)) && !marks.some((way) => (way.meaning === INCOMING || way.meaning === OUTGOING) && way.from >= other.from && way.to <= other.to) && /\p{L}{5}/u.test(`${text.slice(other.from, mark.from)} ${text.slice(mark.to, other.to)}`)) ||
      // "Payment or withdrawal | MARKT SAGT DANKE": the bank's one line for both.
      (mark.meaning === CASH && /\b(?:or|oder)\b/.test(text.slice(other.from, other.to))))))) || (other.meaning === REFUND && mark.meaning === PURCHASE) ||
    // "ผู้รับเงิน", "ပေးပို့သူ", "收款人": who sent and who received, in scripts that leave no space. The label moves nothing itself.
    ((other.meaning === 'o' || other.meaning === 'g') && UNSPACED.test(source[mark.start] ?? '') && (SAYS_SIDE.has(mark.meaning) || 'VtijZzp'.includes(mark.meaning))) ||
    // "TMCELL balansyňyz doldy / 10 manat": what was filled, not what is left.
    (other.meaning === TOPUP && (mark.meaning === BALANCE ||
      // "تمويل المحفظة": a wallet is filled, nobody lends anything.
      mark.meaning === LOAN)) ||
    // "Bonus kartınızdan": the card's own name offers nothing.
    (other.meaning === CARD && mark.meaning === PROMO) || (other.meaning === CASHBACK && 'BANS'.includes(mark.meaning)) || ((other.meaning === PURCHASE || other.meaning === FINISHED) && mark.meaning === PENDING) ||
    // "đã hoàn tất" is completed, "đã hoàn" by itself given back.
    (other.meaning === FINISHED && other.from === mark.from && (mark.meaning === REFUND || mark.meaning === CREDIT_DONE)))))
    .sort((a, b) => a.from - b.from || b.to - a.to);
};

/** What stands after "To:" or "at" in a name's place: "To: BARQ SAFE AND DEPOSIT CLIENT MONEY" reports no deposit. */
const IN_NAMES = 'dcnhijqkrsYXHFQPDWMx';
/** …but a word that undoes a payment is never taken for part of a name; one that only delays it, unless it ends the name. */
const UNDOING = 'Xr'; const DELAYING = 'HFQ';
/** Free text somebody typed: only what kind of payment it was may be read from it. */
const REMARKS = new RegExp(String.raw`(?<!\p{L})(?:maqsad\p{L}{0,2}|мақсаты|maksady|təyinat|таъинот|desc(?:ription)?|narration|narrative|details|remarks?|memo|merchant|beneficiary|payee|note|reason|purpose|message|particulars|الوصف|البيان|ملاحظة|ملاحظات|الغرض|المستفيد|التاجر|описание|назначение|сообщение|concepto|descripci[oó]n|motivo?|libell[ée]|motif|verwendungszweck|descri[çc][ãa]o|causale|a[çc][ıi]klama|keterangan|berita|עבור|הערה|αιτιολογία|tytu[łl]em|zpráva(?: pro příjemce)?|zprava(?: prijemci)?|správa pre príjemcu|közlemény|omschrijving|mededeling|meddelande|melding|besked|viesti|призначення|коментар|` +
  String.raw`opis(?:\s+(?:transakcije|pla[ćc]anja|operacji))?|svrha(?:\s+(?:pla[ćc]anja|doznake|uplate))?|namen|zpr[áa]va(?:\s+pro\s+p[řr][íi]jemce)?|spr[áa]va|popis(?:\s+platby)?|[úu][čc]el(?:\s+platby)?|pozn[áa]mka|tytu[łl](?:\s+(?:przelewu|operacji|p[łl]atno[śs]ci))?|szczeg[óo][łl]y|notatka|megjegyz[ée]s|kozlemeny|le[íi]r[áa]s|detalii(?:\s+plat[ăa])?|descriere|explica[țt]ii|mesaj|` +
  String.raw`основание(?:\s+за\s+плащане)?|опис|описание\s+на\s+плащането|цел(?:\s+на\s+дознака)?|намена|сврха(?:\s+плаћања)?|повик\s+на\s+број|p[ëe]rshkrimi|q[ëe]llimi|selgitus|paskirtis|m[ēe]r[ķk]is|sk[ýy]ring|bericht|betreff|zweck|notiz|kommentar|комментарий|назначение\s+(?:платежа|перевода)|призначення\s+(?:платежу|переказу)|мақсаты|төлем\s+мақсаты|t[əe]yinat|a[çc][ıi]qlama|izoh|maqsad|` +
  String.raw`эскертүү|максаты|утга|utga|guilgeenii\s+utga|гүйлгээний\s+утга|observa[çc](?:[ãa]o|[õo]es)|observaci[óo]n|observaciones|mensagem|mensaje|glosa|referencia\s+de\s+pago|missatge|concepte|k[òo]mant[èe]|deskripshon|catatan|pesan|butiran|tujuan|rujukan|mensahe|maelezo|sababu|n[ộo]i\s+dung(?:\s+(?:ck|chuy[ểe]n\s+kho[ảa]n|giao\s+d[ịi]ch))?|nd|l[ờo]i\s+nh[ắa]n|ghi\s+ch[úu])\s?:|(?<!\p{L})tyt\.\s|` +
  String.raw`(?:նպատակ|նշանակություն|დანიშნულება|კომენტარი|مبلغ\s+بابت|بابت|شرح|توضیحات|تفصیل|विवरण|टिप्पणी|संदेश|বিবরণ|বার্তা|விவரம்|குறிப்பு|备注|備註|附言|用途|摘要|留言|メッセージ|摘要欄|메모|적요|บันทึกช่วยจำ|บันทึก|หมายเหตุ)\s?[:：]`, 'giu');
const TYPED = /(?<!\p{L})[Rr]ef(?:erence)?\.?:?\s+(\p{Lu}{3,}(?:\s\p{Lu}{2,}){0,4}(?![\p{L}\d])|["“'‘«][^"”'’»\n]{1,60}["”'’»])/gu;
/** The labels over what one person writes to another. */
const TO_THE_OTHER = /^(?:note|memo|message|remarks?|mensaje|mensagem|missatge|motif|verwendungszweck|causale|mededeling|omschrijving|meddelande|melding|besked|viesti|skýring|tytu[łl]\p{L}*|tyt\.|zpr[áa]va|spr[áa]va|pozn[áa]mka|k[öo]zlem[ée]ny|megjegyz[ée]s|mesaj|svrha|namen|намена|сврха|цел|p[ëe]rshkrimi|αιτιολογία|selgitus|m[ēe]r[ķk]is|paskirtis|сообщение|комментарий|коментар|a[çc][ıi]klama|catatan|pesan|berita|mensahe|留言|附言|メッセージ|메모|утга|гүйлгээний\s+утга|(?:guilgeenii\s+)?utga|максаты|мақсаты|maksady|maqsad|таъинот|təyinat|նպատակ|დანიშნულება|назначение\s+перевода|ملاحظ)/iu;
/** "Julie Marchand vous a versé 120 € / « Cadeau commun »": the last words of a line in quotes are what the sender wrote to go with it. */
const QUOTED_LAST = /(?:^|[\s:–—-])([«“„"「『‹‘][^«»“”„"「」『』‹›‘’\n]{1,70}[»”“"」』›’])\s*[.!]?\s*$/gmu;
/** Such a field from its label to the next label, the end of its line or of its sentence. */
const typedFields = (source: string, labels: readonly WorldMark[], titleEnd = 0): { at: number; from: number; to: number }[] => [...source.matchAll(REMARKS)].map((match) => {
  const from = match.index! + match[0].length; const line = source.indexOf('\n', from); const sentence = /[.!?]\s+(?=\p{Lu})/u.exec(source.slice(from));
  // "Payment to: Harbour Water Company" is the title, and "… has been deducted" the text below it.
  return { at: match.index!, from, to: Math.min(titleEnd > from ? titleEnd : source.length, line < 0 ? source.length : line, labels.find((other) => other.start >= from)?.start ?? source.length, sentence ? from + sentence.index : source.length) };
});
const labelsIn = (source: string, marks: readonly WorldMark[]): WorldMark[] => marks.filter((mark) => /^\s?[:៖]/.test(source.slice(mark.end, mark.end + 2)));
/** "Card Number: NA", "Account no: -": a field the bank left empty names no card and no account. */
const LEFT_EMPTY = /^\s*(?:(?:number|no\.?|num|#)\s*)?[:=]\s*(?:n\s?\/?\s?a|nil|none|null|[-–—]+)(?![\p{L}\d*])/iu;
/** "ZARA'dan 3 taksitle … alışveriş yaptınız": how a purchase is paid off, no loan. "3. taksit" is a loan's third instalment. */
const withoutPlans = (source: string, found: WorldMark[]): WorldMark[] => {
  // "A $35.00 overdraft fee": what is charged for going over, and no limit.
  const marks = found.filter((mark) => !((mark.meaning === CARD || mark.meaning === ACCOUNT) && LEFT_EMPTY.test(source.slice(mark.end, mark.end + 24)))).filter((mark) => !(mark.meaning === LIMIT && /^\s+(?:\p{L}+\s+){0,3}(?:fee|charge|interest)(?!\p{L})/iu.test(source.slice(mark.end, mark.end + 48))));
  const planned = (mark: WorldMark): boolean => mark.meaning === LOAN && /(?<![\d.,/-])\d{1,2}\s?(?:ay(?:l[ıi][kq])?\s)?$/u.test(source.slice(Math.max(0, mark.start - 9), mark.start));
  return marks.some(planned) && marks.some((mark) => mark.meaning === PURCHASE || mark.meaning === DEBIT_DONE) ? marks.filter((mark) => !planned(mark)) : marks;
};
/** "Plaćanje odobreno" is a payment approved, "Račun *1234 odobren za 45,60" an account credited, "kredit odobren" a loan granted: the thing named first says which. */
const withApproved = (source: string, marks: WorldMark[]): WorldMark[] => marks.flatMap((mark) => {
  if (mark.meaning !== CREDIT_DONE || !/^(?:odobr|одобр)/iu.test(source.slice(mark.start, mark.end))) return [mark];
  const sentence = Math.max(0, ...[...source.slice(0, mark.start).matchAll(/[.!?]\s|\n/g)].map((end) => end.index! + end[0].length));
  const first = marks.find((other) => other.start >= sentence && other.end <= mark.start && (NEUTRAL + DEBIT_NOUN + PURCHASE + CASH + LOAN + LIMIT + CREDIT_NOUN + ACCOUNT + INTO_YOURS).includes(other.meaning));
  return first && (NEUTRAL + DEBIT_NOUN + PURCHASE + CASH + LOAN + LIMIT).includes(first.meaning) ? [NEUTRAL, NEUTRAL_DONE, APPROVED].map((meaning) => ({ ...mark, meaning })) : [mark];
});
/** "A $12.85 transaction at MTA*NYCT posted to your card": where the bank writes a payment down, not where money arrived. "Your payment posted to your card" and a deposit did arrive. */
const WRITTEN_TO = new RegExp(String.raw`(?<!\p{L})(?:transactions?|purchases?|charges?|debits?|withdrawals?|fees?)(?!\p{L})(?![^.!?\n]*(?<!\p{L})(?:deposit|credit(?:ed)?|refund(?:ed)?|return(?:ed)?|revers(?:al|ed)|cash\s?back|reward|interest|payroll|salary)(?!\p{L}))` +
  String.raw`(?:[^.!?\n]|[.](?=\S))*(?<!\p{L})(?:posted|applied|charged|processed|booked|made|billed|added|debited)(?:\s+to)?\s*$`, 'iu');
/** "Votre salaire de mars est disponible: 285 000 FCFA", "Your refund of $30.00 is now available": between what came and the word that it is there. */
const IS_THERE = /^(?:[^.!?;\n]|[.](?=\d))*?(?<!\p{L})(?:est|is|are|sont|est[áa]n?|s[ãa]o|[èe]|sono|ist|sind|jest|s[ąa]|je|jsou|s[úu]|este|sunt|[äæ]r|er|finns|on|van|vannak|ada|sudah|telah|now|ya|j[áa]|d[ée]j[àa]|gi[àa]|bereits|уже|вже)(?:\s+(?:now|ya|j[áa]|d[ée]j[àa]|gi[àa]|bereits|already|maintenant|désormais|ahora|agora|ora|jetzt|nu|już|už|уже|вже))?\s*$/iu;
/** What is paid for by the meter or the month, and never with a card's bill. */
const METERED = /(?<!\p{L})(?:meter|kwh|electricity|water|gas|internet|broadband|tokens?|prepaid|contador|medidor|compteur|zähler|счетчик\p{L}*|счётчик\p{L}*|лічильник\p{L}*|sayaç|hisoblagich)(?!\p{L})/iu;
/** "for meter 010***7731": digits that are no card's. */
const METER_NUMBER = /(?<!\p{L})(?:meter|contador|medidor|compteur|z[äa]hler|сч[её]тчик\p{L}*|лічильник\p{L}*|saya[cç]\p{L}*|hisoblagich\p{L}*)(?:\s(?:no|number|nr|n[º°])\.?)?\s?[:#]?\s?[\d*•xX]/iu;
/** " is 1756.0FCFA", ": 5 756 FCFA": the figure a word leads to. */
const FIGURE_NEXT = /^[^\d\n.!?]{0,24}\d/u;
/** "Commission: - FCFA", "Fee: nil": a field for a fee, and none was taken. */
const NO_FEE = /^\s*(?:[:=]|is|was)?\s*(?:[-–—](?=\s*(?:F\s?CFA|[A-Z]{3}\s*(?:$|[,.;\n])|\p{Sc}|$|[\n,;.)|\]]))|(?:nil|none|free|zero|null|n\/a|aucun\p{L}*|gratuit\p{L}*|gratis|ningun\p{L}*|nenhum\p{L}*|kein\p{L}*|nessun\p{L}*|geen|yok|brak|нет|немає|لا\s+يوجد|مجان[اًي]*)(?!\p{L})|0(?:[.,]0{1,3})?(?![\d.,]))/iu;
/** What stands between a word and the next figure: " med " in "fyllts på med 300 kr". */
const FIGURE_AHEAD = /^([^\d\n.!?]{0,14}?)(?:\p{Sc}|[A-Z]{3})?\s?\d/u;
/** "Ny betalning: 456,00 kr hos WILLYS" is paid at a shop, though the word is also a transfer; "Ayşe Yılmaz hesabına" is another person's account, "hesabına" alone the reader's. */
/** "Card charge: $12.40", "online charge": what the card was used for. "Card charges" are what the card costs. */
/** "no transaction fee", "sans frais", "бе комиссия", "comisión: sin costo": the word in front that says there was none. */
const WITHOUT_BEFORE = /(?<!\p{L})(?:no|zero|without|sans|ohne|sin|sem|senza|zonder|uden|uten|utan|bez|f[ăa]r[ăa]|без|бе|ilman|ilma|n[ée]lk[üu]l|χωρ[ίι]ς|walang|tanpa|kh[ôo]ng|بدون|بلا|bila|nta|ያለ)\s+(?:\p{L}+\s+)?$/iu;
/** "komissiyasız", "комиссиясыз", "khidmad la'aan": the ending or the word behind that says the same. */
const WITHOUT_BEHIND = /^(?:\p{L}*(?:s[ıiuü]z|с[ыіуү]з)|\s(?:la['’ ]?aan|yo['‘’ʻ]?q|yoxdur|yoktur))(?!\p{L})/iu;
/** The same as the end of a word whose mark covers the most of it. */
const WITHOUT_ENDING = /(?:s[ıiuü]z|с[ыіуү]з)$/iu;
const CHARGE_LED = /(?<!\p{L})(?:(?:credit|debit|prepaid|amex|visa|master\s?card|online|travel|gas|hotel|restaurant|recurring|subscription|in-store|contactless)\s+(?:card\s+)?|card\s+)(?:[-–—]\s*)?(?:[xX*•.]{0,12}\d{4}\s+)?$/iu;
/** "Your $91.83 charge to GREEN CAFE", "a $48.00 charge on your debit card", "charge at SHELL". "A $31.00 charge on your account" is a fee. */
const CHARGE_COUNTED = /(?:(?<!\p{L})(?:an?|your|the|this|new)\s+(?:(?:new|recent|large)\s+)?|(?:^|[:\n])\s*)(?:[A-Z]{3}\s?|\p{Sc}\s?)?\d[\d.,]*(?:\s?[A-Z]{3})?\s+$/iu;
/** "A charge of $12.40 at GREEN CAFE", "An online charge of ¤ has been authorized at …", "A charge of ¤ was made to your card … at …". */
const CHARGE_OF = /^\s+of\s+(?:[A-Z]{2,3}\$?\s?|\p{Sc}\s?)?\d[\d.,]*(?:\s?[A-Z]{3})?\s+(?:(?:at|with)\s+["“'’]?[\p{Lu}\d]|(?:on|to)\s+(?:your|the)\s+(?:[\p{L}®'’.-]+\s+){0,4}[Cc]ard(?!\p{L})|(?:was|has\s+been)\s+(?:made|authori[sz]ed|approved|posted)(?!\p{L})(?=[^.\n]{0,80}(?:\s[Cc]ard(?!\p{L})|\sat\s+\p{Lu})))/u;
/** "Charge over set limit: ¤, Credit card 1234, GREEN CAFE", "Charge online or by phone ¤": what an alert was set for. */
const CHARGE_SET = /^\s+(?:over\s+(?:(?:your|the)\s+)?(?:set\s+)?limit|(?:made\s+)?(?:online|by\s+phone|by\s+mail|in\s+person))(?!\p{L})/iu;
/** What a bank charges for itself. */
const BANKS_OWN_CHARGE = /(?<!\p{L})(?:late|service|finance|interest|overdraft|over-?limit|annual|yearly|monthly|quarterly|maintenance|atm|return(?:ed)?(?:\s+(?:item|check|cheque|payment))?|foreign(?:\s+transaction)?|transaction|processing|handling|cash\s+advance|sms|alert|statement|minimum(?:\s+balance)?|bank|wire|nsf|insufficient\s+funds|convenience|card\s+replacement|account)\s+$/iu;
const CHARGE_AT_SHOP = /^\s+(?:at|to|with|from)\s+["“'’]?(?!(?:Your|The|Account|Acct|A\/C|Card)(?!\p{L}))[\p{Lu}\d]/u;
const CHARGE_ON_CARD = /^\s+(?:on\s+(?:(?:your|the)\s+)?(?:[\p{L}®'’.-]+\s+){0,4}card(?!\p{L})|was\s+(?:made|authori[sz]ed|approved)(?!\p{L}))/iu;
/** "Parking fee", "school fees", "frais de livraison", "رسوم مواقف": what somebody else takes for what they do, and no bank. */
const SOMEBODYS_FEE = /(?<!\p{L})(?:parking|school|tuition|delivery|toll|congestion|entry|entrance|exam(?:ination)?|admission|registration|licen[cs]e|court|road|shipping|booking|nursery|hostel|clinic|park)\s+$/iu;
const FEE_FOR_IT = /^\s+(?:de\s+(?:la\s+)?(?:scolarit[ée]|livraison|stationnement|parking|p[ée]age|port|inscription|cantine|matr[íi]cula|env[íi]o|estacionamiento|peaje|colegio|colegiatura|estacionamento|ped[áa]gio|entrega)|escolar(?:es)?|scolaires?|(?:ال)?(?:مواقف|موقف|دراسي[ةه]|مدرس[ةه]|مدرسي[ةه]|جامع[ةه]|جامعي[ةه]|توصيل|مرور|طريق|طرق))(?!\p{L})/iu;
/** "(+3% foreign fee)", "incl. conversion charge": what a sum holds besides, and no word for what was paid. */
const FEE_WITHIN = /(?:\([^()\n]{0,24}%[^()\n]{0,24}|(?<!\p{L})(?:incl(?:\.|uding|uded|usive\s+of)?|inkl(?:\.|usive)?|incluye(?:ndo)?|inclus[oaie]?|inclusi|compris|y\s+compris|dahil|w\s+tym|v[čc]etn[ěe]|vr[áa]tane|включая|в\s+т\.?\s?ч\.?|у\s+т\.?\s?ч\.?|شامل(?:ة|ه|ا|اً)?|plus)\s*(?:(?:any|all|the|a|de|la|los|les|der|die|di)\s+)?(?:\p{L}+\s+)?)$/iu;
/** "Early", "a day before": what a bank says of wages that come before their day, at no charge. */
const BEFORE_ITS_DAY = /(?<!\p{L})(?:early|earlier|ahead\s+of|sooner|antes|adelantad[ao]s?|anticipad[ao]s?|adiantad[ao]s?|fr[üu]her|plus\s+t[ôo]t|en\s+avance|in\s+anticipo|prima|eerder|vervroegd|wcze[śs]niej|d[řr][íi]ve?|sk[ôo]r|kor[áa]bban|mai\s+devreme|erken|раньше|досрочно|раніше|по-рано|раније|ranije|tidigare|tidligere|aiemmin|etuajassa|lebih\s+(?:awal|cepat)|s[ớo]m|mapema|maaga)(?!\p{L})|مبكر|قبل\s+موعد|מוקדם|जल्दी|আগে|ก่อนกำหนด|提前|提早|早く|미리|앞당/iu;
/** "for free", "gratis", "sin costo". */
const FREE_OF_CHARGE = /^(?:(?:for\s+)?free|gratis|gratuit\p{L}*|kostenlos|kostenfrei|gebührenfrei|gratuitamente|(?:de\s+)?gra[çc]a|grátis|kosteloos|zdarma|zadarmo|ingyen\p{L}*|[üu]cretsiz|бесплатно|безкоштовно|безплатно|besplatno|бесплатно|ilmai\p{L}*|percuma|miễn phí|bure|libre|مجان\p{L}*|免费|免費|無料|무료|ฟรี)$/iu;
/** "Card used for Meal and Culture", "Cartão usado para refeição e presente": which purse of the card paid, in the title above the shop. */
export const PURSE_USED = /^\s*(?:card|cart[ãa]o|tarjeta|carte|karte|carta)\s+(?:was\s+)?(?:used|usad[oa]|utilizad[oa]|utilis[ée]e|usata|verwendet)\s+(?:for|with|para|con|com|per|pour|f[üu]r)\s[^\n]{0,40}/iu;
/** "ELIF KAYA hesabına": two names, and no bank's. */
const TWO_NAMES_AHEAD = /\p{Lu}[\p{L}.'’-]+\s+\p{Lu}[\p{L}.'’-]+(?<![Bb][Aa][Nn][KkCc]\p{L}*)\s+$/u;
/** What a shop, a bank or an airline counts its thanks in. */
const POINTS = String.raw`(?:(?:\p{L}*points?|pts\.?|miles|stars|coins|avios|ebucks|puntos|millas|pontos|milhas|punti|miglia|punkten?|meilen|punten|punkt(?:y|[óo]w|ami)|puan|po[äa]ng|poeng|pistett[äa]|bod[ůuy]|pontot|puncte|балл(?:ов|а|ы)|бал(?:ів|и)|мил(?:ь|и)|π[όο]ντ(?:ους|οι)|נקודות|poin|điểm|diem)(?!\p{L})|نقط[ةه]|نقاط|[أا]ميال)`;
/** What leads from the points to another thing, or says that they never came: "for 5,000 points", "points redeemed and …", "points could have been …". */
const NOT_POINTS_ITSELF = String.raw`(?!(?:for|from|by|in|at|against|and|or|if|to|per|por|para|f[üu]r|aus|gegen|pour|contre|za|could|would|should|might|may|can|will|not|redeem\p{L}*|exchang\p{L}*|convert\p{L}*|used|spent|من|مقابل|عن|لم|لن)(?!\p{L}))`;
const SO_MANY_POINTS = String.raw`(?<![\p{L}\d.,])[\d٠-٩][\d٠-٩.,]*\s+(?:${NOT_POINTS_ITSELF}[\p{L}\d'’&+-]+\s+){0,3}?${POINTS}`;
/** "Earned", "added", "gutgeschrieben": what is said of points that came. */
const POINTS_CAME = String.raw`(?<!\p{L})(?:${[
  String.raw`earned|received|got|gained|won|collected|credited|added|awarded|accrued|accumulated|ganado|ganaste|ganad[oa]s|acumul(?:ado|aste|ad[oa]s)|obtenido|obtuviste|sumaste|sumado|recibido|recibiste|conseguido|conseguiste|abonad[oa]s?|a[ñn]adid[oa]s?|acreditad[oa]s?|ganhou|ganhaste|acumulou|recebeu|recebeste|creditad[oa]s?|adicionad[oa]s?|somou`,
  String.raw`guadagnat[oi]|ottenut[oi]|accumulat[oi]|ricevut[oi]|raccolt[oi]|accreditat[oi]|aggiunt[oi]|gagn[ée]e?s?|obtenus?|cumul[ée]e?s?|re[çc]us?|cr[ée]dit[ée]e?s?|ajout[ée]e?s?|gesammelt|erhalten|verdient|bekommen|gutgeschrieben|verdiend|gespaard|ontvangen|gekregen|verzameld|bijgeschreven|toegevoegd`,
  String.raw`zdoby[łl]\p{L}*|zebra[łl]\p{L}*|otrzyma[łl]\p{L}*|zyska[łl]\p{L}*|naliczon\p{L}*|dodan\p{L}*|przyznan\p{L}*|z[íi]skal\p{L}*|p[řr]ips\p{L}*|prip[íi]s\p{L}*|kapott|kapt[áa]l|gy[űu]jt[öo]tt\p{L}*|szerzett|j[óo]v[áa][íi]r\p{L}*|primit|c[âa][șsş]tigat|acumulat|ad[ăa]ugat\p{L}*|kazand[ıi]\p{L}*|kazan[ıi]ld[ıi]|y[üu]klendi|eklendi`,
  String.raw`f[åa]tt|f[åa]et|tj[äa]nat|tjent|op(?:p)?tjent|samlat|samlet|tilf[øo]jet|sait(?:te)?|ansaitsit(?:te)?|kertyi|ker[äa]sit(?:te)?|получил\p{L}*|начислен\p{L}*|зачислен\p{L}*|заработал\p{L}*|накопил\p{L}*|отримал\p{L}*|нарахован\p{L}*|зарахован\p{L}*|заробил\p{L}*|κ[εέ]ρδ[ιί]σ\p{L}*|συγκεντρ[ωώ]σ\p{L}*|λ[αά]βατε|πιστ[ωώ]θηκαν`,
  String.raw`mendapat(?:kan)?|memperoleh|menerima|diperoleh|ditambahkan|dikreditkan|nh[ậa]n\s+[đd][ượu]+c|t[íi]ch\s+l[ũu]y|[đd][ượu]+c\s+c[ộo]ng|קיבלת|צברת|נוספו|و?(?:كسبت|حصلت|ربحت|جمعت|[اأ]كتسبت|[اأ]ستلمت|[أا]ضيفت?|تم(?:ت)?\s+[إا]ضاف[ةه])`,
].join('|')})(?!\p{L})`;
/** …and where they went: "to your account", "sur votre compte", with the month they are counted in. */
const POINTS_WENT = String.raw`[^\n.;:,،()\d\p{Sc}]{0,60}`;
const POINTS_TOLD = new RegExp(String.raw`(?<!(?<!\p{L})(?:could|would|should|might|may|will|can|to|not)\s+(?:have\s+)?)${POINTS_CAME}\s+(?:${NOT_POINTS_ITSELF}[\p{L}'’]+\s+){0,3}?${SO_MANY_POINTS}${POINTS_WENT}|${SO_MANY_POINTS}\s+(?:${NOT_POINTS_ITSELF}[\p{L}'’]+\s+){0,5}?${POINTS_CAME}${POINTS_WENT}|\d[\d,.]*\s?(?:포인트|점)[가이를을]?\s?(?:적립|획득|지급)[가-힣]*`, 'giu');
const BESIDE_IT_STANDS = /(?:^|[,;:.()،؛–—-])\s*(?:و\s?)?(?:[\p{L}'’]+\s+){0,4}$/u;
const POINTS_NEXT = new RegExp(String.raw`^\s+${SO_MANY_POINTS}`, 'iu');
const ANY_POINTS = new RegExp(String.raw`${POINTS}|포인트|점`, 'iu');
/**
 * "…, you earned 82 points this month", "82 points have been added to your account": what a payment brought in points, wherever it is told. No money came
 * in with it. "$5.00 cash back and 82 points have been credited", "you earned 82 points and $5.00": there it did.
 */
const pointsTold = (source: string, marks: readonly WorldMark[]): { start: number; end: number }[] => (!ANY_POINTS.test(source) ? [] : [...source.matchAll(POINTS_TOLD)]
  .map((told) => ({ start: told.index!, end: told.index! + told[0].length }))
  .filter(({ start, end }) => !(/(?:(?<!\p{L})(?:and|plus|y|e|et|und|en|och|og|oraz|i|и|та|ve|و)(?!\p{L})|[&+])\s*$/iu.test(source.slice(0, start)) && marks.some((mark) => (CASHBACK + CREDIT_NOUN + REFUND + SALARY + DEPOSIT + INCOMING).includes(mark.meaning) && mark.end <= start)) &&
    !(/(?:(?<!\p{L})(?:and|plus|y|e|et|und|en|och|og|oraz|i|и|та|ve|و)(?!\p{L})|[&+])\s*(?:\p{L}{1,4}\.?\s?)?$/iu.test(source.slice(start, end)) && /^\s?[\p{Sc}\d]/u.test(source.slice(end)))));
const withNeighbours = (source: string, marks: WorldMark[]): WorldMark[] => {
  const thanked = pointsTold(source, marks);
  const byShop = BY_A_SHOP.exec(source);
  const atShop = marks.some((mark) => mark.meaning === 'm' && /^hos$/i.test(source.slice(mark.start, mark.end)) && /^\s+[\p{Lu}\d]/u.test(source.slice(mark.end, mark.end + 3)));
  // Bónus is the big supermarket of Iceland and the Faroes; no language writes its "bonus" with that accent.
  // "خصم من المبلغ المحجوز": taken, out of the sum that was held.
  // "Estação de Campanhã" is Porto's railway station.
  // "NH포인트 49적립예정", "可獲 49 積分": points still to come, beside a payment that was made.
  // "Free Msg: …" is how American banks open a text that costs nothing. "A receipt has been sent to your email" sends no money.
  // "NORTHSHOP UK LIMITED" is a company, and "Receipt required: $12.40 charge from …" asks for the paper.
  return marks.filter((mark) => !/^(?:bónus|campanhã)$/iu.test(source.slice(mark.start, mark.end)) &&
    !(mark.meaning === LIMIT && /^limited(?!\p{L})/iu.test(source.slice(mark.start))) && !(mark.meaning === REFERENCE && /^receipts?\s+(?:is\s+)?(?:required|needed|missing|requested)(?!\p{L})/iu.test(source.slice(mark.start))) &&
    !(mark.meaning === PROMO && /^free$/iu.test(source.slice(mark.start, mark.end)) && /^\s?-?\s?(?:msg|message|text|sms)(?!\p{L})/iu.test(source.slice(mark.end))) &&
    !((mark.meaning === CREDIT_DONE || mark.meaning === 'j' || mark.meaning === 'o') && /\byour$|\bto$/iu.test(source.slice(mark.start, mark.end)) && /^\s+(?:your\s+)?(?:registered\s+|phone\s+)?(?:e-?mail|inbox|phone|mobile|address|device)(?!\p{L})/iu.test(source.slice(mark.end))) && !(mark.meaning === PENDING && /خصم\s+من\s+ال$/u.test(source.slice(0, mark.start))) &&
    !(mark.meaning === FUTURE && /(?:적립|포인트|ポイント|[积積]分)\s?\d{0,7}[^\n\d]{0,4}$/u.test(source.slice(Math.max(0, mark.start - 18), mark.start)))).map((found) => {
    // "لـ سعد القحطاني": the stroke that lengthens a letter belongs to the word before it.
    // "Vrácení peněz Blue Door Books", "Pinigų grąžinimas": whoever gave it back is named beside "the giving back of money", and not beside "money".
    const back = found.meaning === REFUND || found.meaning === CREDIT_NOUN;
    const mark = source[found.end] === 'ـ' ? { ...found, end: found.end + /^ـ+/u.exec(source.slice(found.end))![0].length }
      : back ? { ...found, start: found.start - (OF_MONEY_AHEAD.exec(source.slice(0, found.start))?.[0].length ?? 0), end: found.end + (OF_MONEY.exec(source.slice(found.end))?.[0].length ?? 0) } : found;
    const word = source.slice(mark.start, mark.end);
    if ((CREDIT_DONE + INTO_YOURS + INCOMING + ARRIVED + PROMO + CASHBACK).includes(mark.meaning) && thanked.some(({ start, end }) => mark.start < end && mark.end > start)) return { ...mark, meaning: NOTHING };
    // "You redeemed 5,000 points for AED 50.00 at Northshop": the points paid, and no money left.
    if ((NEUTRAL + NEUTRAL_DONE + FINISHED).includes(mark.meaning) && /^redeemed$/iu.test(word) && POINTS_NEXT.test(source.slice(mark.end)) && !marks.some((other) => (CREDIT_DONE + CASHBACK + CREDIT_NOUN + REFUND + INTO_YOURS).includes(other.meaning))) return { ...mark, meaning: NOTHING };
    if (atShop && mark.meaning === TRANSFER && /betaln?ing/iu.test(word)) return { ...mark, meaning: PURCHASE };
    // "Your salary of £1,200 came a day early, for free": what the bank takes for it, and no offer.
    if (mark.meaning === PROMO && FREE_OF_CHARGE.test(word) && BEFORE_ITS_DAY.test(source) && marks.some((other) => (SALARY + INCOMING + CREDIT_DONE + DEPOSIT).includes(other.meaning))) return { ...mark, meaning: NOTHING };
    if ('Pmo'.includes(mark.meaning) && mark.start < (PURSE_USED.exec(source)?.[0].length ?? 0)) return { ...mark, meaning: NOTHING };
    // "VISA CASHBACK 1234 SU DUNG …": what the card is called, before its digits.
    if (mark.meaning === CASHBACK && /^\s*[xX*•.]{0,8}\s?\d{4}(?![\d.,])/u.test(source.slice(mark.end)) && marks.some((other) => other.meaning === CARD && other.end <= mark.start && !/\S/.test(source.slice(other.end, mark.start)))) return { ...mark, meaning: NOTHING };
    // "Your loan application was approved and …": what was approved is the loan, and nothing was paid with it.
    if (mark.meaning === DEBIT_DONE && /approved|granted/iu.test(word) && /(?<!\p{L})(?:loan|application|credit\s+line|line\s+of\s+credit|limit|mortgage|financing|overdraft)\s+(?:has\s+been\s+|is\s+|was\s+)?$/iu.test(source.slice(0, mark.start))) return { ...mark, meaning: NOTHING };
    // "Votre avis nous intéresse", "Questa offerta ti interessa": it interests somebody, and pays none.
    if ((mark.meaning === CASHBACK || mark.meaning === CREDIT_NOUN) && /^int[ée]r[eé]s/iu.test(word) && /^s?(?:e(?![\p{L}])|é|er|ent|a|ant|iert)/u.test(source.slice(mark.end))) return { ...mark, meaning: NOTHING };
    // "Giao dịch mới trên thẻ của bạn", "Zahlung über Ihre Karte": "over" a sum is "on" a card.
    if (mark.meaning === THRESHOLD && marks.some((other) => (other.meaning === CARD || other.meaning === ACCOUNT) && other.end > mark.end && other.start <= mark.end + 1 && other.start >= mark.start)) return { ...mark, meaning: NOTHING };
    // "Your $25.00 cashback bonus has been credited": one word for it, whatever "bonus" is elsewhere.
    if ((mark.meaning === PROMO || mark.meaning === SALARY) && marks.some((other) => other.meaning === CASHBACK && other.start < mark.start && other.end === mark.end)) return { ...mark, meaning: NOTHING };
    // "You received a $5.00 statement credit from your Amex Offer at …": the offer this money was earned with, and no new one.
    if (mark.meaning === PROMO && /^offers?$/iu.test(word) &&
      (/^\s+(?:was\s+|has\s+been\s+)?redeemed(?!\p{L})/iu.test(source.slice(mark.end)) || /(?<!\p{L})(?:from|for|with|via|through)\s+(?:your|an?|the)\s+(?:[\p{L}\p{N}&'’.-]+\s+){0,4}$/iu.test(source.slice(0, mark.start))) &&
      marks.some((other) => other.meaning === CASHBACK || other.meaning === CREDIT_NOUN)) return { ...mark, meaning: NOTHING };
    // "Your late fee was cut by $12.40": made smaller, and not taken.
    if (mark.meaning === DEBIT_DONE && /^cut$/iu.test(word) && /(?<!\p{L})(?:was|were|is|been|be|being)\s+$/iu.test(source.slice(0, mark.start)) && /^\s+(?:by|to)(?!\p{L})/iu.test(source.slice(mark.end))) return { ...mark, meaning: 'X' };
    // "Cash Rewards Visa", "your Cashback Credit Card ending in 1234": the card is called that.
    if (mark.meaning === CASHBACK && /^\s+(?:credit\s+|debit\s+|world\s+|platinum\s+)?(?:visa|master\s?card|amex|cards?)(?!\p{L})/iu.test(source.slice(mark.end))) return { ...mark, meaning: NOTHING };
    // "from Allowance (Tom: ***1234)": the pocket the money left, with the card that belongs to it.
    if (mark.meaning === SALARY && /(?<!\p{L})from\s+(?:your\s+)?$/iu.test(source.slice(0, mark.start)) && /^\s*[([][^)\]\n]{0,24}?[*•xX#]{2,}\s?\d{3,4}\s?[)\]]/u.test(source.slice(mark.end))) return { ...mark, meaning: NOTHING };
    // "telah berhasil diproses": the same word as "is being processed", behind the one that says it is done.
    if (mark.meaning === PENDING && /^diproses$/iu.test(word) && /(?<!\p{L})(?:berhasil|sukses|selesai|berjaya|telah|sudah)\s+$/iu.test(source.slice(0, mark.start))) return { ...mark, meaning: NOTHING };
    // "Retiro/Compra NORTHSHOP", "ATM POS Transaction": one heading for both, beside the name of a shop.
    if (mark.meaning === CASH && /^(?:\s?\/\s?(?:compra|purchase|achat|pos)|\spos)(?!\p{L})/iu.test(source.slice(mark.end))) return { ...mark, meaning: PURCHASE };
    // "Your credit balance refund of $25.71", "£257.10 credit balance has been moved": what the card owes the reader, and no balance that is left.
    if (mark.meaning === BALANCE && /^balance$/iu.test(word) && /(?<!\p{L})credit\s+$/iu.test(source.slice(0, mark.start)) && marks.some((other) => (REFUND + TRANSFER + CREDIT_DONE + SENDING + DEBIT_DONE).includes(other.meaning) && other.start >= mark.end && other.start - mark.end <= 40)) return { ...mark, meaning: CREDIT_NOUN };
    // "Plaćanje VISA karticom", "Platba MASTERCARD kartou": paid with a card, whose brand stands between.
    if ((mark.meaning === NEUTRAL || mark.meaning === DEBIT_NOUN || mark.meaning === TRANSFER) && WITH_A_CARD.test(source.slice(mark.end))) return { ...mark, meaning: PURCHASE };
    // "EUR 1.00 requested by PAYPAL on your … Credit Card was authorised": the shop asked, and the bank let it through.
    if (mark.meaning === REQUEST && /^requested$/iu.test(word) && /^\s+by\s+\p{Lu}[^.!?\n]{1,60}\s(?:was|has\s+been)\s+(?:authori[sz]ed|approved)(?!\p{L})/iu.test(source.slice(mark.end))) return { ...mark, meaning: DEBIT_NOUN };
    // "Für Ihre Visa-Karte wurden 24,90 EUR angefragt": the shop asked the card for it, and nobody the reader.
    if (mark.meaning === REQUEST && /^angefragt$/iu.test(word) && marks.some((other) => other.meaning === CARD && other.end <= mark.start && !/[.!?\n]\s/.test(source.slice(other.end, mark.start)))) return { ...mark, meaning: PURCHASE };
    // "Direct debit of 12 euro requested by …: paid!": who asked for it, once it is told that it was paid.
    if (mark.meaning === REQUEST && ASKED_BY.test(word) && /^\s+(?:by|da|dal|dalla|por|par|von|door|przez|av|af|от|від|de\s+c[ăa]tre|od|ze\s+strany)\s/iu.test(source.slice(mark.end)) &&
      marks.some((other) => other.meaning === DEBIT_DONE && other.start >= mark.end && !/[?？\n]/.test(source.slice(mark.end, other.start)))) return { ...mark, meaning: DEBIT_NOUN };
    // "You've received a loan worth 5,300 FCFA … Amount to be refunded is 5,698 FCFA before …": what has to go back to the lender.
    if ((mark.meaning === REFUND || mark.meaning === CREDIT_DONE || mark.meaning === DEBIT_DONE) && /(?<!\p{L})(?:(?:to|must|should|shall)\s+be|[àa]|a\s+ser|por|zu|te|da|do)\s+$/iu.test(source.slice(0, mark.start)) && (/^\p{Ll}/u.test(word) || /be\s+$/i.test(source.slice(0, mark.start))) &&
      marks.some((other) => other.meaning === LOAN && other.end <= mark.start) && FIGURE_NEXT.test(source.slice(mark.end))) return { ...mark, meaning: DUE };
    if (mark.meaning === FEE && (WITHOUT_BEFORE.test(source.slice(0, mark.start)) || WITHOUT_BEHIND.test(source.slice(mark.end)) || WITHOUT_ENDING.test(`${word}${/^\p{L}*/u.exec(source.slice(mark.end))![0]}`))) return { ...mark, meaning: NOTHING };
    if (mark.meaning === FEE && /^charge$/iu.test(word)) {
      const [before, after] = [source.slice(0, mark.start), source.slice(mark.end)];
      if (CHARGE_LED.test(before) || (!BANKS_OWN_CHARGE.test(before) && (CHARGE_OF.test(after) || CHARGE_SET.test(after))) || (CHARGE_COUNTED.test(before) ? CHARGE_AT_SHOP.test(after) || CHARGE_ON_CARD.test(after) : /(?:^|[.!:\n]\s*|\bnew\s+)$/iu.test(before) && CHARGE_AT_SHOP.test(after))) return { ...mark, meaning: PURCHASE };
    }
    // "৭৮০ টাকা চার্জ হয়েছে", "₹780 चार्ज किए गए", "780 روپے چارج ہوئے": the English word, for taking a sum from the card.
    if (mark.meaning === FEE && /^(?:चार्ज|চার্জ|چارج)$/u.test(word) && /\p{Nd}[\p{Nd}.,]*\s?(?:টাকা|रुपये|रुपए|रु\.?|روپے|روپیہ)?\s?$/u.test(source.slice(0, mark.start)) && /^\s?(?:হ|করা\s?হ|किय|किए|की|हु|हो|ہو|کی[اےگ])/u.test(source.slice(mark.end))) return { ...mark, meaning: DEBIT_DONE };
    if (mark.meaning === FEE && (SOMEBODYS_FEE.test(source.slice(0, mark.start)) || FEE_FOR_IT.test(source.slice(mark.end)))) return { ...mark, meaning: PURCHASE };
    // "Northshop mengenakan caj RM24.90": the shop charged it. "Anda dikenakan caj RM1.00" is a fee.
    if (mark.meaning === FEE && /^caj$/iu.test(word) && /\p{Lu}[^.!?\n]*\smengenakan\s+$/u.test(source.slice(0, mark.start))) return { ...mark, meaning: NOTHING };
    // "Prestação de serviços": what somebody was paid for, and no instalment.
    if (mark.meaning === LOAN && /^presta[çc](?:[ãa]o|[õo]es)$/iu.test(word) && /^\s+de\s+servi[çc]/iu.test(source.slice(mark.end))) return { ...mark, meaning: NEUTRAL };
    // "고객님의 카드로 9,800원이 청구되었습니다": charged to the card, and nobody asks for it.
    if ((mark.meaning === REQUEST || mark.meaning === DUE) && /^청구\s?(?:되었|됐)/u.test(source.slice(mark.start)) && /카드로\s?[^\n.]{0,24}$/u.test(source.slice(0, mark.start))) return { ...mark, meaning: DEBIT_DONE };
    // "Вы потратили 7 815 ₸ … +78 бонусов": what the payment earned, and no offer.
    if (mark.meaning === PROMO && /[+＋]\s?\d[\d.,]*\s?$/.test(source.slice(0, mark.start))) return { ...mark, meaning: CASHBACK };
    // "Префрлањето … на сметката на Ивана Трајкова", "przelew na konto Anny Nowak": the account named right behind the word is hers.
    if (mark.meaning === INTO_YOURS && !YOURS_SAID.test(word) && marks.some((other) => (other.meaning === TRANSFER || other.meaning === SENDING) && other.end <= mark.start) && NAMED_OWNER.test(source.slice(mark.end))) return { ...mark, meaning: 'o' };
    if (mark.meaning === AVAILABLE && marks.some((other) => (SALARY + REFUND + DEPOSIT + INCOMING).includes(other.meaning) && other.end <= mark.start && mark.start - other.end <= 60 && IS_THERE.test(source.slice(other.end, mark.start)) &&
      !marks.some((between) => (BALANCE + LIMIT + ACCOUNT + CARD + FUTURE + AVAILABLE).includes(between.meaning) && between !== mark && between.start >= other.end && between.start <= mark.end + 1))) return { ...mark, meaning: CREDIT_DONE };
    // "Reintegro de 100,00 EUR en cajero": cash taken out. Everywhere else a "reintegro" is money given back.
    if (mark.meaning === CREDIT_NOUN && /^reintegro/iu.test(word) && marks.some((other) => other.meaning === CASH && other.start >= mark.end && other.start - mark.end <= 60)) return { ...mark, meaning: DEBIT_NOUN };
    if (mark.meaning === INTO_YOURS && WRITTEN_TO.test(source.slice(0, mark.start))) return { ...mark, meaning: 'o' };
    // "Vadesiz hesabınızdan": out of the reader's, whatever kind of account it is.
    if (mark.meaning === ACCOUNT && /^hesab[ıi]n[ıi]zdan$/iu.test(word) && !marks.some((other) => other.meaning === OUTGOING && other.end === mark.end)) return { ...mark, meaning: OUTGOING };
    // "MARTA BERG hesabından hesabınıza ¤ gönderildi": out of hers, and into the reader's.
    if (mark.meaning === OUTGOING && /^hesab[ıi]ndan$/iu.test(word) && TWO_NAMES_AHEAD.test(source.slice(0, mark.start)) && marks.some((other) => other.meaning === INTO_YOURS && other.start >= mark.end && /hesab[ıi]n[ıi]za$/iu.test(source.slice(other.start, other.end)) && !/[.!?\n]\s/.test(source.slice(mark.end, other.start)))) return { ...mark, meaning: 'g' };
    // "mula sa iyong GCash wallet": out of it.
    if (mark.meaning === INTO_YOURS && /(?<!\p{L})mula\s+$/iu.test(source.slice(0, mark.start))) return { ...mark, meaning: OUTGOING };
    // "Ditt Klarna-saldo har fyllts på med 300 kr": what was put in, and not what is there now.
    if (mark.meaning === BALANCE && marks.some((other) => other.meaning === TOPUP && other.start >= mark.end && other.start - mark.end <= 24 && marks.some((same) => same.meaning === FINISHED && same.start === other.start) &&
      /^\s+(?:with|by|med|mit|met|con|com|avec|de|du|cu|ar|su|z|ze|s|sa|na|za|о|на|с|із|з|με|ile|kwa)\s*$/iu.test(FIGURE_AHEAD.exec(source.slice(other.end))?.[1] ?? ''))) return { ...mark, meaning: ACCOUNT };
    // "أمريكان إكسبريس", "علي اكسبرس": Express, and not the "win" of an offer.
    if (mark.meaning === PROMO && /^[إا]كسب$/u.test(word) && /^ر?ي?س(?!\p{L})/u.test(source.slice(mark.end))) return { ...mark, meaning: NOTHING };
    // "رد مبلغ القرض": a loan is paid back, and whose it was the other fields say. No shop gives that money back.
    if (mark.meaning === REFUND && /^رد(?!\p{L})/u.test(word) && /^\s+(?:ال)?(?:قرض|سلف[ةه]|دين)(?!\p{L})/u.test(source.slice(mark.end))) return { ...mark, meaning: NEUTRAL };
    // "شحنت رصيد بـ 100 جنيه": the credit of a telephone, and not what is left on an account.
    // "kwotą 30,00 zł zostało zrealizowane": has been carried out, and nothing is left. "tiền điện thoại" is the telephone's bill, not the light's.
    if (mark.meaning === BALANCE && /^zosta[łl]o$/iu.test(word) && /^\s+(?:pomy[śs]lnie\s+)?\p{L}{3,}(?:n|t)[eo](?!\p{L})/iu.test(source.slice(mark.end))) return { ...mark, meaning: NEUTRAL_DONE };
    if (mark.meaning === BILL && /^(?:tiền|tien) (?:điện|dien)$/iu.test(word) && /^\s+tho[ạa]i(?!\p{L})/iu.test(source.slice(mark.end))) return { ...mark, meaning: TOPUP };
    if (mark.meaning === BALANCE && /^رصيد/u.test(word) && marks.some((other) => other.meaning === TOPUP && other.end <= mark.start && /^\s+$/u.test(source.slice(other.end, mark.start)))) return { ...mark, meaning: ACCOUNT };
    // "شراء رصيد 50 ر.س لدى …": the same credit, bought. On a line of its own, or in front of a colon, it is what the account holds.
    if (mark.meaning === BALANCE && word === 'رصيد' && !/^\s*[:：=-]/u.test(source.slice(mark.end)) && marks.some((other) => other.meaning === PURCHASE && other.end === mark.start - 1 && source[other.end] === ' ')) return { ...mark, meaning: ACCOUNT };
    // "Berhasil top up saldo Rp64.000 dari Bank Pelabuhan", "Recarga de saldo por $640": the sum went into it. "Top up saldo: Rp64.000" may be what is there.
    if (mark.meaning === BALANCE && marks.some((other) => other.meaning === TOPUP && other.end <= mark.start && /^\s+(?:(?:de|of|del|your|tu|su|ng|до|на)\s+)?$/iu.test(source.slice(other.end, mark.start))) && /^\s*(?:\p{L}+\s+)?(?:\p{L}{1,4}\.?)?$/u.test(FIGURE_AHEAD.exec(source.slice(mark.end))?.[1] ?? '-')) return { ...mark, meaning: ACCOUNT };
    // "تسديد قسط السلفة 210,000 د.ع من راتب كانون الأول": the instalment was kept back from the wages.
    // "من حساب الراتب إلى خالد عمر": the account the wages come to, and the money left it.
    if (mark.meaning === SALARY && FROM_WAGES_ACCOUNT.test(source.slice(0, mark.end))) return { ...mark, meaning: NOTHING };
    // "din contul de salariu", "de votre compte salaire", "dal conto stipendio": that account in other languages.
    // "من حساب الراتب *0011 إلى حساب الراتب *2233 باسم …": that account is only called so as well.
    if (mark.meaning === SALARY && INTO_WAGES_ACCOUNT.test(source.slice(0, mark.end))) return { ...mark, meaning: NOTHING };
    if ((mark.meaning === SALARY || mark.meaning === CREDIT_NOUN) && OUT_OF_WAGES_ACCOUNT.test(source.slice(0, mark.end))) return { ...mark, meaning: NOTHING };
    // "from Spend Wallet": what the account is called, and no purchase. "со Счета Кредитки": the card, and no loan.
    if (mark.meaning === PURCHASE && /^spend$/iu.test(word) && /^\s+(?:wallet|account|balance|pot|space|a\/?c)(?!\p{L})/iu.test(source.slice(mark.end))) return { ...mark, meaning: NOTHING };
    if (mark.meaning === LOAN && /^кредит$/iu.test(word) && /^к(?:и|у|е|ой|а)(?!\p{L})/iu.test(source.slice(mark.end))) return { ...mark, meaning: CARD };
    if (mark.meaning === SALARY && /^(?:ال)?(?:راتب|رواتب|معاش|[أا]جر)/u.test(word) && /(?<![\u0620-\u064a])من\s+(?:ال)?$/u.test(source.slice(0, mark.start)) && marks.some((other) => (other.meaning === LOAN || other.meaning === FEE) && other.end <= mark.start)) return { ...mark, meaning: NEUTRAL };
    // "সঞ্চয়ী হিসাবে মুনাফা বাবদ … প্রদান করা হয়েছে": what an account earns is paid into it.
    if (mark.meaning === DEBIT_DONE && PAID_OUT.test(word) && marks.some((other) => other.meaning === CASHBACK && other.end <= mark.start) && marks.some((other) => other.meaning === INTO_YOURS) && !marks.some((other) => 'jfl'.includes(other.meaning))) return { ...mark, meaning: CREDIT_DONE };
    // "Remboursement de prêt": the loan is paid back, and nothing comes back to the reader.
    if ((mark.meaning === REFUND || mark.meaning === CREDIT_NOUN) && marks.some((other) => other.meaning === LOAN && other.start <= mark.start && other.end > mark.end)) return { ...mark, meaning: DEBIT_NOUN };
    // "Vencimento de Março ¦ 285.400,00 Kz … já na sua conta": the month's wages, by the word that elsewhere is a due date.
    if (mark.meaning === DUE && /^vencimento$/iu.test(word) && marks.some((other) => other.meaning === SALARY && other.start === mark.start) && marks.some((other) => other.meaning === INTO_YOURS || other.meaning === CREDIT_DONE)) return { ...mark, meaning: SALARY };
    // "Ganaste $ 312,46 de rendimientos ayer": what the money earned, told as done.
    // "Vous avez dépensé 12,40 € … et gagné 0,12 € de cashback": what the payment told before it earned.
    if (mark.meaning === PROMO && marks.some((other) => (other.meaning === CREDIT_DONE && other.start === mark.start) || (other.meaning === DEBIT_DONE && other.end <= mark.start && /\d/.test(source.slice(other.end, mark.start)))) && marks.some((other) => (other.meaning === CREDIT_NOUN || other.meaning === CASHBACK) && other.start >= mark.end && other.start - mark.end <= 30)) return { ...mark, meaning: CASHBACK };
    // "Kvar på kontot: 3 412,55 kr", "Zostatok na účte: 640,12 €": what is left there, and nothing paid into it.
    if (mark.meaning === INTO_YOURS && marks.some((other) => (other.meaning === BALANCE || other.meaning === AVAILABLE) && other.start < mark.start && other.end >= mark.start - 1)) return { ...mark, meaning: ACCOUNT };
    // "You paid GHS 64.00 to Merchant 000123 on your mobile money account": where it was booked, once it is told that it was paid.
    if (mark.meaning === INTO_YOURS && /^on\s/iu.test(word) && marks.some((other) => other.meaning === DEBIT_DONE && other.end <= mark.start && /^(?:[^.!?\n]|[.](?=\S))*\d(?:[^.!?\n]|[.](?=\S))*(?<!\p{L})to(?!\p{L})(?:[^.!?\n]|[.](?=\S))*$/iu.test(source.slice(other.end, mark.start)))) return { ...mark, meaning: ACCOUNT };
    // "A transaction of 500 XAF by NORTHSHOP on your mobile money account": taken there by the shop, and nothing put into it.
    if (byShop && mark.start >= byShop.index && mark.start < byShop.index + byShop[0].length) { if (mark.meaning === INTO_YOURS) return { ...mark, meaning: ACCOUNT }; if (mark.meaning === NEUTRAL && mark.start === byShop.index) return { ...mark, meaning: DEBIT_NOUN }; }
    // "A payment of ¤ was made to your MORTGAGE LOAN account", "Rs.2,490.00 credited to your Loan A/c": owed there, and none of the reader's money.
    if (mark.meaning === INTO_YOURS && marks.some((other) => other.meaning === LOAN && other.start >= mark.start && other.end <= mark.end)) return { ...mark, meaning: 'o' };
    // "250.00 AED has been processed to your card": a charge is processed to a card as well as a refund.
    if (mark.meaning === INTO_YOURS && /(?<!\p{L})processed\s*$/iu.test(source.slice(0, mark.start)) && !marks.some((other) => 'hcrqski'.includes(other.meaning))) return { ...mark, meaning: 'o' };
    if (mark.meaning === CREDIT_DONE && WRITTEN_TO.test(source.slice(0, mark.end))) return { ...mark, meaning: NEUTRAL_DONE };
    // "Операція на картці 1234: 249 ₴", "Hesabınızda yeni işlem: 249,00 TL": something moved there, and nobody says that it came in.
    if (mark.meaning === INTO_YOURS && !marks.some((other) => 'chiqrskuxtVy'.includes(other.meaning)) &&
      marks.some((other) => (NEUTRAL + PURCHASE + DEBIT_NOUN).includes(other.meaning) && (other.end <= mark.start || other.start >= mark.end) && namesAMovement(source.slice(other.start, other.end)))) return { ...mark, meaning: OF_A_CARD.test(word) ? 'j' : ACCOUNT };
    // "Paiement sur votre carte", "Płatność na karcie", "Kartınızda ödeme": paid with it. What goes "auf Ihre Karte", "na kartę", "kartınıza" is put on it.
    if (mark.meaning === INTO_YOURS && ON_A_CARD.test(word) && !marks.some((other) => 'chiqrskuxtVy'.includes(other.meaning) && !(other.meaning === TRANSFER && /^betaln?ing\p{L}*$/iu.test(source.slice(other.start, other.end)))) &&
      marks.some((other) => (NEUTRAL + PURCHASE + DEBIT_NOUN).includes(other.meaning) && /^\s*$/.test(other.end <= mark.start ? source.slice(other.end, mark.start) : other.start >= mark.end ? source.slice(mark.end, other.start) : '-'))) return { ...mark, meaning: 'j' };
    // "Cobrança de R$ 45,60 de CARREFOUR paga com seu cartão": a charge that was paid asks for nothing.
    if (mark.meaning === REQUEST && /^cobran[çc]a$/iu.test(word) && /^[^.!?\n]*(?:\d[.,]\d[^.!?\n]*)*(?<!\p{L})(?:pag[ao]|quitada)(?!\p{L})(?!\s+(?:agora|até|em|no))/iu.test(source.slice(mark.end))) return { ...mark, meaning: BILL };
    return mark.meaning === INTO_YOURS && /^hesab[ıi]na$/iu.test(word) && TWO_NAMES_AHEAD.test(source.slice(0, mark.start)) ? { ...mark, meaning: 'o' } : mark;
  });
};
/** "On your card" where a language can tell it from "onto your card", and where it cannot. */
const ON_A_CARD = new RegExp(`^(?:${[
  'sur\\s+(?:ta|votre)\\s+carte', 'auf\\s+(?:deiner|ihrer|der)\\s+karte', 'sulla\\s+tua\\s+carta', 'na\\s+(?:\\p{L}+\\s+)?(?:karcie|kart[eě]|kartici)', '(?:на\\s+)?(?:\\p{L}+\\s+)?(?:карте|картці|картици)',
  'на\\s+(?:\\p{L}+\\s+)?картичката', 'по\\s+(?:\\p{L}+\\s+)?картата', 'kart[ıi]n[ıi]zda(?:d[ıi]r)?', 'kart[ıi]nda', 'op\\s+(?:je|uw)\\s+(?:credit|krediet)?(?:kaart|card)', 'på\\s+(?:ditt|dit)\\s+kort', 'på\\s+kortet\\s+ditt',
  'kortillasi', 'στην\\s+κ[άα]ρτα', 'pe\\s+card(?:ul)?(?:\\s+(?:dvs|t[ăa]u))?', 'a\\s+k[áa]rty[áa](?:don|j[áa]n)', 'n[ëe]\\s+kart[ëe](?:n|le|len)?(?:\\s+(?:tuaj|t[ëe]nde))?', '(?:sinu|teie)\\s+kaardil', 'kortel[ėe]je',
  'карт[аы][ңн][ыи]зда', 'kartangizda', 'картангизда', 'თქვენს\\s+ბარათზე', 'ձեր\\s+քարտին', 'في\\s+بطاقتك', 'आपके\\s+(?:\\S+\\s+)?कार्ड\\s+में',
].join('|')})$`, 'iu');
/** "A transaction of 500 XAF by NORTHSHOP on your …", "Une transaction de 500 FCFA par CANAL sur votre …". */
const BY_A_SHOP = /(?<!\p{L})transac(?:tion|ci[óo]n|[çc][ãa]o)\s+(?:of|de)\s+(?:[\p{L}\p{Sc}]{1,5}\.?\s?)?\d[\d.,\s]*(?:[\p{L}\p{Sc}]{1,5}\.?)?\s+(?:by|par|por)\s+[\p{L}\d][^.!?\n]{1,70}?\s(?:on|sur|no|na|en)\s+(?:your|votre|ton|seu|sua|tu|su)\s/iu;
/** "Paid", "given", in languages that say it of interest as well as of a purchase. */
const PAID_OUT = /^(?:প্রদান|পরিশোধ|भुगतान|अदा|दिया|दिले|दिइ|செலுத்த|வழங்க|ගෙව|ලබා\s?දී)/u;
/** "requested", "richiesto", "solicitado": asked for by somebody, told of a payment. */
const ASKED_BY = /^(?:requested|richiest[oaie]|solicitad[oa]s?|pedid[oa]s?|demand[ée]e?s?|angefordert|beantragt|aangevraagd|gevraagd|zlecon\p{L}{1,2}|beg[äa]rd|anmodet|bestilt|запрошен\p{L}{0,2}|solicitat[ăae]?|zatra[žz]en\p{L}?|po[žz]adovan\p{L}{1,2}|vy[žz][áa]dan\p{L}{1,2})$/iu;
/** "money", behind the word for giving it back or in front of it: "peněz", "χρημάτων", "dana", "pinigų". */
const OF_MONEY = /^\s(?:peněz|peněžních\s+prostředků|peňazí|χρημάτων|dana|uang|wang|pieniędzy|środków|денег|средств|коштів|грошей|novca|novaca|новца|sredstava|средстава|средства|denarja|sredstev|парите|пари|bani(?:lor)?|parave|pul(?:un)?|пул)(?!\p{L})/iu;
const OF_MONEY_AHEAD = /(?<!\p{L})(?:pinigų|naudas|raha|pul(?:un)?)\s$/iu;
/** A card, as the words for "on your card" name it: "kartınızda", "на картці", "kwenye kadi yako". */
const OF_A_CARD = /k[aå]r[tc]|card|cart|kaard|kort|карт|κ[άα]ρτ|tar[jh]et|targe|kadi|(?<!\p{L})(?:kad|kat|thẻ)(?!\p{L})|بطاق|[کك]ار[تڈ]|כרטיס|कार्ड|কার্ড|කාඩ්|அட்டை|கார்டு|บัตร|ບັດ|កាត|ကတ်|ကဒ်|卡|カード|카드|ბარათ|քարտ|ካርድ/iu;
/** "your", in the words for "to your account". */
const YOURS_SAID = /(?<!\p{L})(?:your|ur|my|tu|su|tus|sus|votre|ton|mon|seu|sua|teu|tua|tuo|suo|vostr[oa]|ihr\p{L}*|dein\p{L}*|uw|je|jouw|din|ditt|twoj\p{L}*|pa[ńn]stwa|va[šs]\p{L}*|tvoj\p{L}*|tvůj|ваш\p{L}*|тво\p{L}*|σας|σου|juaj|tuaj|teie|sinu|j[ūu]s\p{L}*|tav\p{L}*|þín\p{L}*|kamu|anda|akaunmu|rekeningmu|\p{L}+[ıi]n[ıi]z(?:a|dan)?)(?!\p{L})/iu;
/** "на Ивана Трајкова", " Anny Nowak", " de JUAN PÉREZ": two capitals in a row right behind the word for an account. */
const NAMED_OWNER = /^\s+(?:(?:на|од|of|de|del|della|di|do|da|von|van|lui|pan[ai]?|pan[íi]|των|του|της)\s+){0,2}(?!(?:Bank|Banka|Banco|Banca|Banque|Банк|Банка)(?!\p{L}))\p{Lu}[\p{L}\p{M}'’-]+\s+\p{Lu}[\p{L}\p{M}'’.-]*(?![\p{L}\d])/u;
/** Where a shop's own words stand. `status`: whether words that say how the payment stands are the shop's too; `from`: where the word that leads to it starts. */
interface ShopWords { start: number; end: number; status?: boolean; from?: number }
/** A word a receipt prints over its figures. Alone beside the amount it is that label, not the petrol station. */
/** RESERVED is a fashion chain; "Reserved €50.00" and "€50.00 RESERVED at SHELL" are holds. */
const isHeldNotShop = (text: string, rest: string): boolean => /^reserved$/iu.test(text) && (text !== 'RESERVED' || /^\s+\p{Ll}/u.test(rest));
const A_LABEL = /^(?:total|totaal|totale|gesamt|summe|suma|summa|sum|balance|amount|extra|plus|bonus|tax|fee|net|netto)$/iu;
/**
 * A price, or a word for money, inside a shop's name: "1 EURO SHOP", "TUTTO A 1 EURO", "5 DOLLAR STORE", "GOLDEN DOLLAR 1234",
 * "10元店". Only beside another figure, which is then the amount.
 */
const PRICED_NAME = new RegExp([
  String.raw`(?<![\p{L}\d.,])(?:\p{Lu}[\p{Lu}&'’]+\s){0,2}(?:RS\.?\s?|R)?\d{1,3}\s?(?:EUROS?|DOLLARS?|POUNDS?|KR|KRONER|CENTS?|RAND)?\s(?:SHOPS?|STORES?|MARKE?T|MART|BUTI\p{Lu}+|LADEN|BOUTIQUE|TIENDA|LOJA|NEGOZIO|SKLEP|ONLY|OUTLET|BAZA?AR)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:TUTTO|TODO|TOUT|TUDO|ALLES|ALL|EVERYTHING)\s(?:A|À|FOR|FÜR|POR|AT)\s\d{1,3}\s?(?:EUROS?|DOLLARS?|POUNDS?|PESOS|REAIS|KR)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:\p{Lu}[\p{Lu}&'’]+\s){1,2}DOLLAR(?:\s#?\d{1,5})?(?![\p{L}\d]|[.,]\d)`,
  String.raw`(?<!\d)\d{1,3}元(?:商?店|超市)|ทุกอย่าง\s?\d{1,3}\s?บาท`,
].join('|'), 'gu');
/**
 * The words that are a shop's own name and say nothing about the payment: the title of a phone wallet's tap, and a business the
 * app knows where a shop stands ("chez NEW BALANCE", "£4.50 at Card Factory", "Pret A Manger £4.35", "TOTAL SANDTON").
 */
const shopWords = (source: string, marks: readonly WorldMark[], figures: readonly WorldFigure[], { lead = 0, wallet, brand }: WorldReadContext): ShopWords[] => {
  const zones: ShopWords[] = [];
  const mixed = (source.match(/\p{Ll}|\p{Lo}/gu) ?? []).length >= 8;
  const marked = (from: number, to: number): boolean => marks.some((mark) => mark.start < to && mark.end > from);
  const title = source.slice(0, lead);
  if (wallet && lead && marked(0, lead)) {
    const strange = [...title.matchAll(/[\p{L}\p{M}\d&'’.-]+/gu)].some((word) => /\p{L}{2}/u.test(word[0]) && !marked(word.index, word.index + word[0].length));
    // "Reserved" and "The Offer Shop" are shops; "Payment declined" and "Refund from Costa" tell what happened.
    zones.push({ start: 0, end: lead, ...(brand?.(title.trim()) ? { status: true } : strange ? {} : { status: false }) });
    return zones;
  }
  for (const priced of source.matchAll(PRICED_NAME)) {
    const end = priced.index + priced[0].length; let start = priced.index;
    // "VISA PURCHASE GOLDEN DOLLAR 1234": the bank's words before the name stay the bank's.
    for (let word = /^\S+\s/u.exec(source.slice(start, end)); word && marked(start, start + word[0].trimEnd().length) && !/^\d/.test(word[0]); word = /^\S+\s/u.exec(source.slice(start, end))) start += word[0].length;
    if (figures.some((figure) => figure.unit !== null && figure.start < end && figure.end > start) && figures.some((figure) => figure.unit !== null && (figure.start >= end || figure.end <= start))) zones.push({ start, end });
  }
  if (!brand) return zones;
  // "Pret A Manger", "Transport for London": words that would end the name anywhere else.
  const broken = (text: string): boolean => /\s(?:\p{L}|\p{Ll}{2,4})(?=\s)/u.test(text) || A_LABEL.test(/^\S+/u.exec(text)?.[0] ?? '');
  // "FAMILY DOLLAR 1234": the word for money is the shop's.
  const holdsMoney = (from: number, to: number): boolean => figures.some((figure) => figure.start < to && figure.end > from);
  const named = (from: number, only = false, cue = from): void => {
    const run = /^[\s"'“«:：,]*(?=[\p{Lu}\p{Lo}\d!])[\p{L}\p{M}\d&'’.+!-]+(?:[ \u00a0]+[\p{L}\p{M}\d&'’.+!-]+){0,4}/u.exec(source.slice(from, from + 80));
    // "19:22 CU", "$18.60 F45": two letters, or a letter among digits, are a name only where the app knows it.
    if (!run || (only && !(marked(from, from + run[0].length) || broken(run[0].trimStart()) || holdsMoney(from, from + run[0].length) || /^[\s"'“«:：]*(?:\p{L}{2}|[\p{L}&]*\d[\p{L}\d&]*)(?![\p{L}\d])/u.test(run[0])))) return;
    for (const word of run[0].matchAll(/[\p{L}\p{M}\d&'’.+!-]+/gu)) {
      const start = from + run[0].search(/[\p{L}\p{M}\d]/u); const end = from + word.index + word[0].replace(/[.!'’-]+$/u, '').length; const text = source.slice(start, end);
      if (!/\p{L}/u.test(text) || (only && isHeldNotShop(text, source.slice(end, end + 4))) || (only && A_LABEL.test(text) && !/^\s\p{Lu}{3}/u.test(source.slice(end, end + 4))) || !brand(text)) continue;
      // "at Free Mobile", "bei Depot": the shortest known name; what follows it is read as always.
      zones.push({ start, end, status: true, from: cue });
      return;
    }
  };
  const cued = new Set<number>();
  for (const mark of marks) if ('mo'.includes(mark.meaning) && !cued.has(mark.end) && /^\s?[:：]?\s/.test(source.slice(mark.end, mark.end + 3))) { cued.add(mark.end); named(mark.end, false, mark.start); }
  for (const figure of figures) if (figure.unit !== null) {
    named(figure.end, true);
    // "Покупка 450 ₽ БОНУС МАРКЕТ карта *1234": between the amount and the card stands the shop.
    const run = mixed ? /^[\s,;:–-]*((?:\p{Lu}[\p{Lu}\p{M}\d&'’.*/-]*[ \u00a0]+){1,5})(?=(\p{L}{3,12})\.?\s?[*•●xX.#]{0,6}\s?\d{4}(?!\d))/u.exec(source.slice(figure.end, figure.end + 90)) : null;
    if (!run) continue;
    const start = figure.end + run[0].length - run[1].length; const end = figure.end + run[0].trimEnd().length;
    if (marks.some((mark) => 'CN'.includes(mark.meaning) && mark.start === figure.end + run[0].length) && marked(start, end) && !zones.some((zone) => zone.start < end && zone.end > start)) zones.push({ start, end });
  }
  // "Pur, 12/10/26 TOTAL SANDTON, R-650.00": behind the day, in a statement's line.
  for (const day of source.matchAll(/(?<!\d)\d{1,2}(?:[/.-]\d{1,2}[/.-]\d{2,4}|:\d{2}(?::\d{2})?)(?!\d)/g)) named(day.index + day[0].length, true);
  const first = figures.find((figure) => figure.unit !== null);
  const opening = lead ? title : first ? source.slice(0, first.start) : '';
  const start = opening.search(/[\p{L}\d]/u); const text = opening.slice(Math.max(0, start)).trimEnd();
  if (start >= 0 && text.length <= 40 && !/[:：]$/.test(text) && !(!lead && A_LABEL.test(text)) && !isHeldNotShop(text, lead ? '' : ' a') && brand(text)) zones.push({ start, end: start + text.length, status: true });
  return zones;
};
/** "Hotel de la Paix", "Airbnb  *Deposit": the star of a card line belongs to the name. */
const PROPER_RUN = /^\s+\p{Lu}[\p{L}\p{M}\d&'’.*-]*(?:[ \u00a0]+(?:(?:de|du|des|la|le|les|di|da|do|dos|del|della|al|el|y|e|et|and|und|of|the|&|van|von|der|den|for)[ \u00a0]){0,3}\*?\p{Lu}[\p{L}\p{M}\d&'’.*-]*)+/u;
const BANKS_CHARGE = /^(?:CHRGS?|CHGS?|CHARGES|COMMN|AMB\s?CH\p{L}*|MAB\s?CH\p{L}*)$/u;
const outsideNames = (source: string, marks: readonly WorldMark[], titleEnd = 0): WorldMark[] => {
  const labels = labelsIn(source, marks);
  const mixed = (source.match(/\p{Ll}|\p{Lo}/gu) ?? []).length >= 8;
  const zones: [from: number, to: number, cue: Meaning][] = [];
  const shopRuns: [number, number][] = [];
  for (const mark of marks) {
    if (!'mgo'.includes(mark.meaning)) continue;
    if (labels.includes(mark)) {
      // "Payment to: Harbour Water" is the title, and "RM64.00 has been deducted …" the text below it.
      const line = mark.start < titleEnd ? titleEnd : source.indexOf('\n', mark.end);
      zones.push([mark.end + 1, Math.min(line < 0 ? source.length : line, labels.find((other) => other.start > mark.end)?.start ?? source.length), mark.meaning]);
    } else if (mixed) {
      const run = /^\s+(?:\*?[\p{Lu}\d][\p{Lu}\p{M}\d&'’.*/-]*(?:[ \u00a0]+|$|(?=[,;\n])))+/u.exec(source.slice(mark.end, mark.end + 60));
      if (run) zones.push([mark.end, mark.end + run[0].length, mark.meaning]);
      if (run && mark.meaning === 'm') shopRuns.push([mark.end, mark.end + run[0].length]);
      // "chez Café de la Place", "at The Deposit Cafe": several capitals in a row, and one of the words is nobody's but the shop's.
      const proper = mark.meaning === 'm' ? PROPER_RUN.exec(source.slice(mark.end, mark.end + 60)) : null;
      // "You sent $50.00 to Bill Kroger": a first name that is also a bank's word.
      const person = mark.meaning === 'm' ? null : PROPER_RUN.exec(source.slice(mark.end, mark.end + 60));
      if (person && !run) {
        const [first, second] = [...person[0].matchAll(/\p{Lu}[\p{L}\p{M}'’.-]*/gu)].map((word) => marks.some((other) => other.start < mark.end + word.index + word[0].length && other.end > mark.end + word.index));
        if (first && !second) zones.push([mark.end, mark.end + person[0].search(/\p{Lu}\S*\s/u) + /\p{Lu}\S*/u.exec(person[0])![0].length, mark.meaning]);
      }
      if (proper && !run && [...proper[0].matchAll(/\p{Lu}[\p{L}\p{M}'’.-]*/gu)].some((word) => !marks.some((other) => other.start < mark.end + word.index + word[0].length && other.end > mark.end + word.index))) zones.push([mark.end, mark.end + proper[0].length, mark.meaning]);
    }
  }
  // "ref DEPOSIT", "ref "dinner"": what the sender typed, in capitals or quotes.
  const quoted = [...source.matchAll(TYPED), ...source.matchAll(QUOTED_LAST)].map((match): [number, number] => [match.index! + match[0].lastIndexOf(match[1]), match.index! + match[0].lastIndexOf(match[1]) + match[1].length]);
  const typed = quoted.concat(typedFields(source, labels, titleEnd).map(({ from, to }): [number, number] => [from, to]));
  const inTyped = (mark: WorldMark): boolean => typed.some(([from, to]) => mark.start >= from && mark.end <= to);
  // "Przelew do ANNA NOWAK, tyt. czynsz", "Zpráva příjemci: nájem garáž": what the reader wrote to go with it, where "Desc: ELECTRICITY BILL" is the bank's own line.
  const toThem = typedFields(source, labels, titleEnd).filter(({ at }) => TO_THE_OTHER.test(source.slice(at, at + 24))).map(({ from, to }): [number, number] => [from, to]).concat(quoted);
  // "ORLOGO: 310,000.00MNT … UTGA: zeel butsaalt", "You sent $20 to Ana. Note: refund for dinner": nor does it undo a transfer that is told outside of it.
  const aside = marks.some((mark) => ('chiq'.includes(mark.meaning) || (mark.meaning === TRANSFER && marks.some((other) => 'dj'.includes(other.meaning) && !inTyped(other)))) && !inTyped(mark)) ? 'bvflr' : 'bvfl';
  const written = (mark: WorldMark): boolean => aside.includes(mark.meaning) && toThem.some(([from, to]) => mark.start >= from && mark.end <= to);
  // "Priliv … Svrha: faktura 88/26": what the money that came in was sent for is no bill of the reader's.
  const typedKinds = marks.some((mark) => 'chiq'.includes(mark.meaning) && !inTyped(mark)) ? 'bvfl' : '';
  // "at EL CORTE INGLES", "presso DA MARIO", "at TOTAL SANDTON": a small word or a label with more of the name behind it.
  const led = (mark: WorldMark): boolean => /^[mgoeSJf]$/.test(mark.meaning) && mark.meaning !== 'C' && source.slice(mark.start, mark.end) === source.slice(mark.start, mark.end).toUpperCase() &&
    /^[ \u00a0]\p{Lu}{2}/u.test(source.slice(mark.end, mark.end + 3)) && !marks.some((other) => 'CNBALRab'.includes(other.meaning) && other.start === mark.end + 1) && shopRuns.some(([from, to]) => mark.start >= from && mark.end <= to);
  // "Miejsce: Kawiarnia Pod Lipą": "under", with a capital, in the middle of a name.
  const inName = (mark: WorldMark): boolean => mark.meaning === THRESHOLD && /\p{Lu}/u.test(source[mark.start]) && zones.some(([from, to]) => mark.start >= from && mark.end <= to && /\p{L}/u.test(source.slice(from, mark.start)));
  // "Info: AMB CHRG INCL GST", "towards SMS CHGS QTR SEP": how a bank shortens its own charges, and no part of anybody's name.
  const shortened = (mark: WorldMark): boolean => mark.meaning === FEE && BANKS_CHARGE.test(source.slice(mark.start, mark.end));
  return marks.filter((mark) => shortened(mark) || (!led(mark) && !inName(mark) && !written(mark) && !(((IN_NAMES + 'LBA').replace(/[rs]/g, '') + typedKinds).includes(mark.meaning) && inTyped(mark)))).flatMap((mark) => {
    if (shortened(mark)) return [mark];
    // "Online Purchase … At: RELOAD CAFE", "with THE TRANSFER STATION": a word of the shop's name moves no money between accounts.
    if ([TRANSFER, TOPUP, SENDING, NEUTRAL].includes(mark.meaning)) {
      const name = zones.find(([from, to, cue]) => cue !== 'g' && mark.start >= from && mark.start < to);
      return name && (/\p{L}/u.test(source.slice(name[0], mark.start)) || marks.some((other) => 'pn'.includes(other.meaning) && !zones.some(([from, to]) => other.start >= from && other.start < to))) ? [] : [mark];
    }
    // "with CARE CREDIT on Oct 11": the words "credit on" begin in the name and end behind it. "on 10/10/2026. POS purchase": no name.
    const zone = (IN_NAMES + BILL).includes(mark.meaning) ? zones.find(([from, to]) =>
      mark.start >= from && (mark.end <= to || (mark.start < to && /\p{L}/u.test(source.slice(from, mark.start))))) : undefined;
    // "To: ****4444 Status: Initiated": with its own label it is a field, and no part of the name.
    if (!zone || /[:：]/u.test(source.slice(mark.start, mark.end))) return [mark];
    // "Purchase Refund Amount: 7.89 SAR At: REFUND STORE": the alert has said it itself.
    if (mark.meaning === REFUND && marks.some((other) => other.meaning === REFUND && !zones.some(([from, to]) => other.start >= from && other.end <= to))) return [];
    return UNDOING.includes(mark.meaning) || (DELAYING.includes(mark.meaning) && !/[\p{L}\d]/u.test(source.slice(mark.end, zone[1]))) ? [{ ...mark, meaning: DOUBTED }] : [];
  });
};

/* ── clauses ────────────────────────────────────────────────────────────── */

/** "The money of an unsuccessful transaction, AED 64.00, was credited to your account": the money of a payment that failed is back. */
const FAILED_AND_BACK = /(?<!\p{L})(?:unsuccessful|failed|declined|cancell?ed|reversed)\s+(?:\p{L}+\s+){0,2}(?:transaction|purchase|payment|withdrawal|transfer|txn)(?!\p{L})(?:[^.!?\n]|\.(?=\d))*?(?<!\p{L})(?:credited|refunded|returned)\s+(?:back\s+)?(?:to|into|in)\s+your(?!\p{L})/iu;
/** "A charge or hold for $85.82 on June 23 was placed on your …". */
const CHARGE_OR_HOLD = /(?<!\p{L})cha?rge\s+or\s+hold\s+(?:for|of)(?!\p{L})(?:[^.!?\n]|\.(?=\d))*?\swas\s+placed\s+on\s+your(?!\p{L})/iu;
/** "Recharged 100.0 LE to the balance of 010…", "recharged … for the number …": somebody's telephone. */
const RECHARGED_A_LINE = /(?<!\p{L})recharged(?!\p{L})(?:[^.;!?\n]|\.(?=\d))*?\s(?:to|for)\s+(?:the\s+)?(?:balance\s+of|(?:mobile\s+|phone\s+)?(?:line|number|mobile))(?!\p{L})/iu;
/** "64.0 L.E recharged to your mobile balance": the telephone's credit, whatever stands behind "your". */
const TO_A_LINE = /(?<!\p{L})(?:to|for|into)\s+(?:your|the|ur)\s+(?:mobile|phone|airtime|sim|line)\s+(?:balance|credit|number|account|line|no\.?)(?!\p{L})/iu;
/** "… est non abouti. Nous vous confirmons la restitution du montant net débité: 25000 FCFA": what leads to the sum, once another sentence said that it had failed. */
const GIVES_SUM_BACK = /(?<!\p{L})(?:restitution|remboursement|reversal|refund|return|restituci[óo]n|devoluci[óo]n|reembolso|reintegro|estorno|restitui[çc][ãa]o|devolu[çc][ãa]o|rimborso|restituzione|r[üu]ckerstattung|erstattung|terugbetaling|zwrot|возврат)\s+(?:(?:of|du|de|del|do|da|des|der|van|dell['’]|della|vom)\s*)?(?:(?:the|la|het|votre|vos|your|full|entire|total|net|volledige)\s+)*(?:amount|sum|montant|somme|monto|importe|valor|importo|somma|betrags?|bedrag|kwot\p{L}+|суммы|средств|money|funds)(?!\p{L})[^\d\n.!?]{0,40}$/iu;
const BEEN_REVERSED = /\b(?:has|have)\s+been\s+(?:reversed|refunded|returned)\b(?!\s+(?:to|by)\s)/iu;
/**
 * "for the cancelled Shopee order", "after a cancelled trip", "da viagem cancelada", "заказ отменён": what was called off, and why the money
 * came back. The words are what a shop, a ride or an airline sells, never the refund itself.
 */
const SOLD = new RegExp(String.raw`(?<!\p{L})(?:orders?|trips?|rides?|bookings?|reservations?|flights?|tickets?|journeys?|deliver(?:y|ies)|items?|stays?|tours?|subscriptions?|memberships?|appointments?|purchases?|` +
  String.raw`compras?|kompra|pedidos?|viajes?|reservas?|vuelos?|entradas?|billetes?|boletos?|encargos?|suscripci[oó]n(?:es)?|encomendas?|viage(?:m|ns)|corridas?|voos?|bilhetes?|assinaturas?|comandes?|viatges?|` +
  String.raw`achats?|commandes?|courses?|trajets?|r[ée]servations?|vols?|billets?|voyages?|abonnements?|einkauf\p{L}*|k[äa]uf\p{L}*|bestellung(?:en)?|fahrt(?:en)?|buchung(?:en)?|fl(?:ug|üge)|tickets?|reisen?|reservierung(?:en)?|abos?|acquist[oi]|ordin[ei]|cors[ae]|viagg[io]{1,2}|prenotazion[ei]|vol[oi]|bigliett[io]|spedizion[ei]|` +
  String.raw`aankoop|aankopen|bestelling(?:en)?|ritt?(?:en)?|boeking(?:en)?|vlucht(?:en)?|reis|rit|vliegtuigticket|comand[aă]|comenzi|curs[aă]|rezerv[aă]r\p{L}*|zbor\p{L}*|bilet\p{L}*|zakup\p{L}*|n[aá]kup\p{L}*|achizi[țţt]i\p{L}*|cump[aă]r[aă]tur\p{L}*|zam[oó]wieni\p{L}*|przejazd\p{L}*|rezerwacj\p{L}*|lot(?:u|em)?|objedn[aá]vk\p{L}*|objednávk\p{L}*|j[ií]zd\p{L}*|rezervac\p{L}*|let(?:u|em)?|` +
  String.raw`vásárlás\p{L}*|kupovin\p{L}*|куповин\p{L}*|покупк\p{L}*|покупок|купівл\p{L}*|куплів\p{L}*|rendelés\p{L}*|foglalás\p{L}*|utazás\p{L}*|járat\p{L}*|jegy\p{L}*|narud[zž]b\p{L}*|vo[zž]nj\p{L}*|naro[cč]il\p{L}*|пор[ъ]?[уа]?чк\p{L}*|нарач\p{L}*|наруџб\p{L}*|поруџб\p{L}*|вожњ\p{L}*|заказ\p{L}*|поездк\p{L}*|брон\p{L}*|рейс\p{L}*|билет\p{L}*|замовлен\p{L}*|поїздк\p{L}*|квит\p{L}*|` +
  String.raw`αγορ[άάα]\p{L}*|al[ıi][sş]veri[sş]\p{L}*|k[öø][pb](?:et)?|kj[øo]p(?:et)?|ostos\p{L}*|osto(?:n|a|si)?|kaup\p{L}*|pirkum\p{L}*|pirkin\p{L}*|pirkim\p{L}*|kupnj\p{L}*|kupn[jie]\p{L}*|παραγγελ\p{L}*|κράτησ\p{L}*|διαδρομ\p{L}*|πτήσ\p{L}*|sipari[sş]\p{L}*|yolculu\p{L}*|rezervasyon\p{L}*|u[cç]u[sş]\p{L}*|sifari[sş]\p{L}*|buyurtma\p{L}*|best[ae]llning\p{L}*|bestilling\p{L}*|ordre\p{L}*|bokning\p{L}*|booking\p{L}*|tilaus\p{L}*|varau[ks]\p{L}*|tellimus\p{L}*|broneering\p{L}*|pas[uū]t[iī]jum\p{L}*|u[zž]sakym\p{L}*|` +
  String.raw`pembelian|belian|pesanan|perjalanan|tempahan|penerbangan|tiket|đơn|chuyến|vé|agizo|safari|porosi\p{L}*|kòmand|pònta[zž])(?!\p{L})|(?<![\u0620-\u064a])(?:ال)?(?:طلب|شراء|مشتريات|رحل[ةه]|حجز|تذكر[ةه]|طلبي[ةه])(?:ك|كم)?(?![\u0620-\u064a])|רכיש\p{L}*|קני[יה]\p{L}*|הזמנ\p{L}*|נסיע\p{L}*|טיס\p{L}*|سفارش|سفر|رزرو|بلیت|آرڈر|بکنگ|رائیڈ|ٹکٹ|خریداری|ऑर्डर|अर्डर|बुकिंग|यात्रा|टिकट|तिकीट|तिकिट|टिकेट|फ्लाइट|उड़ान|उडान|सफर|सफ़र|राइड|खरीद|ख़रीद|টিকিট|টিকেট|অর্ডার|বুকিং|ফ্লাইট|যাত্রা|রাইড|কেনাকাটা|ஆர்டர்|பயண|டிக்கெட்|முன்பதிவு|சவாரி|விமான|ගමන|ඇණවුම|ටිකට්|වෙන්කිරීම|ගුවන්|ප්‍රවේශ|టికెట్|ఆర్డర్|బుకింగ్|ప్రయాణ|ಟಿಕೆಟ್|ಆರ್ಡರ್|ಬುಕಿಂಗ್|ടിക്കറ്റ്|ഓർഡർ|ബുക്കിംഗ്|ટિકિટ|ઓર્ડર|બુકિંગ|ਟਿਕਟ|ਆਰਡਰ|ਬੁਕਿੰਗ|คำสั่งซื้อ|ออเดอร์|การจอง|เที่ยว|消费|消費|购买|購買|购物|購物|订单|訂單|行程|预订|預訂|机票|機票|注文|予約|購入|ご利用|주문|예약|여행|구매|결제|คำสั่งซื้อ|การซื้อ|ຄຳສັ່ງຊື້|ຄໍາສັ່ງຊື້|ລາຍການຊື້|ການຊື້|ການຈອງ|ការបញ្ជាទិញ|ការកុម្ម៉ង់|ការទិញ|ការកក់|សំបុត្រ|အော်ဒါ|ဝယ်ယူမှု|ဘွတ်ကင်|လက်မှတ်|ခရီးစဉ်|ትኬት|ጉዞ|ትዕዛዝ|ትእዛዝ|ግዢ|(?<!\p{L})(?:iib\p{L}*|dalab\p{L}*|tigidh\p{L}*|tiketi|itike|komande|urugendo|tapakila|baiko|bestelling\p{L}*|kaartjies?)(?!\p{L})|` +
  String.raw`(?<!\p{L})(?:bili|binili|pagbili|byahe|biyahe|kompra|enkomenda|rezerva|biajen|viajen|mua\s+h[àa]ng)(?!\p{L})`, 'iu');
/** "Apenas el vendedor confirme la devolución, te reintegramos …", "Sobald der Händler …", "عندما يؤكد …": what is told comes after something that has not happened. */
const AS_SOON_AS = new RegExp(String.raw`^[^\p{L}\d]*(?:(?:as\s+soon\s+as|(?:once|when)\s+(?:we|the|your?|it|they|this|approved|confirmed|completed|processed)|apenas|en\s+cuanto|tan\s+pronto|una\s+vez\s+que|cuando|logo\s+que|assim\s+que|t[ãa]o\s+logo|uma\s+vez\s+que|quando|quan|tan\s+bon\s+punt|d[èe]s\s+que|aussit[ôo]t\s+que|une\s+fois\s+que|lorsque|quand|sobald|wenn|sowie|(?:non\s+)?appena|una\s+volta\s+che|zodra|wanneer|sodra|(?:de\s+)?[iî]ndat[aă]|c[aâ]nd|imediat\s+ce|gdy|kiedy|jak\s+tylko|až|jakmile|akon[aá]hle|ke[dď]|amint|[cč]im|kad|kada|ko|takoj\s+ko|как\s+только|когда|щойно|як\s+тільки|коли|щом|когато|чим|кад(?:а)?|штом|кога|калі|μόλις|όταν|sapo|kur|så\s+(?:fort|snart)|n[äå]r|um\s+leið\s+og|þegar|heti\s+kun|kun|niipea\s+kui|kui|tikl[iī]dz|kai\s+tik|kai|setelah|begitu|ketika|apabila|selepas|sebaik(?:\s+sahaja)?|ngay\s+khi|(?:sau\s+)?khi|kapag|sa\s+oras\s+na|pindi|mara\s+tu|wakati|rehefa|lè|bainhira)(?!\p{L})|ពេល(?=ហាង|យើង|អ្នកលក់)|នៅពេល|បន្ទាប់ពី(?=ហាង|យើង|អ្នកលក់)|(?:ເມື່ອ|ຫຼັງຈາກ|ຫລັງຈາກ)(?=ຮ້ານ|ພວກເຮົາ|ໄດ້ຮັບ|ຜູ້|ທະນາຄານ)|[\p{Script=Myanmar}\s\d]{1,90}(?:သည်နှင့်|ပြီးလျှင်|ပြီးပါက|သည့်အခါ|ပြီးနောက်)|(?:عندما|حالما|بمجرد|فور|بعد\s+[أا]ن|حين(?:ما)?|لما)(?![\u0620-\u064a])|(?:כאשר|ברגע\s+ש|לאחר\s+ש|כש|מיד\s+(?:לאחר|כש))|(?:به\s+محض|وقتی|هنگامی|پس\s+از|زمانی)(?!\p{L})|(?:جیسے\s+ہی|جب)(?!\p{L})|जैसे\s+ही|जब|যখন|যেই|ทันทีที่|เมื่อ(?=ร้าน|เรา|ได้รับ|ผู้|ธนาคาร)|หลังจาก(?=ร้าน|เรา|ได้รับ|ผู้)|一旦|待(?=商|对|對|银|銀)|等(?=商|对|對|银|銀))`, 'iu');
/** Short words that say "when" in one language and something else in the next: "kad" is "when" in Zagreb and a card in Kuala Lumpur, "Ko" a title in Yangon. */
const WHEN_ONLY_IN: readonly (readonly [RegExp, RegExp])[] = [[/^(?:kad|kada|кад|када)$/iu, /^(?:HR|BA|RS|ME|XK|LV|LT)$/], [/^ko$/iu, /^(?:SI|IT|AT|HU|LV)$/], [/^kur$/iu, /^(?:AL|XK|MK|ME|LT|LV)$/], [/^kai$/iu, /^LT$/], [/^kui$/iu, /^EE$/], [/^kun$/iu, /^(?:FI|AX|SE|EE)$/], [/^quan$/iu, /^(?:ES|AD|FR)$/], [/^jak$/iu, /^(?:PL|CZ|SK)$/], [/^khi$/iu, /^VN$/], [/^begitu$/iu, /^(?:ID|MY|BN|SG)$/]];
/** "Du får tillbaka 120 kr så fort butiken har godkänt returen": the condition behind the sum. Only words that mean nothing else. */
const ONLY_THEN = /(?<!\p{L})(?:as\s+soon\s+as|en\s+cuanto|tan\s+pronto(?:\s+como)?|assim\s+que|logo\s+que|t[ãa]o\s+logo|tan\s+bon\s+punt|d[èe]s\s+que|aussit[ôo]t\s+que|sobald|non\s+appena|zodra|s[åa]\s+(?:fort|snart)|(?:gdy|jak)\s+tylko|jakmile|akon[aá]hle|takoj\s+ko|как\s+только|як\s+тільки|щойно|веднага\s+щом|heti\s+kun|niipea\s+kui|tikl[iī]dz|kai\s+tik|imediat\s+ce|de\s+[iî]ndat[aă]\s+ce|ngay\s+(?:sau\s+)?khi|sa\s+oras\s+na|mara\s+tu(?:\s+\p{L}+)?|um\s+leið\s+og)(?!\p{L})|(?<!\p{L})(?:بمجرد|حالما)(?!\p{L})|ทันทีที่/iu;
const tellsWhen = (text: string, country: string | null): boolean => {
  const word = AS_SOON_AS.exec(text)?.[0].replace(/^[^\p{L}]+/u, '');
  if (!word) return false;
  const there = WHEN_ONLY_IN.find(([said]) => said.test(word))?.[1];
  return !there || !country || there.test(country);
};
/** "Cancelled", "storniert", "отменена": the shop or the reader took the payment back. No word for one that was refused. */
/** "Reverted", "rückgängig gemacht", "stornato", "cofnięta": undone by the shop or the card's network, after it had been taken. */
const LET_GO = /revert|revers|r[üu]ckg[äa]ngig|storn|estorn|extorn|сторн|cofni[ęe]|teruggedraaid|tilbakef[øo]r|tilbagef[øo]r|[åa]terf[öo]r|contrepass/iu;
/** "Du hast deine Zahlung … storniert", "You reversed your payment": the reader did it, and as a rule before anything was taken. */
const CALLED_IT_OFF = /(?<!\p{L})(?:du\s+hast|hast\s+du|sie\s+haben|haben\s+sie|vous\s+avez|tu\s+as|(?:je|jij|u)\s+hebt|u\s+heeft|(?:du|ni)\s+har|you(?:['’]ve|\s+have)?\s+(?:(?:just|now|successfully)\s+)?re(?:ver|vok)|has\s+(?:revertid|estornad|extornad|anulad)|hai\s+(?:appena\s+)?(?:stornat|annullat)|voc[êe]\s+(?:estorn|cancel|revert))/iu;
/** "We returned a ¤ payment to DUKE ENERGY", "We've returned your ¤ direct debit to …": sent back unpaid, whoever has the money now. */
const RETURNED_UNPAID = /(?<!\p{L})we(?:['’]ve|\s+have)?\s+(?:just\s+)?(?:returned|sent\s+back|rejected|bounced)\s+(?:(?:an?|your|the|this)\s+)?(?:¤\s+)?(?:(?:ach|online|automatic|bill|card|direct)\s+)?(?:debit|payment|withdrawal|check|cheque|transaction|item|standing\s+order)(?:\s+(?:of|for)\s+¤)?(?:\s+(?:to|for|from|by)\s+(?!your(?!\p{L}))|\s+unpaid)/iu;
/** "Transfer of ¤ to account ending 9876 is complete", "Überweisung … auf Konto *9876 ausgeführt": what the one who sent it is told, and the digits are another's. */
const TO_OTHER_DIGITS = /(?<!\p{L})(?:to|into|auf|naar|til|till|на|na)\s+(?:(?:the|das|dem|een|et|ett)\s+)?(?:account|acct|acc|a\/c|konto|rekening|сч[её]т|рахунок|rachunek)(?!\p{L})/iu;
/** "Was", "wurde", "a été", "è stata", "została": the helping verb before the word for what was done. */
const HELPING = /(?<!\p{L})(?:was|were|(?:has|have)\s+been|got|wurden?|worden|a\s+[ée]t[ée]|ont\s+[ée]t[ée]|(?:ha|han)\s+sido|fue(?:ron)?|(?:[èe]['’]?|sono)\s+stat[oaie]|foi|foram|zosta[łl][aoy]?|werd(?:en)?|blev|ble|blei|byl[aoy]?|bol[aoi]?|je\s+bil[aoi]?|bil[aoi]?\s+je|su\s+bil[aeio]|(?:a|au)\s+fost)\s+(?:(?:now|just|already|also|then|later|jetzt|heute|soeben|leider|ya|gi[àa]|d[ée]j[àa]|j[áa])\s+)?(\p{Ll}[\p{L}\p{M}'’-]{4,})(?![\p{L}\p{M}])/gu;
const A_CARDS = /(?<!\p{L})(?:card|carte?|carta|tarjeta|cart[ãa]o|cardul|kart\p{L}{0,4}|kort\p{L}{0,3}|kaart|pas)(?!\p{L})|kart(?:en)?(?:zahlung|umsatz|betaling)|kaartbetaling|kort(?:betaling|k[öo]p)|карт|κάρτ|بطاق|כרטיס|カード|카드|卡/iu;
const PAYMENT_OR_TRANSFER = /payment|purchase|transaction|transfer|txn|withdrawal|pago|compra|transacci|operaci|transferen|pagament|transa[çc]|opera[çc]|pix|acquist|transazion|operazion|bonific|paiement|achat|virement|op[ée]ration|zahlung|kauf|[üu]berweis|betaling|aankoop|overboeking|transacti|p[łl]atno|przelew|transakc|platb|p[řr]evod|fizet|utal[áa]s|tranzac|plat[aă]|betalning|[öo]verf[öo]ring|overf[øo]r|maksu|siirto|оплат|плат[её]ж|платіж|перевод|переказ|операц|πληρωμ|συναλλαγ|μεταφορ|[öo]deme|i[şs]lem|havale|pembayaran|transaksi|bayaran|pemindahan|thanh\s+to[áa]n|giao\s+d[ịi]ch|chuy[ểe]n|malipo|muamala|دفع|شراء|عملي|معامل|تحويل|حوال|תשלום|עסקה|העברה|支付|付款|交易|转账|轉帳|支払|決済|振込|결제|이체|거래|ชำระ|จ่าย|โอน|รายการ|भुगतान|लेनदेन|ট্রান্স|লেনদেন|পেমেন্ট/iu;
/** "The amount has been refunded to your account", "El dinero fue devuelto a tu cuenta": told as done. */
const SUM_IS_BACK = new RegExp([
  String.raw`(?<!\p{L})(?:(?:the|your|full|entire|same|total)\s+)*(?:amount|money|funds?|sum|refund|payment|it|and|[A-Z]{3}\s?[\d.,]+|\p{Sc}\s?[\d.,]+)\s+(?:(?:has|have)\s+been|was|were|is)?\s*(?:successfully\s+|now\s+|already\s+)?(?:credited|returned|refunded|reversed|restored|put\s+back|sent\s+back)(?:\s+back)?\s+(?:in)?to\s+(?:(?:your|ur|the|same)\s+)?(?:[\p{L}\p{Nd}&.'’-]+\s+){0,3}?(?:account|a\/c|acct?|card|wallet|balance)(?!\p{L})`,
  String.raw`(?<!\p{L})we(?:['’]ve|\s+have)?\s+(?:credited|returned|refunded|reversed|put|sent)\s+(?:back\s+)?(?:the|your|this)\s+(?:[\p{L}]+\s+)?(?:amount|money|funds?|payment)\s+(?:back\s+)?(?:in)?to\s+your(?!\p{L})`,
  String.raw`(?<!\p{L})(?:(?:el|tu|su)\s+(?:dinero|monto|importe|saldo)|la\s+cantidad)\s+(?:ya\s+)?(?:se\s+ha\s+|ha\s+sido\s+|fue\s+|se\s+)?(?:devuelto|devolvi[óo]|reintegrado|reintegr[óo]|reembolsado|reembols[óo]|abonado|abon[óo]|regresado|regres[óo])\s+(?:a|en)\s+(?:tu|su)\s+(?:cuenta|tarjeta)`,
  String.raw`(?<!\p{L})(?:o\s+(?:valor|dinheiro|montante))\s+(?:j[áa]\s+)?(?:foi\s+)?(?:devolvido|estornado|creditado|reembolsado|voltou)\s+(?:para|na|[àa]|em)\s+(?:a\s+)?(?:sua|tua)\s+conta`,
  String.raw`(?<!\p{L})(?:l['’]argent|le\s+montant|la\s+somme|les\s+fonds)\s+(?:a|ont)\s+[ée]t[ée]\s+(?:restitu[ée]|recr[ée]dit[ée]|rembours[ée]|revers[ée]|rendu|cr[ée]dit[ée])e?s?\s+(?:sur|[àa])\s+(?:votre|ton)\s+(?:compte|carte)`,
  String.raw`(?<!\p{L})(?:der\s+betrag|das\s+geld)\s+(?:wurde|ist)\s+(?:wieder\s+)?(?:(?:deinem|ihrem)\s+konto\s+(?:wieder\s+)?gutgeschrieben|(?:auf\s+(?:dein|ihr)(?:em)?\s+konto\s+)?zur[üu]ck(?:gebucht|[üu]berwiesen|erstattet))`,
  String.raw`(?<!\p{L})(?:l['’]importo|il\s+denaro|la\s+somma)\s+[èe]['’]?\s+stat[oa]\s+(?:riaccreditat|restituit|rimborsat|accreditat|stornat)[oa]\s+sul\s+(?:tuo|suo)\s+conto|(?<!\p{L})het\s+(?:bedrag|geld)\s+is\s+(?:teruggestort|teruggeboekt|bijgeschreven)\s+op\s+(?:je|uw)\s+rekening`,
  String.raw`(?<!\p{L})(?:[śs]rodki|pieni[ąa]dze|kwota)\s+(?:zosta[łl][ya]\s+|wr[óo]ci[łl][ya]\s*)(?:zwr[óo]con[eay]\s+)?na\s+(?:twoje|twoim|pa[ńn]stwa)\s+(?:konto|rachunek)|(?<!\p{L})(?:деньги|средства|сумма)\s+(?:возвращен\p{L}+|вернул\p{L}+|возвращён\p{L}+)\s+на\s+(?:ваш\p{L}*\s+)?(?:сч[её]т|карту)|(?<!\p{L})(?:кошти|гроші|суму)\s+(?:повернен[оі]|повернул\p{L}+)\s+на\s+(?:ваш\p{L}*\s+)?(?:рахунок|картку)`,
  String.raw`(?<!\p{L})(?:tutar|para)\s+hesab[ıi]n[ıi]za\s+iade\s+edil(?:di|mi[şs]tir)|(?<!\p{L})(?:dana|uang|wang|jumlah)\s+(?:telah|sudah)\s+dikembalikan\s+ke\s+(?:rekening|akaun|saldo)|(?<!\p{L})(?:s[ốo]\s+ti[ềe]n|ti[ềe]n)\s+[đd][ãa]\s+[đd][ưu][ợo]c\s+ho[àa]n\s+(?:l[ạa]i\s+)?(?:v[ềe]|v[àa]o)\s+t[àa]i\s+kho[ảa]n|(?<!\p{L})(?:pesa|kiasi)\s+(?:zimerudishwa|imerudishwa|kimerudishwa)\s+kwenye\s+akaunti`,
  String.raw`تم(?:ت)?\s+(?:إرجاع|ارجاع|إعادة|اعادة|رد)\s+(?:المبلغ|الأموال)\s+(?:إلى|الى|ل)\s?حساب|הסכום\s+(?:הוחזר|זוכה)\s+(?:ל|ב)חשבונ|राशि\s+[^.।]{0,30}(?:वापस|जमा)|টাকা\s+[^.।]{0,30}ফেরত`,
].join('|'), 'iu');
const CALLED_OFF = /revert|r[üu]ckg[äa]ngig|cofni[ęe]|teruggedraaid|tilbakef[øo]r|tilbagef[øo]r|[åa]terf[öo]r|cancel|annul|anul|storn|сторн|отмен|отмін|скасов|скасув|poni[šs]|пониш|otkaz|откаж|отказа[нл]|zru[šs]|sztorn|[iİı]ptal|l[əe][ğg]v|perut|peruu|t[üu]hist|atcel|at[šs]auk|anuliu|[åa]ngr|prekli[cč]|(?<!\p{L})h[äa]v[td]|bakf[æa]r|afturk[öo]ll|ακυρ|αντιλογ|reversa|revers[ée]|estorn|extorn|тоқтат|жойыл|жокко|бекор|bekor|[ýy]aty?ryl|цуцл|ملغ|[إا]لغ|בוטל|ביטול|لغو|برگشت\s+خورد|منسوخ|रद्द|বাতিল|ரத்து|අවලංගු|రద్దు|ರದ್ದು|റദ്ദ|રદ|ਰੱਦ|取消|撤[销銷回]|취소|ยกเลิก|ຍົກເລີກ|លុបចោល|បោះបង់|ត្រូវបានលុប|ပယ်ဖျက်|h[ủu][ỷỹy]|batal|kansel|imeghair|kinansel|imefut|batilish|ghairi|(?<!\p{L})(?:la\s+)?buriy|(?:ya|bya|bwa|rya)(?:sesw|shesw|hagarit)|(?<!\p{L})(?:no)?foana|ተሰር|መሰረዝ|መሰረዙ|გაუქმ|չեղարկ/iu;
/** A payment, by the words that open its name in most languages. */
const COST_OF_IT = /^(?:i[şs]lem|[əe]m[əe]liyyat|amaliyot|tranza[kc][ct]i?j?\p{L}*|транзакци\p{L}*|операц\p{L}*|аударым|которуу|लेनदेन|লেনদেন|تراکنش|transaction)\s+\p{L}[\p{L}\p{M}]*$|^(?:עמלת|رسوم|عموله|كارمزد|کارمزد)\s/iu;
const PAYMENT_NAMED = /transa[ckç]|tranzac|(?<!\p{L})pl[aă][tț](?:a|ă|i|ii|ile)(?!\p{L})|трансак|транзак|операц|operac|operaz|op[ée]ration|payment|purchase|pago|compra|pagament|acquist|paiement|achat|blerj|pages[aëe]|shpenzim|zahlung|kauf|buchung|betal|aankoop|p[łl]atno|zakup|platb|n[áa]kup|pla[ćc]an|pla[čc]il|kupnj|kupov|куповин|покупк|покупок|плат[её]ж|платіж|оплат|плащан|плаќањ|плаћањ|πληρωμ|συναλλαγ|αγορ|k[øöo][pb]|kj[øo]p|osto|maksu|maksuv|grei[ðd]sl|kaup|f[æa]rsl|ost(?!e)|tehing|makse|pirk|dar[īi]jum|maks[āa]jum|mok[ėe]jim|operacij|[öo]deme|i[şs]lem|al[ıi][şs]veri|[əe]m[əe]liyyat|to['‘’ʻ]?lov|төлем|төлөм|төлбөр|гүйлгээ|амал[иі]ёт|amal(?:iyot|y)?(?!\p{L})|t[öo]leg|עסק|רכיש|תשלום|حرك[ةه]|عملي[ةه]|معامل[ةه]|دفع|شراء|پرداخت|تراکنش|خرید|ادائیگی|लेनदेन|भुगतान|खरीद|লেনদেন|পেমেন্ট|交易|支付|付款|消[费費]|取引|支払|利用|決済|결제|거래|รายการ|ชำระ|การซื้อ|ການຊື້|ລາຍການ|ຊຳລະ|ຊໍາລະ|ຄຳສັ່ງຊື້|ຄໍາສັ່ງຊື້|ប្រតិបត្តិការ|ការទិញ|ការទូទាត់|ការបង់ប្រាក់|ការបញ្ជាទិញ|ဝယ်ယူမှု|ပေးချေမှု|လုပ်ငန်းစဉ်|အော်ဒါ|muamala|malipo|manunuzi|ununuzi|agizo|(?<!\p{L})iib|bixin|dalab|ubwishyu|igurwa|igikorwa|fandoavana|fividianana|fifanakalozana|famindram|ክፍያ|ግዢ|ግዥ|ግብይት|transaksie|(?<!\p{L})(?:bili|pagbili|bayad|transaksyon|kompra|transasaun|pagamentu)(?!\p{L})|giao\s+d[ịi]ch|thanh\s+to[áa]n|transaksi|pembayaran|pembelian|bayar|malipo|muamala|გადახდ|ტრანზაქ|ოპერაც|վճար|գործարք/iu;
/** What a purchase is called: "покупка", "Kauf", "شراء". */
const A_PURCHASE = /purchase|kompra|compra|achat|acquist|aankoop|eink[äa]uf|(?<!\p{L})k[äa]uf|k[øö]p|kj[øo]p|(?<!\p{L})k[øo]b|(?<!\p{L})osto|kaup|покуп|покупок|купівл|куплів|куповин|kupovin|kupnj|n[áa]kup|zakup|v[áa]s[áa]rl|cump[ăa]r|achizi|αγορ|al[ıi][şs]\s?veri|xarid|сатып\s+алу|худалдан|შესყიდვ|შეძენ|գնում|pirkum|pirkin|pirkim|(?<!\p{L})ostu(?!\p{L}{4})|blerj|شراء|مشتريات|خرید|רכיש|קני[יה]|खरीद|ख़रीद|কেনা|ক্রয়|购买|購買|購入|购物|購物|消[费費]|구매|ซื้อ|ຊື້|ទិញ|ဝယ်|mua\s+h[àa]ng|pembelian|belian|pagbili|manunuzi|ununuzi/iu;
/** "Refused" beside a word that says "called off" elsewhere: Russian "отказано" is no "otkazano". */
const REFUSED_INSTEAD = /отказ|откаж|otkaz|reject|declin|refus|rechaz|recus|rifiut|abgelehnt/iu;
/** "To cancel this purchase", "si anula la compra": what may be done, and nothing that was. */
const TO_CALL_OFF = /(?<!\p{L})(?:to|if|can|cannot|para|pour|per|um|si|se|wenn|falls|[čc]tob[yi]|чтобы|если|щоб|якщо|aby|[żz]eby|je[śs]li|ako|om|för\s+att|for\s+[åa]|att|untuk|jika|[đd]ể|n[ếe]u|kung|para\s+sa|kuma|ikiwa|لإ?|إذا|اذا|no|not|non|não|nicht|ne|nie|не|ikke|inte|لم|لا)\s+(?:\p{L}+\s+)?$/iu;
/** "€2 per month", "2 EUR mies.": a price, and no booking. */
const PER_MONTH = /(?<!\p{L})(?:per|a|each|every|al|por|cada|par|pro|je|jeden|co|za\s+każdy|mj?es[ea][čc]no|ежемесячно|щомісяця|в\s+месяц|на\s+місяць|kuus|m[ēe]nes[īi]|per\s+m[ėe]nes[įi]|m[åa]nedlig|i\s+m[åa]naden|kuukaudessa)\s+(?:month|mes|m[eê]s|mois|monat|mese|maand|miesi[ąa]c|m[ěe]s[íi]c|mesiac|h[óo]nap|lun[ăa]|måned|m[åa]nad)(?!\p{L})|\/\s?(?:month|mo|mes|m[eê]s|mois|monat|mese|maand|mies|mies[íi]c|mjesec|mesec|месец|мес|міс|kuu|m[ēe]n|m[ėe]n|ay)(?!\p{L})/iu;
/** The same in every language: what a subscription costs, not that it was paid. */
const A_MONTH = new RegExp([PER_MONTH.source,
  String.raw`(?<!\p{L})(?:na\s+mesec|mese[cč]no|mjese[cč]no|месечно|на\s+месец|miesi[ęe]cznie|na\s+miesi[ąa]c|m[ěe]s[íi][čc]n[ěe]|mesa[čc]ne|havonta|i\s+m[åa]naden|i\s+m[åa]neden|om\s+m[åa]neden|pr\.?\s+m[åa]ned|[áa]\s+m[áa]nu[ðd]i|kuukausittain|kuukaudessa|kuus|m[ēe]nes[īi]|per\s+m[ėe]nes[įi]|kas\s+m[ėe]nes[įi]|n[ëe]\s+muaj|ayda|oyiga|айына|ай\s+сайын|моҳе|дар\s+як\s+моҳ|сард|сар\s+бүр|per\s+bulan|sebulan|(?:setiap|tiap|saban)\s+bulan|(?:bawat|kada)\s+buwan|kwa\s+mwezi|kila\s+mwezi|m[ỗo]i\s+th[áa]ng|h[àa]ng\s+th[áa]ng|chak\s+mwa|pa\s+mwa)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:(?:τον|το|ανά)\s+μήνα|თვეში|ամսական|ամիսը|(?:ל|ב)חודש|شهري(?:ا|اً)|(?:في\s+|ب|كل\s+)ال?شهر|كل\s+شهر|(?:در|هر)\s+ماه|(?:فی|ہر)\s+(?:ماہ|مہینہ|مہینے))(?!\p{L})`,
  String.raw`प्रति\s?(?:माह|महीना|महिना)|हर\s+महीने|दरमहा|মাসে|মাসপ্রতি|மாதம்|மாதத்திற்கு|மாதந்தோறும்|මසකට|මාසයකට|నెలకు|တစ်လ|လစဉ်|ต่อเดือน|ทุกเดือน|ຕໍ່ເດືອນ|(?:ក្នុង)?មួយខែ|រាល់ខែ|每(?:个|個)?月|毎月|\/\s?月|매월|매달|한\s?달에|월\s?(?=[₩\d])|በወር|በየወሩ`,
].join('|'), 'iu');
/** …and "the monthly subscription", which may well have been paid. */
const BY_THE_MONTH = new RegExp([A_MONTH.source,
  String.raw`(?<!\p{L})(?:ежемесячн\p{L}*|щомісячн\p{L}*|havi|lunar|monatlich|maandelijks|maandeliks|mensuel(?:le)?s?|mensual(?:es)?|mensal|mensile|monthly|m[åa]natlig\p{L}*|m[åa]nedlig\p{L}*|mujore|ayl[ıi][kq]|oylik|bulanan|buwanan|μηνιαί\p{L}+|ყოველთვიურ\p{L}*|ամսեկան|חודשי\p{L}*|شهري\p{L}*|ماهانه|ماهیانه|ماہانہ|ماہوار)(?!\p{L})|मासिक|মাসিক|மாதாந்திர|මාසික|รายเดือน|ລາຍເດືອນ|ប្រចាំខែ|月(?:费|費|額|额)`,
].join('|'), 'iu');
/** ", OKQ8 SVEDALA." after the amount: a capital, up to five more words, and the end or the next field. */
const NAME_BEHIND_COMMA = /^(\s*(?:\p{Sc}|\p{L}{1,4}\.?)?\s*[,;|·–-]\s*)\p{Lu}[\p{L}\p{M}\d'’&*./-]+(?:\s+[\p{L}\p{M}\d'’&*./-]+){0,5}\s*(?:[.,;|·\n]|$)/u;
/** "to *9941", "på kort *1234". */
const INTO_DIGITS = /^\s+\p{L}{1,5}\s+(?:\p{L}+\s+){0,3}[*•xX.#…]*\d{3,}/u;
/** Coins and notes, in the word for a deposit. */
const CASH_WORD = /cash|kontant|contant|(?<!\p{L})bar(?:geld|ein)|esp[èe]ces|liquide|num[ée]raire|efectivo|efectiu|contanti|dinheiro|numer[áa]rio|got[óo]wk|hotov|k[ée]szp[ée]nz|numerar|gotovin|готов(?:ин|івк)|наличн|в\s+брой|μετρητ|nakit|na[ğg]d|naqd|қолма|накта|k[äa]teis|rei[ðd]uf|sularaha|skaidr|grynaisiais|grynų|tunai|ti[ềe]n\s+m[ặa]t|taslimu|нақты|бэлэн|נקד|מזומן|نقد|کیش|नकद|নগদ|現金|现金|현금|เงินสด|សាច់ប្រាក់|ເງິນສົດ|ნაღდ|կանխիկ/iu;
/** At the other end of a transfer: where the reader's own money went, never what came to them. */
const AT_ITS_END = /oda[ée]rt|c[íi]mzett|kedvezm[ée]nyezett|odbiorc|p[řr][íi]jemc|primatelj|primaoc|примаоц|примач|prejemnik|adres[āa]t|sa[ņn][ēe]m[ēe]j|saaja|gav[ėe]j|marr[ëe]s|δικαιούχ|бенефициар|бенефіціар|одержувач|penerima|ng[ườu]+[ơo]?i\s+nh[ậa]n|al[ıi]c[ıi]|al[ıi]c[ıi]ya|oluvchi|алушы|алуучу|хүлээн\s+авагч|mpokeaji|perill|framme|fremme|frem(?!m)|til\s+skila|skila[ðd]|destin|bestemming|(?<!\p{L})ziel|do\s+celu|v\s+c[íi]li|c[ée]lba|odredi[šs]t|получател|отримувач|παραλ[ήη]πτ|al[ıi]c[ıi]|beneficia|payee|recipient/iu;
const REACHED = /^(?:(?:har|has|have|ha|hat|heeft|on|je|er)\s+)?(?:reached|nått|nådd|nået|nåede|nådde|erreicht|bereikt|raggiunto|alcanzado|alcançou|atteint|dotarł\p{L}*\s+do|saavutti|j[õo]udis|sasnied[zs]a|sasnieg\p{L}+|pasiek[ėe]|дош[её]?л\p{L}*\s+до|дійш\p{L}+\s+до|stig\p{L}+\s+do|стиг\p{L}+\s+до|έφτασ\p{L}*\s+σ\p{L}*)$/iu;
/** "returned to Mastercard xx1190", "refunded to card ending 4821": back on a card or an account whose digits are printed. */
const BACK_TO_CARD = /(?<!\p{L})(?:returned|refunded|reversed|credited|devuelt[oa]s?|devolvid[oa]s?|estornad[oa]s?|rembours[ée]e?s?|erstattet|terugbetaald|rimborsat[oi]|zwr[óo]con[eoya]|возвращен[оаы]?)\s+(?:back\s+)?(?:to|on|onto|a|al|à|sur|auf|no|na|ao|op|su|sulla|на)\s+(?:\p{L}+\s+){0,3}(?:\p{L}+\s+)?(?:ending\s+(?:in\s+)?)?[*•xX.#]*\d{3,}/iu;
const PAID_WELL = /(?<!\p{L})(?:zahlung\s+(?:war\s+)?erfolgreich|payment\s+(?:was\s+)?(?:successful|complete)|pago\s+(?:exitoso|realizado)|paiement\s+(?:r[ée]ussi|effectu[ée])|pagamento\s+(?:riuscito|effettuato|realizado|efetuado)|betaling\s+(?:gelukt|geslaagd|gennemf[øo]rt|fullf[øo]rt)|p[łl]atno[śs][ćc]\s+(?:udana|zako[ńn]czona))(?!\p{L})/iu;
const REVERSE_HEADING = /^\s*(?:reverse|reversal|عكس(?:\s+(?:ال)?عملي[ةه])?)\s*(?:\n|$)/iu;
/** "تحويل من حساب المحفظة الاستثمارية / الى:2211": whose account it was, by name, and the reader's by its digits. */
const FROM_NAMED_ACCOUNT = /من\s+حساب\s+(?!(?:ال)?(?:جاري|توفير|ادخار|إدخار|رئيسي|راتب))(?!\s*[*•xX#\d])\p{L}[^\n]{1,60}\n\s*[إا]لى\s*:?\s*[*•xX#]*\d{3,}/u;
/** "تم إلغاء العملية السابقة", "Your previous attempt was declined": what failed or was called off is another one. */
const THE_ONE_BEFORE = new RegExp([
  String.raw`(?<!\p{L})(?:previous|earlier|prior)\s+(?:transaction|purchase|payment|attempt|order|request)(?!\p{L})`,
  String.raw`(?:العملي[ةه]|المعامل[ةه]|الحرك[ةه]|المحاول[ةه])\s+السابق[ةه](?!\p{L})|(?:الطلب|الشراء|الدفع)\s+السابق(?!\p{L})`,
  String.raw`(?<!\p{L})(?:operaci[óo]n|transacci[óo]n|compra|intento|opera[çc][ãa]o|transa[çc][ãa]o|tentativa|pago|pagamento)\s+anterior(?!\p{L})|(?<!\p{L})(?:op[ée]ration|transaction|tentative|achat|paiement|operazione|transazione|tentativo|acquisto|pagamento)\s+pr[ée]c[ée]dente?(?!\p{L})`,
  String.raw`(?<!\p{L})(?:vorherige|vorige|fr[üu]here|eerdere)[rns]?\s+(?:zahlung|transaktion|buchung|versuch|betaling|transactie|poging)(?!\p{L})|(?<!\p{L})[öo]nceki\s+(?:i[şs]lem|harcama|[öo]deme)|(?<!\p{L})предыдущ\p{L}*\s+(?:операци|плат[её]ж|покупк|попытк)`,
].join('|'), 'iu');
/** "Следующий платёж 14.10.26", "Next payment": told beside a payment that was made. */
const NEXT_ONE = /^(?:next|следующ|sleduyu|наступн|pr[óo]xim|prochain|n[äa]chst|volgend|nast[ęe]pn|prossim|n[æa]ste|seuraava|sonraki|berikutnya|التالي)/iu;
const ON_ITS_WAY = /^(?:(?:is |it['’]?s )?on (?:its|the) way|en (?:camino|route|chemin)|unterwegs|onderweg|in arrivo|a caminho|w drodze|p[åa] v[äe][gi])/iu;
const SHORTENED = /^(?:approx|incl|excl|avail|trans|trxn|purch|appro?x|curr|avlbl|equiv)$/;
/** What a new sentence of an alert opens with: "at ROMEO S. So far this month", "à LA CAVE B. Solde". */
const NEXT_SENTENCE = /^\. (?:so|your|you|not|if|call|avl|avail|available|bal|balance|thank|thanks|sms|for|reply|visit|don'?t|wasn'?t|question|questions|contact|si|saldo|disponible|disponibil|disponivel|nicht|falls|solde|sold|kontostand|se|nao|caso|ihr|votre|su|tu|seu|zostatok|zustatek|baki|sisa|jika|kalan)(?![\p{L}\d])/u;
/** "Platba 45,60 € dňa 12.10. neprešla", "am 12.10.2026. wurde": the point behind a day, and the sentence goes on. */
const POINT_OF_A_DAY = /(?<![\d.,])(?:\d{1,2}\.\s?(?:0?[1-9]|1[0-2])\.(?:\s?\d{2,4}\.)?|\d{4}\.\s?(?:0?[1-9]|1[0-2])\.\s?\d{1,2}\.)$/u;
const clausesOf = (text: string, capital: (index: number) => boolean, endsFigure: (index: number) => boolean): { from: number; to: number }[] => {
  const out: { from: number; to: number }[] = [];
  let from = 0;
  const close = (to: number) => { if (text.slice(from, to).trim()) out.push({ from, to }); from = to; };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\n' || ch === ';' || ch === '|' || ch === '!' || ch === '?' || ch === '؟' || ch === '？' || ch === '！' || ch === '।' || ch === '።' || ch === '။' || ch === '。' || ch === '•') { close(i + 1); continue; }
    if (ch !== '.') continue;
    const next = text[i + 1] ?? ' ';
    // "… was processed.The next transfer is on …": a sentence ends without a space, and "Booking.Com" does not.
    if (next !== ' ' && next !== '\n' && !(capital(i + 1) && !capital(i + 2) && /(?<![\p{L}\d.-])\p{L}{4,}$/u.test(text.slice(Math.max(0, i - 20), i)) && !capital(i - /\p{L}+$/u.exec(text.slice(Math.max(0, i - 20), i))![0].length))) continue;
    // Thai ends no sentence with a dot: "1,200.00บ. โอนจาก …" is one.
    if (/\p{Script=Thai}/u.test(text[i - 1] ?? '')) continue;
    // "Household wrap ... is successfully": trailing dots inside a sentence.
    if (text[i - 1] === '.' && letter(text[i + 2]) && !capital(i + 2)) continue;
    if (/\d/.test(text[i - 1] ?? '') && !endsFigure(i) && /\p{Ll}/u.test(text[i + 2] ?? '') && !capital(i + 2) && POINT_OF_A_DAY.test(text.slice(Math.max(0, i - 14), i + 1))) continue;
    const word = /([\p{L}\p{M}]*)$/u.exec(text.slice(Math.max(0, i - 20), i))![1];
    // "Rs. 500", "nr. 12", "avl. bal" are one clause; "50 Kč. Zůstatek" is two.
    // Arabic, Hebrew and Georgian letters have no capitals to tell a new sentence by, and "شد." or "בוצע." ends one: only a letter or two stand for more.
    const longest = /^[\p{Script=Arabic}\p{M}]+$/u.test(word) ? 1 : /^[\p{Script=Hebrew}\p{Script=Georgian}]+$/u.test(word) ? 2 : 4;
    const abbreviated = word.length > 0 && (word.length <= (/^\s*\p{Nd}/u.test(text.slice(i + 1, i + 4)) ? 4 : longest) || SHORTENED.test(word)) && !endsFigure(i) && !UNSPACED.test(word) &&
      // "… at NOON.COM. خصم 20%": letters of another script behind a Latin word open a sentence as a capital does.
      !(word.length > 2 && (capital(i + 2) || (/^\p{Script=Latin}+$/u.test(word) && /\p{Lo}/u.test(text[i + 2] ?? ''))) && !SHORTENED.test(word)) &&
      !(word.length < 3 && capital(i - 1) && capital(i + 2) && NEXT_SENTENCE.test(text.slice(i, i + 16))) &&
      // "EUR 214.66CR. Log in", "09:03 AM. No la reconoce?", "a las 18:42h. Si no la reconoces"
      !(capital(i + 2) && /\d\s?(?:cr|dr|am|pm|hs?|hrs?|u|ч)$/.test(text.slice(Math.max(0, i - 6), i)));
    if (!abbreviated) close(i + 1);
  }
  close(text.length);
  return out;
};

export type WorldStatus = 'posted' | 'likely' | 'unknown' | 'failed' | 'future' | 'pending' | 'request' | 'code' | 'promo' | 'due' | 'informational';
export type WorldFamily = 'purchase' | 'transfer' | 'cash-withdrawal' | 'refund' | 'fee' | 'utility' | 'recurring-payment' | 'card-payment' | 'salary' | 'topup' | 'loan' | 'cashback' | 'unknown';
export interface WorldReading {
  status: WorldStatus;
  direction: 'debit' | 'credit' | 'unknown';
  family: WorldFamily;
  principal: WorldFigure | null;
  /** Every figure that may be the movement; more than one when the text does not say which. */
  candidates: WorldFigure[];
  /** The same movement in the shop's own currency, when both are printed. */
  foreign: WorldFigure | null;
  balance: WorldFigure | null;
  figures: { figure: WorldFigure; role: string }[];
  /** The sentence or line the movement stands in. */
  clause: { start: number; end: number } | null;
  tail: { digits: string; start: number; end: number; kind: 'card' | 'account' } | null;
  marks: WorldMark[];
  /** Shops' own names, whatever their words mean elsewhere: "NEW BALANCE", "Brico Dépôt". */
  shops: { start: number; end: number }[];
  /** How much of the text is the app's own name in the notification's title (world-alert-event.ts). */
  ownEnd: number;
  /** Where the notification's title ends, if the text begins with one (world-alert-event.ts). */
  titleEnd?: number;
  /** Somebody thanks for a payment that reached them: the reader's own bank reports the same money. */
  receipt: boolean;
  /** Words that say only why the money came back: "annulé" in "Achat annulé … votre carte a été recréditée". */
  reasons?: { start: number; end: number }[];
  /** A day or a time of day is printed. */
  dated: boolean;
  /** Nothing says it happened, and a word nobody explained or an unpaid bill stands in the sentence: ask, never add. */
  unread: boolean;
  why: string[];
}

/** `wallet`: a payment wallet's own notice of a completed tap. `app`: a notice of the person's own bank app. */
export interface WorldReadContext {
  country: string | null; ledgerCurrency: string | null; wallet?: boolean; app?: boolean;
  /** How much of the text is a notification's title that is only a name: "Tesco" over "£12.34". */
  lead?: number;
  /** Where a notification's title ends, whatever it says: no figure runs on from it into the text. */
  titleEnd?: number;
  /** …and where it is only the bank's own name: "Amex" over "You have a $12.40 charge". */
  ownEnd?: number;
  /** Whether a name is a business the app knows in this country (brand-categories.ts). */
  brand?: (name: string) => boolean;
  /** Whether a name is a person's (person-name.ts). */
  person?: (name: string) => boolean;
  /** Whether a name is a bank's, a wallet's or a card issuer's (finance-app-identity.ts). */
  bank?: (name: string) => boolean;
  /** Whether a bank's name is that of whoever wrote the text ("HDFC Bank" from VM-HDFCBK); null where the phone does not say who did. */
  writers?: (name: string) => boolean | null;
  /** Whether the card the text names is one that a shop and a bank issue together ("to AIRTEL AXIS Bank Credit Card"): asked before the shop's words are hidden. */
  bothsCard?: boolean;
  /** The bank's own name above a notice, where the phone does not say which app wrote it: "American Express" over "£120.50 Direct Debit paid". */
  over?: string;
  /** Whether the text opens with the name of a bank and a colon: "Banco del Puerto: Compra por …". */
  signed?: () => boolean;
  /** Where the writer's own name before that colon ends, when it is a bank's or the sender's: "Audi: LBP 85,000 purchase …". */
  signatureEnd?: number;
}

/** The last digits of the card or account an alert names: "*1234", "XX1234", "ending in 1234", "card 1234". */
const MASKED = /(?:[*•●·∗＊#…⁎]|(?<![\p{L}])[xX]{1,}|\.{2,}|\+{2,})[\s-]{0,2}(\d{3,6}|(?<=[*•●xX]{3}\s?)\d{7,12})(?!\d|[.,]\d)|(?<!\d)\d{2,6}[*•●xX]{2,}(\d{2,5})(?!\d)/u;
/** "VISA4821 10:15 Покупка", "МИР5493", "ECMC0021", "счёт7306": the card's kind and its digits in one word. */
const SCHEME_DIGITS = /(?:(?<![\p{L}\d])|(?<=карт[аыу]|card))(?:visa|mir|мир|ecmc|mastercard|maestro|maes|electron|humo|uzcard|elcart|элкарт|belkart|белкарт|сч[её]т|карта)[-*]?(\d{4})()(?!\d|[.,]\d)/iu;
/** "삼성7790승인취소", "KB국민카드(1234)승인", "[현대카드] 1234 승인": Korean card names stand against their digits. */
const KOREAN_CARD = /(?:삼성|신한|현대|롯데|하나|우리|국민|KB|농협|NH|비씨|BC|씨티|카카오|토스|케이|기업|IBK|수협|광주|전북|제주|신협|우체국)(?:카드|체크|신용|뱅크){0,2}\s?[)\]]?\s?[([]?(\d{4})()[)\]]?(?=\s?(?:체크|신용)?(?:승인|취소|사용|결제|출금))/u;
/** "จากBBLA/x118204เข้าx735190": from an account at a named bank into one that needs no bank's name, the reader's. */
const THAI_INTO = /(?<=จาก[A-Za-z]{2,6}\s?\/?\s?[xX*]{0,4}-?\d{3,12}\s?)เข้า\s?(?:บ\/ช|บช\.?|บัญชี)?\s?[xX*]{1,4}-?(\d{3,6})(?!\d)/u;
/** "Card ending", "tarjeta terminada", "carte finissant": a card's name that already says its last digits follow. */
const ENDS_IN = /\s(?:end\p{L}*|t[ée]?rmin\p{L}*|finiss?\p{L}*)$/iu;
const readTail = (source: string, marks: readonly WorldMark[]): { digits: string; start: number; end: number; kind: 'card' | 'account' } | null => {
  const near = (from: number, to: number): 'card' | 'account' => {
    const words = marks.filter((mark) => (mark.meaning === CARD || mark.meaning === ACCOUNT) && mark.start < to + 24 && mark.end > from - 48);
    const best = words.reduce<WorldMark | null>((a, b) => { const d = (mark: WorldMark) => (mark.end <= from ? from - mark.end : mark.start >= to ? mark.start - to + 12 : 0); return !a || d(b) < d(a) ? b : a; }, null);
    return best?.meaning === ACCOUNT ? 'account' : 'card';
  };
  // "*165*S*5000 RWF": a menu's code and then the money, no masked card. Nor is "Dial *120*…#".
  const text = asciiDigits(source).replace(/(?<![\d*])\*\d{3}\*\p{Lu}\*|(?<![\d*•xX])\*\d{2,4}(?:\*\d+)*#/gu, (code) => ' '.repeat(code.length));
  const into = THAI_INTO.exec(text);
  if (into) { const start = into.index + into[0].length - into[1].length; return { digits: into[1].slice(-4), start, end: start + into[1].length, kind: 'account' }; }
  const masked = MASKED.exec(text) ?? SCHEME_DIGITS.exec(text) ?? KOREAN_CARD.exec(text);
  if (masked) { const digits = masked[1] ?? masked[2]; const start = masked.index + masked[0].length - digits.length; return { digits: digits.slice(-4), start, end: start + digits.length, kind: near(start, start + digits.length) }; }
  for (const mark of marks) {
    // "From: 8001", "من:2222": the accounts of a labelled alert.
    const labelled = 'go'.includes(mark.meaning) && /^\s?:/.test(source.slice(mark.end, mark.end + 2));
    if (mark.meaning !== TAIL_BEFORE && mark.meaning !== CARD && mark.meaning !== ACCOUNT && !labelled) continue;
    // "Card ending 31005": American Express prints five digits.
    const after = (mark.meaning === TAIL_BEFORE || ENDS_IN.test(source.slice(mark.start, mark.end)) ? /^[\s:.()#-]{0,3}(?:[\p{L}\u0640]{1,4}[\s:.]{1,2})?(\d{3,5})(?![\d]|[.,:/]\d)/u : /^[\s:.()#-]{0,4}(\d{3,4})(?![\d]|[.,:/]\d)/).exec(text.slice(mark.end, mark.end + 14));
    if (after) { const start = mark.end + after[0].length - after[1].length; return { digits: after[1].slice(-4), start, end: start + after[1].length, kind: labelled ? 'account' : near(start, start + after[1].length) }; }
    // "카드: 신한 5082 / 금액: …": the bank's name between the field and the digits.
    const field = mark.meaning === CARD ? /^\s?[:：]\s?\p{L}[\p{L}&.]{1,14}\s(\d{4})(?=\s*(?:[\n/|,;)）／]|$))/u.exec(text.slice(mark.end, mark.end + 28)) : null;
    if (field) { const start = mark.end + field[0].length - 4; return { digits: field[1], start, end: start + 4, kind: near(start, start + 4) }; }
    // Turkish, Korean and Japanese put the digits first: "5818 ile biten".
    const before = mark.meaning === TAIL_BEFORE ? /(?<![\d.,])(\d{4})[\s'’]{0,2}\p{L}{0,3}\s?$/u.exec(text.slice(Math.max(0, mark.start - 10), mark.start)) : null;
    if (before) { const start = Math.max(0, mark.start - 10) + before.index; return { digits: before[1], start, end: start + 4, kind: near(start, start + 4) }; }
  }
  return null;
};
/** "VISA ••4588 … VISA ••8845": two cards and no "from" or "to": nobody can tell which of them paid. */
export const namesTwoCards = (source: string, reading: Pick<WorldReading, 'tail' | 'marks'>): boolean => {
  const { tail, marks } = reading;
  if (!tail || tail.kind !== 'card' || marks.some((mark) => 'gotVw'.includes(mark.meaning))) return false;
  const text = asciiDigits(source).slice(tail.end); const other = MASKED.exec(text) ?? SCHEME_DIGITS.exec(text);
  const digits = other && (other[1] ?? other[2]).slice(-4); const at = other ? tail.end + other.index : 0;
  return !!digits && digits !== tail.digits && marks.some((mark) => mark.meaning === CARD && mark.end <= at + 1 && at - mark.end <= 3);
};
const CLOCK = /(?<!\d)(?:[01]?\d|2[0-3])[:.h][0-5]\d(?::[0-5]\d)?(?!\d)/;
/** " Продукти: АТБ", " Кафе, бари, ресторани: ": the kind of shop between an amount and the shop's name. */
export const SHOP_KIND = /^ ?\p{Lu}[\p{L} ,'’-]{2,44}: ?(?=\p{Lu})/u;
/** A line or label that is only "Credit", "DR", "Txn: Debit", or opens the amount: "Debit INR 405.00". "CRC 96,241.00" is Costa Rica's money. */
const SIDE_HEADING = /(?:^|[\n|;]|[.!:]\s)\s*(?:(?:txn|tran|trans|transaction|alert)\s*(?:type)?\s*[:\-]?\s*|type\s*[:\-]\s*|tipo\s*[:\-]\s*)?(credit|debit|cr(?!c\b)|dr|credited|debited|cr[eé]dito|d[eé]bito|cr[eé]dit|d[eé]bit|kredit|debet|reverse|reversal|refund|return|خصم|إيداع|ايداع|سحب|مدين|دائن)\s*(?:alert|transaction|advice|am(?:oun)?t|account(?=\s*\n))?\s*[!.]?\s*(?=[\n|:;]|$|(?:[a-z]{1,3}\.?|₹|₦|€|£|\$)?\s?\d[\d,]*[.,]\d\d)/iu;
/** "Cheque deposits in A/C are subject to clearing", under an alert about something else: true of every cheque, not of this money. */
const CHEQUES = /\b(?:(?:cheque|check|chq)\s+deposits|deposits\s+(?:by|of)\s+cheques?|cheques|chqs)\b[^.\n]{0,40}$/i;
const standsForAll = (source: string, mark: WorldMark): boolean => {
  const lead = CHEQUES.exec(source.slice(Math.max(0, mark.start - 70), mark.start));
  return !!lead && !/\b(?:cheques?|checks?|chqs?|clg|cts)\b/i.test(source.slice(0, mark.start - lead[0].length));
};
/** Any full or two-part day, in digits or with a month name. */
const DAY = /(?<!\d)(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}[./-]\d{1,2}[./-]\d{1,2}|\d{1,2}(?:st|nd|rd|th|\.)?[\s-]\p{L}{3,10}\.?,?[\s-](?:20)?\d{2}|\p{L}{3,10}\.?\s\d{1,2},?\s20\d{2}|\d{1,2}\s?[月월]\s?\d{1,2}\s?[日號号일])(?!\d)/u;
/** "до 20.01.2018", "by 5 October": a day still to come. */
const UNTIL = /(?<!\p{L})(?:до|by|before|until|bis(?: zum| sp[äa]testens)?|vor dem|avant le|d'ici(?: le)?|jusqu'au|hasta(?: el)?|antes del?|até|entro il|do|p[řr]ed|prije|p[âa]n[ăa] la|[îi]nainte de|έως|εως|μέχρι|μεχρι|πριν(?: τις| από)?|iki|l[īi]dz|kuni|enne|tot|t\/m|senast|fram till?|frem til|inden|voor|tr[ưu][ớo]c(?: ng[àa]y)?|sebelum|sampai|hingga|bago ang|hanggang|kabla ya|mbele ya|ka hor|bitarenze(?:\s(?:tariki|itariki))?|mbere ya|alohan'ny|hatramin'ny|עד|حتى|حتي|لغاية|[إا]لى غاية|تا|እስከ|ከ)\s(?:the\s)?\d{1,2}(?:st|nd|rd|th)?(?:[./-]\d{1,2}(?!\d)|\s\p{L}{3,9})|\d{1,2}(?:[./-]\d{1,2}(?:[./-]\d{2,4})?|[日일])\s?(?:まで|까지|之?前|तक|পর্যন্ত|['’]?[yea]{1,2}\s+kadar|-ig(?!\p{L})|menness[äa])/iu;
const same = (a: WorldMoneyValue, b: WorldMoneyValue): boolean => a.currency === b.currency && a.minorUnits === b.minorUnits;

/** "Your payment of 612.38 … was received": the customer paid, with the amount standing inside the phrase. */
/** "Absa: CHEQ3307, Dep, 09/04/26 IMMEDIATE PAYMENT, S DLAMINI, R2,750.00, Available R…": the bank's own column, where "Pur" is a purchase. */
const ABSA_DEPOSIT = /^\s*Absa:?[^,\n]{4,20},\s*Dep(?:osit)?\s*,/iu;
const YOU_GOT_A_PAYMENT = /(?<!\p{L})(?:(?:ha|has|hemos)\s+recibido\s+(?:un|el)\s+pago|recibiste\s+un\s+pago|you(?:['’]ve|\s+have)?\s+(?:just\s+)?received\s+a\s+payment|(?:voc[êe]\s+)?recebeu\s+um\s+pagamento|(?:vous\s+avez|tu\s+as)\s+re[çc]u\s+un\s+paiement|hai\s+ricevuto\s+un\s+pagamento|eine\s+zahlung(?:\s+(?:von|über|in\s+höhe)[^.!?\n]{0,60})?\s+erhalten)(?!\p{L})/iu;
const RECEIVED_PAYMENT = /\bpayment\b[^\n]{0,60}?\breceived\s+(?:towards?|for|against|on)\s+(?:your|ur|the)\b|\b(?:your|the)?\s?(?:[\w-]+ )?payment\b[^\n]{0,90}?\b(?:was|has been|have been|is) (?:successfully )?(?:received|posted|applied|credited(?! to))\b(?! (?:to|in|into) your (?:account|a\/c|wallet))|\bpaiement\b[^\n]{0,90}?a (?:bien )?[ée]t[ée] re[çc]u|\bpago\b[^\n]{0,90}?(?:fue|ha sido) recibido|\bpagamento\b[^\n]{0,90}?(?:foi|è stato) (?:recebido|ricevuto)|\bzahlung\b[^\n]{0,90}?(?:ist|wurde) (?:bei uns )?(?:eingegangen|erhalten)/iu;

/** What stands between the word for a fee and the payment it was taken for: "Commission de la transaction 25 FCFA", "The fee for this transaction is". */
const FEE_OF_IT = /^[\s:(]*(?:ال|(?:de|du|des|of|for|on|di|del|della|da|do|dos|das|por|per|za|od|o|für|voor|van|för|på|за|от|для|για|untuk|kwa|ya|wa)\s+(?:(?:the|this|that|your|each|la|le|les|el|los|las|a|os|as|esta|este|cette|ce|sa|votre|il|lo|gli|questa|questo|die|der|das|den|dem|diese[rnms]?|de|het|deze|dit|эту|этот|эта|цю|цей|τη|την|το|τον)\s+|l['’])?|d['’])?$/iu;
interface Placed { figure: WorldFigure; role: string; owner: Meaning; clause: number; by: WorldMark | null; verb: WorldMark | null }
/** "charged USD 24.86 and USD 12.00": the word that owns the first figure owns the one joined to it. */
const JOINED = /^\s*,?\s*(?:and|&|\+|plus|y|e|et|und|en|och|og|oraz|и|та|й|ve|dan|và|و|和|및|と)\s*$/iu;

/** "Tageslimit … von EUR 1.200,00 auf EUR 2.000,00": the second figure is the new value of what the first one was. */
const CHANGED_TO = /^\s*,?\s*(?:(?:to|auf|à|al?|para|per|naar|till?|na|do|до|на|إلى|الى|ke|menjadi|sang|lên|thành)(?!\p{L})|から|→|[-=]>)\s*$/iu;
/** "500 or more", "200 TL'ye kadar": the condition stands after its figure. */
const CLOSES_LIMIT = /^(?:or (?:more|less|above|higher)|and above|oder mehr|ou (?:plus|mais)|o (?:m[aá]s|pi[uù])|of meer|lub wi[eę]cej|eller mere?|sau mai mult|(?:[yae]?e? ?)?kadar|ve [uü]zeri|и более|и выше|і більше)$/iu;

/** "$25.00 alert limit", "₹50,000 daily limit": the limit stands behind its own figure, and no other figure follows the word. */
const limitBehind = (source: string, figure: WorldFigure, next: WorldFigure | undefined, marks: readonly WorldMark[]): WorldMark | undefined => marks.find((mark) => mark.meaning === LIMIT && mark.start >= figure.end && mark.start - figure.end <= 26 &&
  /^\s(?:\p{Ll}+[\s-]){0,2}$/u.test(source.slice(figure.end, mark.start)) && !/^\s*[:=]/.test(source.slice(mark.end)) && !(next && /^[\s\p{L}]{0,12}$/u.test(source.slice(mark.end, next.start))));

/** "Description : LULU HYPERMARKET Amount : OMR 4.200" in one line: the description ended before the amount's own label. */
export const AMOUNT_LABEL = /(?<!\p{L})(?:amount|amt|monto|importe?|valor|valeur|value|wert|total|totale|summe|montant|betrag|importo|tutar|jumlah|kwota|bedrag|belopp|bel[øo][bp]|summa|upph[æa][ðd]|fj[áa]rh[æa][ðd]|summa|m[äa][äa]r[äa]|beloeb|[čc][áa]stka|suma|[öo]sszeg|iznos|znesek|износ|сумма|сума|ποσ[όο]|m[əe]bl[əe][ğg]|сома|сумаси|miqdor|jumlah|nominal|s[ốo]\s+ti[ềe]n|halaga|kiasi|lacagta|amafaranga|vola|(?:ال)?مبلغ|(?:ה)?סכום|رقم|राशि|रकम|পরিমাণ|தொகை|මුදල|თანხა|գումար\p{L}*|дүн|መጠን|จำนวน(?:เงิน)?|ចំនួន\p{L}*|ຈຳນວນ\p{L}*|金额|金額|금액)\s?[:：]\s?$/iu;
/** "is", "was", right before a figure. */
const IT_WAS = /(?<!\p{L})(?:is|was|ist|war|betr[äa]gt|betrug|est|[ée]tait|es|era|fue|[èeé]|foi|wynosi\p{L}*|jest|είναι|ειναι|ήταν|ηταν|byl[aio]?|był[aoy]?|je|bil[aoi]?|був|була|було|был[аои]?|составля\p{L}+|составил[аои]?|var|er|är|oli|on|bija|ir|buvo|yra|volt|este|ishte|[ëe]sht[ëe]|adalah|ialah|là|ay|ni|كان|هو|היה|היתה|היא|הוא)\s*:?\s*$/iu;
/** Which words own which figure. Role 'm' is a movement, '' nothing said, anything else is the owning label. */
const placeFigures = (source: string, scanned: readonly WorldFigure[], marks: readonly WorldMark[], clauses: readonly { start: number; end: number }[]): Placed[] => {
  const clauseAt = (position: number): number => { const found = clauses.findIndex((clause) => position < clause.end); return found < 0 ? clauses.length - 1 : found; };
  const rows = scanned.map((figure, order) => {
    const clause = clauseAt(figure.from);
    const previous = scanned[order - 1]; const next = scanned[order + 1];
    const placed = (role: string, owner: Meaning = '', by: WorldMark | null = null, verb: WorldMark | null = null): Placed => ({ figure, role, owner, clause, by, verb });
    // "more than 500", "500 or more": the figure is a condition.
    if (marks.some((mark) => mark.meaning === THRESHOLD && ((mark.end <= figure.start + 1 && /^[\s:]*(?:(?:the|a|of|de|um|von)\s)?$/i.test(source.slice(mark.end, figure.start))) ||
      (mark.start >= figure.end && (UNSPACED.test(source[mark.start]) || CLOSES_LIMIT.test(source.slice(mark.start, mark.end))) && /^[\s'’]*$/.test(source.slice(figure.end, mark.start)))))) return placed(THRESHOLD);
    // "$48.00 at OLIVE GARDEN (includes $8.00 tip)", "45,60 € inkl. 1,50 € Gebühr": a part of the amount before it.
    if (previous?.unit && figure.unit && clauseAt(previous.from) === clause && PART_OF_IT.test(source.slice(previous.end, figure.start))) return placed(FEE, FEE);
    const capped = limitBehind(source, figure, next, marks);
    if (capped) return placed(LIMIT, LIMIT, capped);
    const floor = Math.max(clauses[clause].start, previous ? previous.end : 0);
    const ceiling = Math.min(clauses[clause].end, next ? next.start : source.length);
    // "RRN 435082179616 Summa 5 000.00": the reference had its number already.
    const left = marks.filter((mark) => mark.start >= floor && mark.end <= figure.start + 1 && (MOVES + SIDES + LIMIT).includes(mark.meaning) && !(mark.meaning === REFERENCE && (/\d{3}/.test(source.slice(mark.end, figure.start)) || AMOUNT_LABEL.test(source.slice(mark.end, figure.start)))));
    const nearest = left.reduce<WorldMark | null>((best, mark) => (!best || mark.end > best.end || (mark.end === best.end && mark.start < best.start) ? mark : best), null);
    // "Tk. 650.00 Purchased Tk. 40,000.00 Balance": here the labels follow their figures.
    const after = marks.find((mark) => mark.start >= figure.end && mark.start <= figure.end + 1 && mark.end <= clauses[clause].end && 'BA'.includes(mark.meaning));
    if (after && previous && previous.start >= clauses[clause].start && !/^\s*[:=]/.test(source.slice(after.end)) &&
      !(next && next.start < clauses[clause].end && !marks.some((mark) => (SIDES + MOVES).includes(mark.meaning) && mark.start >= after.end && mark.end <= next.start + 1)) &&
      !(nearest && 'BA'.includes(nearest.meaning))) return placed(after.meaning, after.meaning, after);
    // "we charged a £1 fee"
    const charge = marks.find((mark) => mark.meaning === FEE && mark.start >= figure.end && /^\s?$/.test(source.slice(figure.end, mark.start)));
    // …and not "Оплата 640р Комиссия 12.40р", where the word has a figure of its own behind it.
    if (charge && nearest && nearest.meaning !== FEE && !/^\s*[:=]/.test(source.slice(charge.end)) && !(next?.unit && !source.slice(charge.end, next.start).trim())) return placed(FEE, FEE, charge);
    // "Total repayment of ₦52,650.00 is due on 09 Nov": still to be paid, whatever noun stands before it.
    const owed = marks.find((mark) => mark.meaning === DUE && mark.start >= figure.end && mark.start < clauses[clause].end && /^\s?$/.test(source.slice(figure.end, mark.start)));
    if (owed && nearest && !'dcZ'.includes(nearest.meaning)) return placed(DUE, DUE, owed);
    // "… e ricevuto 0,45 € di Cashback", "0.45 in rewards".
    const bonus = marks.find((mark) => mark.meaning === CASHBACK && mark.start >= figure.end && /^\s?(?:[A-Z]{3}\s)?(?:(?:di|de|of|als|as|in|van|af|av|w|en)\s)?$/iu.test(source.slice(figure.end, mark.start)));
    if (bonus) return placed(CASHBACK, CASHBACK, bonus);
    if (nearest) {
      const at = left.filter((mark) => mark.end === nearest.end);
      // "رسوم الخدمة 5 جنيه": the word for a fee opens the name of the field.
      const side = at.find((mark) => (SIDES + LIMIT).includes(mark.meaning)) ??
        (nearest.meaning === DEBIT_NOUN ? left.find((mark) => mark.meaning === FEE && mark.start >= nearest.start && mark.end <= nearest.end) : undefined);
      const move = at.find((mark) => MOVES.includes(mark.meaning));
      // On the next line or behind a full stop it opens another sentence: "Available 18 400 / Charged from …".
      const verb = marks.find((mark) => mark.start >= figure.end && mark.start <= figure.end + 2 && (mark.meaning === DEBIT_DONE || mark.meaning === CREDIT_DONE) && !/[\n;]|\.\s/.test(source.slice(figure.end, mark.start)));
      if (side && 'BA'.includes(side.meaning)) {
        // "Balance ₹1,000 has been added", "SD TK 0071… -1,250,000VND": the movement stands beside the word, not under it.
        // …but "The balance on your a/c ~4415 was EUR 214.66CR" is the balance's own column.
        if (verb && !/[:=]/.test(source.slice(side.end, figure.start)) && !/^(?:cr|dr)$/i.test(source.slice(verb.start, verb.end))) return placed('m', verb.meaning);
        // …unless no other balance is printed: "Neuer Saldo zu Konto xxx253: -48,14" is an overdrawn account.
        // …and "the balance of account …34 on 01/09 was EUR -12.00 and the available one …" says itself what the figure is.
        if (figure.sign !== 0 && /\d/.test(source.slice(side.end, figure.start)) && !IT_WAS.test(source.slice(side.end, figure.start)) && next && marks.some((mark) => 'BA'.includes(mark.meaning) && mark.start >= figure.end)) return placed('m', figure.sign < 0 ? OUTGOING : INCOMING);
      }
      // "… 1.750,00 TL gönderildi. İşlem ücreti: 8,04 TL": a second sum under the fee's own name.
      const itsFee = side?.meaning === FEE && move?.meaning === DEBIT_NOUN && scanned.slice(0, order).some((other) => other.unit !== null);
      if (side && !(move && !itsFee && (side.meaning === FEE || side.meaning === REFERENCE))) return placed(side.meaning, side.meaning, side);
      // "Fee charged: 0.90", "TAX deducted 1.20": the verb belongs to the fee.
      if (move && ('dZz'.includes(move.meaning) || ('ptaVnhquylb'.includes(move.meaning) && !/[:\n]/.test(source.slice(0, move.start).trimEnd().slice(-1)))) && left.some((mark) => mark.meaning === FEE && mark.start < move.start && mark.end <= move.start + 1 && FEE_OF_IT.test(source.slice(mark.end, move.start)))) return placed(FEE, FEE);
      if (move?.meaning === CASHBACK && left.every((mark) => mark.meaning === CASHBACK || mark.end <= nearest.start - 24)) return placed(CASHBACK, CASHBACK, move);
      if (move) {
        // "Available balance after your purchase is 500": the noun does not own the figure.
        const done = left.some((mark) => mark.meaning === DEBIT_DONE || mark.meaning === CREDIT_DONE);
        const owner = left.find((mark) => 'BALDS'.includes(mark.meaning));
        if (!done && owner && !/[,:]/.test(source.slice(owner.end, figure.start))) return placed(owner.meaning, owner.meaning);
        // "Remaining current instalment: 661.79": the colon stands behind the whole label.
        if (!done && owner && 'BA'.includes(owner.meaning) && (BILL + LOAN + DUE + DEBIT_NOUN + NEUTRAL).includes(move.meaning) && /^\s(?:[\p{L}\p{M}-]+\s){0,2}$/u.test(source.slice(owner.end, move.start)) && /^\s?[:：]\s*$/.test(source.slice(move.end, figure.start))) return placed(owner.meaning, owner.meaning);
        return placed('m', move.meaning, null, move);
      }
    }
    const right = marks.find((mark) => mark.start >= figure.end - 1 && mark.end <= ceiling && (MOVES + SIDES + LIMIT).includes(mark.meaning));
    if (right) {
      const gap = source.slice(figure.end, right.start);
      // "Upphæð: 150.000 kr. Skýring: leiga": the next field's name.
      // …and so in one line: "Iznos: 12,40 USD Kurs: 117,5000 Datum: 11.10.2026".
      if ((/[.;\n]\s*$/.test(gap) || source[figure.end - 1] === '.' || (AMOUNT_LABEL.test(source.slice(Math.max(0, figure.start - 24), figure.start)) && !/\p{L}/u.test(gap))) && /^\s?:/.test(source.slice(right.end))) return placed('');
      const belongsToNext = !!next && !limitBehind(source, next, scanned[order + 2], marks) && next.start < clauses[clause].end && !/[,)]/.test(source.slice(right.end, next.start));
      if ((SIDES + LIMIT).includes(right.meaning)) { if (gap.length <= 14 && !/[,(]|\bincl/i.test(gap) && !belongsToNext) return placed(right.meaning, right.meaning, right); } else if (right.meaning === CASHBACK) { if (gap.length <= 14) return placed(CASHBACK, CASHBACK, right); } else if (!belongsToNext || gap.length <= 3) return placed('m', right.meaning, null, right);
    }
    return placed('');
  });
  return rows.map((item, order) => {
    const lead = rows[order - 1];
    if (item.role === '' && lead && 'LTBA'.includes(lead.role || '-') && lead.figure.readings[0]?.currency === item.figure.readings[0]?.currency &&
      CHANGED_TO.test(source.slice(lead.figure.end, item.figure.start))) return { ...item, role: lead.role, owner: lead.owner };
    return item.role === '' && lead?.role === 'm' && item.figure.unit !== null && lead.figure.readings[0]?.currency === item.figure.readings[0]?.currency &&
      JOINED.test(source.slice(lead.figure.end, item.figure.start)) ? { ...item, role: lead.role, owner: lead.owner, verb: lead.verb } : item;
  });
};

/**
 * "COOP 365 249,00 kr", "Køb hos Lidl 21 500 kr": a name stands before digits that a space may group. They are the shop's number as
 * easily as the amount's thousands, so the figure keeps both readings and the person is asked. Not where three digits of the currency
 * buy nothing ("KORZINKA 45 990 UZS"): there they are the amount's thousands.
 */
/** Less than a thousand of these is worth a few cents, and no payment. */
const THREE_DIGITS_BUY_NOTHING = new Set('BIF CDF COP GNF IDR IQD IRR KHR KRW LAK LBP MGA MMK MNT PYG TZS UGX UZS VND'.split(' '));
const isThousands = (figure: WorldFigure): boolean => THREE_DIGITS_BUY_NOTHING.has(figure.readings[0]?.currency ?? '');
const OPENS_A_SENTENCE = /^(?:az?|siz\p{L}{0,3}|сіз\p{L}{0,3}|сиз\p{L}{0,3}|you|vous|sie|вы|вам|ви|ön(?:ök|nek)?|вие|ние|шумо|j[ūu]s|teie|du|de|ni|te|ti|ju|u|vi|vy|pani?|із|з|у|on|the|der|die|das|ein|eine|en|ett|et|een|het|uma?|una?)$/iu;
const eitherReading = (source: string, figure: WorldFigure, marks: readonly WorldMark[], titleEnd = 0): WorldFigure => {
  if (!figure.apart) return figure;
  // "Visszaküldtél 4 300 Ft-ot Nagy Évának": what the reader gives back goes to a person, whose name carries no number.
  if (youGaveBack(`${source.slice(Math.max(0, figure.start - 80), figure.start)}¤${source.slice(figure.end, figure.end + 80)}`)) return figure;
  // "WILLYS" is the title and "1 249,00 kr med Visa" the text below it: the shop's name ended with the title.
  if (titleEnd && figure.from > titleEnd && !source.slice(titleEnd, figure.from).trim()) return figure;
  // "Insättning AB VOLVO 14 500,00 kr": who pays money in has no shop's number.
  if (marks.some((mark) => 'chiwsq'.includes(mark.meaning)) && !marks.some((mark) => 'dpnrtbjavyufk'.includes(mark.meaning))) return figure;
  const word = /(\p{Lu}[\p{L}\p{M}\d'’&.-]*)\s$/u.exec(source.slice(Math.max(0, figure.from - 32), figure.from));
  const start = word ? figure.from - word[0].length : 0;
  // "Сіз 4 560 ₸ төледіңіз", "A 4 500 Ft összegű fizetésed": "you" and "the" open a sentence, and are no shop.
  if (word && OPENS_A_SENTENCE.test(word[1]) && /(?:^|[.!?\n:])\s*$/u.test(source.slice(0, start))) return figure;
  if (!word || /[\p{L}\d]/u.test(source[start - 1] ?? ' ') || small(word[1]) || marks.some((mark) => mark.start < start + word[1].length && mark.end > start && !(mark.meaning === 'm' && /^\p{Lu}{3,}$/u.test(word[1]) && /\p{Ll}{3}/u.test(source)))) return figure;
  return { ...figure, value: null, readings: [...figure.apart, ...figure.readings] };
};
/** "10x de R$ 120,00 (total R$ 1.200,00)": the parts, and what they add up to. The purchase is the whole. */
const wholeOfParts = (source: string, placed: Placed[]): Placed[] => {
  for (const part of placed) {
    const count = Number(/(?<![\d.,])(\d{1,2})\s?[xX×]\s?(?:(?:de|of|di|von|van|à|a)\s)?$/iu.exec(source.slice(Math.max(0, part.figure.start - 12), part.figure.start))?.[1] ?? 0);
    const one = part.figure.readings[0];
    if (count < 2 || !one) continue;
    const whole = placed.find(({ figure }) => figure !== part.figure && figure.readings[0]?.currency === one.currency && Math.abs(Number(figure.readings[0].minorUnits) - count * Number(one.minorUnits)) <= count);
    if (whole) return placed.map((item) => (item === part ? { ...item, role: SUMMARY, owner: SUMMARY, by: null } : item === whole ? { ...item, role: 'm', owner: part.owner, verb: part.verb } : item));
  }
  return placed;
};

/** "Notification from CIB" as the heading, or on a line of its own as an iPhone hands it on: who writes, and no shop. */
export const WHO_WRITES = /^\s*(?:(?:(?:new|an?)\s)?(?:notification|message|alert|notice|update|note)\sfrom|(?:notification|message|avis|alerte|notificaci[oó]n|aviso|mensaje|notifica[cç][aã]o|mensagem)\sd[aeo]|(?:notifica|avviso|messaggio)\sd[ai]|(?:nachricht|mitteilung|benachrichtigung)\svon|(?:meddelande|avisering)\sfrån|(?:melding|varsel|besked)\sfra|(?:melding|bericht)\svan|(?:إشعار|رسالة|تنبيه)\s(?:جديدة?\s)?من|(?:уведомление|сообщение|оповещение)\sот|(?:сповіщення|повідомлення)\sвід|(?:notifikasi|pemberitahuan|pesan)\sdari|(?:powiadomienie|wiadomo[śs][ćc])\sz|(?:แจ้งเตือน|ข้อความ)จาก)\s[^\n]{2,40}(?=\n)/iu;
/** "Avis de prélèvement", "Aviso de compra", "Melding van betaling": behind the small word stands what the notice tells of, and nobody's name. */
const TELLS_OF_PAYMENT = new RegExp(String.raw`^\s*\p{L}+\s(?:d[aeiou]|del|dell['’]|van)\s?(?:(?:l['’]|la\s|le\s|el\s|il\s|lo\s|una?\s|tu\s|su\s|ton\s|votre\s|een\s|de\s|je\s|uw\s)\s?)?(?:` +
  String.raw`paie?ment|pr[ée]l[èe]vement|d[ée]bit|cr[ée]dit|achat|retrait|virement|d[ée]pense|op[ée]ration|transac|rembours|encaissement|d[ée]p[ôo]t|versement|` +
  String.raw`pago|pagamento|compra|cargo|abono|adeudo|recibo|ingreso|consumo|retiro|retirada|gasto|transfer|dep[óo]sito|devoluci|reembolso|estorno|saque|pix|recebimento|cobran[çcz]|operaci|opera[çc]|movimi?ento|movimenta|` +
  String.raw`acquisto|prelievo|addebito|accredito|bonifico|spesa|operazione|rimborso|versamento|transazione|betaling|afschrijving|aankoop|incasso|bijschrijving|opname|overschrijving|overboeking|terugbetaling|storting)`, 'iu');
/** "AB12CD34 Imepokelewa. Umetuma TZS 64,000 …", "Received. You have sent …": the network got the order; what became of it stands behind. */
const ACKNOWLEDGED = /^\s*(?:(?=[A-Z]*\d)[A-Z\d]{6,16}[\s.:-]+)?(?:imepokelewa|imethibitishwa|imekamilika|yamethibitishwa|confirmed|received|recebido|recibido|re[çc]ue?)\s?[.!]\s+(?=\S)/iu;
export const readWorldAlert = (told: string, context: WorldReadContext): WorldReading | null => {
  // "Never share your PIN or OTP" stands under every alert and says nothing about this one.
  const source = withoutAdvice(withoutGeneralNotes(told));
  const { text, at } = foldWithMap(source);
  const found = scanWorldMoney(source, context);
  if (!found.length) return null;
  const voices = new Set<number>();
  const every = marksIn(source, text, at, context.country, voices);
  const shops = shopWords(source, every, found, context);
  // To everything that follows, a shop's words are letters without a meaning: "Grab S$12.50" offers nothing, "FAMILY DOLLAR 1234" is no money.
  const plain = shops.reduce((rest, { start, end, status }) => (status === false ? rest : rest.slice(0, start) + rest.slice(start, end).replace(/[\p{L}\p{Nd}]/gu, (sign) => (/\p{Lu}/u.test(sign) ? 'Q' : 'q')) + rest.slice(end)), source);
  // "en REVISION TECNICA", "en CAMINO REAL": the word before the name may be read into a phrase with it.
  const said = every.filter((mark) => !shops.some(({ start, end, status, from = start }) => mark.start >= from && mark.end > start && mark.end <= end && (status || !(status === false ? 'XrHFQOPDU' : 'XrHFQO').includes(mark.meaning))));
  // "45,10 PLN" is Polish money, not Indonesia's power company.
  const answered = ACKNOWLEDGED.exec(source)?.[0].length ?? 0;
  const news = answered && said.some((mark) => mark.start >= answered && 'dcnh'.includes(mark.meaning)) ? said.filter((mark) => mark.start >= answered || !'dcnhq'.includes(mark.meaning)) : said;
  // "Notification from CIB" over the text, "แจ้งเตือนจาก KASIKORNBANK": who writes, and no word of the payment.
  const writer = WHO_WRITES.exec(context.titleEnd ? `${source.slice(0, context.titleEnd)}\n` : source)?.[0] ?? '';
  const writes = TELLS_OF_PAYMENT.test(writer) ? 0 : writer.length;
  const read = withApproved(plain, withoutPlans(plain, withNeighbours(plain, outsideNames(plain, writes ? news.filter((mark) => mark.start >= writes) : news, context.titleEnd))));
  const marks = read.filter((mark) => !(/^[A-Z]{3}$/.test(source.slice(mark.start, mark.end)) && found.some((figure) => figure.unit !== null && mark.start >= figure.start && mark.end <= figure.end)) &&
    // "Prélèvement de votre encours carte": what is owed on the card is paid off, and not summed up.
    !(mark.meaning === SUMMARY && (read.some((other) => other.meaning === CARD_PAYMENT && other.start <= mark.start && other.end >= mark.end) || (/^encours/iu.test(source.slice(mark.start, mark.end)) && ENCOURS.test(source)))));
  const figures = shops.some(({ start, end }) => found.some((figure) => figure.start < end && figure.end > start)) ? scanWorldMoney(plain, context) : found;
  if (!figures.length) return null;
  const scanned = figures.map((figure) => (figure.apart && isThousands(figure) ? figure : eitherReading(plain, figure, marks, context.titleEnd)));
  const clauses = clausesOf(text, (index) => /\p{Lu}/u.test(source[at[index]] ?? ''), (index) => scanned.some((figure) => figure.unit !== null && figure.end === at[index])).map(({ from, to }) => ({ start: at[from], end: at[to] }));
  const placed = labelsBehind(plain, marks, besideTheLimit(plain, ofTheRecord(plain, Math.max(context.titleEnd ?? 0, context.lead ?? 0), wholeOfParts(plain, placeFigures(plain, scanned, marks, clauses)))))
    // "New balance: UGX 12,640.05": the whole shillings of what is left.
    .map((item) => ((item.role === BALANCE || item.role === AVAILABLE) && item.figure.rounded ? { ...item, figure: { ...item.figure, readings: [item.figure.rounded], value: item.figure.rounded, garbled: undefined } } : item));
  const plainWord = saysNothing(voices, context.country);
  // "Migros harcaması: 249,00 TL": a shop's name opens the line, where another language puts a verb.
  const small: SaysNothing = (word) => plainWord(word) || (/^\p{Lu}/u.test(word) && !ALSO_A_WORD.test(word) && !!context.brand?.(word));
  const known: WorldReadContext = BOTHS_CARD.test(source) ? { ...context, bothsCard: true } : context;
  const whole = decide(plain, known, marks, shops, clauses, placed, small);
  const sum = whole.clause ? clauses.findIndex((clause) => clause.start === whole.clause!.start) : -1;
  if (sum < 0 || !whole.principal) return whole;
  const clauseOf = (mark: WorldMark): number => { const index = clauses.findIndex((clause) => mark.start < clause.end); return index < 0 ? clauses.length - 1 : index; };
  for (const least of [1, 4]) {
    const isLater = inLaterSentence(plain, clauses, sum, whole.principal.end, least);
    const later = new Set(marks.filter((mark) => SIDE[mark.meaning] && isLater(mark, clauseOf(mark))));
    // Its own words say so, or no other sentence names a side.
    if (!later.size || (whole.status === 'posted' && marks.some((mark) => SIDE[mark.meaning] === whole.direction && !later.has(mark) && clauseOf(mark) <= sum))) return whole;
    const first = decide(plain, known, marks, shops, clauses, placed, small, { side: 'alone', least });
    // "Betaling 249,00 kr. NORDTORVET kort *1234. Din løn er på vej": what is only likely has its side all the same.
    const side = first.direction;
    if (side === 'unknown' || (first.status !== 'posted' && (first.status !== 'likely' || side === whole.direction)) || (side === whole.direction && whole.status === 'posted')) return whole;
    // "24.90 EUR / NORTHSIDE / Salary": a line without a word of its own is told by the lines beside it.
    if (least > 1 || !first.why.some((reason) => reason === 'record' || reason === 'line')) return decide(plain, known, marks, shops, clauses, placed, small, { side, least });
  }
  return whole;
};

const SIDE: Readonly<Record<string, 'debit' | 'credit'>> = { [DEBIT_DONE]: 'debit', [DEBIT_NOUN]: 'debit', [PURCHASE]: 'debit', [CASH]: 'debit', [FEE]: 'debit', [BILL]: 'debit', [SUBSCRIPTION]: 'debit', [OUTGOING]: 'debit',
  [CREDIT_DONE]: 'credit', [CREDIT_NOUN]: 'credit', [REFUND]: 'credit', [SALARY]: 'credit', [CASHBACK]: 'credit', [INCOMING]: 'credit', [DEPOSIT]: 'credit' };
const WEIGHT: Readonly<Record<string, number>> = { [DEBIT_DONE]: 3, [CREDIT_DONE]: 3, [DEBIT_NOUN]: 2, [CREDIT_NOUN]: 2, [INCOMING]: 2.5, [OUTGOING]: 2.5, [PURCHASE]: 2, [CASH]: 2, [FEE]: 1, [REFUND]: 2.5, [SALARY]: 2.5, [BILL]: 1.5, [SUBSCRIPTION]: 1.5, [CASHBACK]: 1.2, [DEPOSIT]: 2 };
/** "С карты *1234", "z konta *1234", "*1234 kartadan": the words for "from" that are too short, or too much part of the noun, to be in the vocabulary. */
/** "89,50 € kortilla *4839", "₹895.00 … कार्ड XX4839 से": the card that a payment was made with. "On card *4839" may be where it went. */
const WITH_CARD = new RegExp([
  String.raw`(?<!\p{L})(?:with|by|using|via|mit|met|med|með|con|com|cu|avec|par|dengan|pake|pakai|με|bằng|ar|e)\s+(?:(?:your|ur|the|ihrer|deiner|der|meiner|je|uw|jouw|de|dit|din|ditt|tu|su|la|tua|sua|il|o|seu|votre|ta|anda|kamu|την|sinu|jūsu)\s+)?(?:(?:debit|credit|bank|visa|mastercard|maestro|amex|girocard)\s+)?(?:card|\p{L}*karte|girocard|\p{L}*kaart|(?:bank|pin)?pas|\p{L}*kort(?:et)?|kortinu|carta|tarjeta|cart[ãa]o|cardul|carte|cb|kartu|kad|κάρτα|thẻ|karti)(?:\s+(?:ending|ending\s+in|no\.?|nr\.?|number|terminada(?:\s+en)?|final|terminante|xx))?\s*[:#]?\s*[*•·xX.…#]*\s?\d{3,6}(?![\d.,])`,
  String.raw`(?<!\p{L})(?:korti(?:lla|llasi)|kaardiga|k[áa]rty[áa](?:val|j[áa]val)|\p{L}*kart[ąa]|\p{L}*kartou|kartic(?:o|om)|kortele|kart[ıi]yla|kart[ıi]n[ıi]zla|kartla|карт(?:ой|ою|кой|кою)|карткою|картицом|картичка)\s*(?:nr\.?|№)?\s*[*•·xX.…#]*\s?\d{3,6}(?![\d.,])`,
  String.raw`(?:कार्ड|खात[ेा]|কার্ড|হিসাব|অ্যাকাউন্ট|کارڈ|اکاؤنٹ|ਕਾਰਡ|કાર્ડ|कार्डा?|அட்டை|కార్డ్|ಕಾರ್ಡ್|കാർഡ്|කාඩ්)\S*\s+(?:\S+\s+)?[*•·xX.…#]{1,8}\s?\d{3,6}\s+(?:से|द्वारा|থেকে|দিয়ে|হতে|سے|ਤੋਂ|ਰਾਹੀਂ|થી|દ્વારા|वरून|मधून|द्वारे|மூலம்|இலிருந்து|నుండి|ద్వారా|ಮೂಲಕ|ಇಂದ|വഴി|നിന്ന്|මගින්|බාට|बाट)(?![\p{L}\p{M}])`,
].join('|'), 'iu');
const FROM_CARD = /(?<!\p{L})(?:со?|з|зі|із|s|sa|so|z|ze|iz)\s+(?:(?:ваш|тво|мо|vaš|tvoj|moj|twoj)\p{L}*\s+)?(?:карт|сч[её]т|schet|рахунк|сметк|računa|račun|kartic|kart|účtu|kont|rachunk)\p{L}*\s*(?:№|nr\.?|br\.?)?\s*[*•·xX.…#]*\s?\d{2,6}|\d{3,6}\s+(?:nolu\s+|numaralı\s+|raqamli\s+|nömrəli\s+)?(?:hesab|hesap|kart|hisob)\p{L}*[dt][ae]n(?!\p{L})/iu;
/** "To your account", "a tu cuenta", "auf Ihr Konto", "на вашу карту". */
const YOURS = /(?<!\p{L})(?:your|my|mi|tu|su|mon|votre|ton|sua|seu|teu|tua|tuo|suo|ihr\p{L}{0,2}|dein\p{L}{0,2}|mein\p{L}{0,2}|je|uw|jouw|din|ditt?|twoj\p{L}*|twój|swoj\p{L}*|vaš\p{L}*|tvoj\p{L}*|tvůj|ваш\p{L}*|тво\p{L}+|мо\p{L}{1,2}|anda|kamu|bạn|quý\s+khách)(?!\p{L})|(?:nız|niz|nuz|nüz|ınıza|inize|unuza|ünüze|ınızdan|inizden)(?!\p{L})/iu;
/**
 * A shop agent's till and a pension fund's note are not the reader's own spending or income. "DOT has hit your target price of
 * €3.86": nor is what a share or a coin costs.
 */
const NOT_THEIRS = /(?<!\p{L})(?:(?:target|alert)\s+price|price\s+(?:target|alert)|kursziel|zielkurs|(?:kurs|preis)alarm|precio\s+objetivo|alerta\s+de\s+pre(?:cio|[çc]o)|prix\s+cible|alerte\s+(?:de\s+)?prix|prezzo\s+(?:obiettivo|target)|pre[çc]o[- ]alvo|koers(?:doel|alarm)|cen[ay]\s+docelow\p{L}+|alert\s+cenowy|целев\p{L}+\s+цен\p{L}+)(?!\p{L})|(?<!\p{L})(?:оплати(?:л|в)(?:а|ла|\(а\)|\(ла\))?\s+ваш\s+(?:телефон|номер)|(?:topped\s+up|recharged)\s+your\s+(?:phone|mobile|line|number)|recarg(?:ado|[óo])\s+tu\s+(?:celular|m[óo]vil|l[íi]nea|n[úu]mero)|recarregou\s+(?:o\s+)?(?:seu|teu)\s+(?:celular|telem[óo]vel|n[úu]mero)|recharg[ée]\s+(?:votre|ton)\s+(?:t[ée]l[ée]phone|num[ée]ro|ligne|mobile))(?!\p{L})|\bfloat\s+balance\b|\b(?:epf|pf|nps|apy|pran)\b[^\n]{0,60}\bcontribution\b|\bcontribution\b[^\n]{0,80}\b(?:credited|received)\b/iu;
/** "Paid … to your credit card" and "AutoPay of … to your Visa" pay the card's bill. "Charged to your credit card" buys something. */
const PAYS_CARD = /\b(?:paid|payment|repaid|repayment|auto-?pay)\b[^\n;]{0,70}?\b(?:to|into|towards?)\s+(?:(?:your|ur|the|my)\s+(?:[\p{L}&.'-]+\s+){0,4}?(?:credit\s*card|visa|master\s?card|amex|american express|discover)|(?:(?!(?:with|by|using|via|on|from|at|through)\s)[\p{L}&.'-]+\s+){0,2}?credit\s*card)\b|\bpayment\b[^\n;]{0,70}?\b(?:posted|credited|applied|received)\b[^\n;]{0,60}?\b(?:to|for|on)\s+(?:[\p{L}&.'-]+\s+){0,3}?credit\s*card\b|(?:سداد|دفع|[إا]يداع)[^\n]{0,60}?(?:في|فى|إلى|الى|على|ل)\s*بطاق\p{L}*\s+(?:ال)?[اإ]ئتماني|(?<!\p{L})(?:(?:abono|pago|traspaso|transferencia)[^\n;]{0,60}?\s(?:a|de|en)\s(?:tu|su|la|mi)\starjeta(?:\sde\scr[eé]dito)?[^\n;]{0,40}?\sdesde\s(?:tu|su|la|mi)\scuenta|pagamento[^\n;]{0,60}?\s(?:da|de)\s(?:sua\s)?fatura\s(?:do|de|no)\s(?:seu\s)?cart[aã]o|(?:remboursement|paiement|r[eè]glement)\s(?:du solde\s)?de\svotre\scarte\sde\scr[eé]dit|paiement[^\n;]{0,60}?\sre[cç]u\s(?:sur|pour)\svotre\scarte|pagamento[^\n;]{0,60}?\s(?:saldo|estratto conto)[^\n;]{0,30}?carta\sdi\scredito|(?:zahlung|r[uü]ckzahlung|[uü]berweisung)[^\n;]{0,60}?\s(?:auf|an)\s(?:ihre|deine|die)\skreditkarte|(?:betaling|aflossing|overboeking)[^\n;]{0,60}?\snaar\s(?:je|uw|de)\s(?:creditcard|kredietkaart)|kredi\skart[ıi]\p{L}*\s(?:bor[cç]|ekstre)\p{L}*[^\n;]{0,60}?(?:[oö]de|tahsil|yat[ıi]r)|(?:погашен|оплат)\p{L}*[^\n;]{0,40}?(?:задолженност|долг|заборгован)\p{L}*[^\n;]{0,20}?карт)/iu;
/** "Repayment", "instalment", "EMI", "mensualité", "Kreditrate", "قسط": what is paid back on a loan, by its own word. */
const REPAYMENT = /repayment|instal{1,2}ment|(?<!\p{L})emi(?!\p{L})|amorti[sz]a|hire\s+purchase|mensualit|[ée]ch[ée]ance|remboursement|cuota|presta[çc]|parcela|rate(?!\p{L})|ratenzahlung|kreditzahlung|tilgung|annuit|(?<!\p{L})rat[aăy](?!\p{L})|(?<!\p{L})ratei(?!\p{L})|sp[łl]at|rambursare|aflossing|afbetaling|termijn|angsuran|cicilan|ansuran|bayaran\s+balik|взнос|вноск|внес|погашени|погаш|плат[её]ж|платіж|taks[ti]|kredi\s+[öo]demesi|قسط|[أا]قساط|किस्त|ईएमआई|কিস্তি|rejesho|marejesho|amortering|avbetalning|l[åa]nebetalning|bol[åa]nebetalning|afdrag|ydelse|avdrag|nedbetaling|termin|lyhennys|lainaer|lainanhoitoer|spl[áa]tk|r[ée]szlet|t[öo]rleszt|anuitet|otplata|δ[όο]σ|tr[ảa]\s|g[óo]p|thu\s+n[ợo]|ค่างวด|งวด|ผ่อน|ชําระ|ชำระ|返済|割賦|상환|할부|원리금|还贷|還款|供款|本息|החזר|hulog|bayad/iu;
/** The reader's own wallets and accounts, where money comes back to them: "Refund of ₹500 to Paytm Wallet". */
const OWN_WALLET = /^\s*(?:(?:(?!(?:from|on|via|by|using|von|vom|aus|de|du|desde|da|van|uit|från|fra|z|ze|din|из|с|со|от)\s)[\p{L}\p{M}\d.'’&/-]+\s+){0,4}?(?:wallet|balance|account|a\/?c|card|konto|karte|kartu|cuenta|tarjeta|compte|carte|conto|carta|conta|cart[ãa]o|rekening|kaart|upi|cash)(?!\p{L})|(?:paypal|paytm|phonepe|google\s?pay|gpay|apple\s?(?:pay|cash|card)|venmo|cash\s?app|revolut|wise|klarna|amazon\s?pay|mobikwik|stc\s?pay|urpay|visa|master\s?card|amex|gcash|maya|grabpay|m-?pesa|momo)(?!\p{L}))/iu;
/** "5 € de vuelta", "R$ 5 de volta": what comes back is never spent. */
const BACK_AGAIN = /¤\s+(?:de\s+(?:vuelta|volta)|back|zur(?:ü|ue)ck|terug|tillbaka|tilbage|tilbake|takaisin|indietro|[îi]napoi)(?!\p{L})/iu;
/** "remboursés", "terugbetaald", "zurückgezahlt": beneath a heading that names a loan, what the reader paid back on it. */
const LOAN_PAID_BACK = /(?<!\p{L})(?:rembours[ée]{1,2}s?|terugbetaald|afgelost|[åa]terbetal\p{L}+|tilbakebetalt|tilbagebetalt|zur(?:ü|ue|u)ck(?:ge|be)zahlt|getilgt|rimborsat[oaie]|reembolsad[oa]s?|devuelt[oa]s?|devolvid[oa]s?|amorti[sz]ad[oa]s?|repaid|paid\s+back|sp[łl]acon\p{L}*|splacen\p{L}*|splaten\p{L}*|otpla[ćc]en\p{L}*|vra[ćc]en\p{L}*|vrnjen\p{L}*|t[öo]rlesztve|restitu(?:it[oaie]|id[oa]s?|[ée]e?s?)|visszafizet\p{L}*|maksettu\s+takaisin|rambursat\p{L}*|погашен\p{L}*|[öo]dendi)(?!\p{L})/iu;
/** "Payment of ₹12,400 to HDFC Bank card 1234", "Bill payment … for SBI Card 1234" (CRED, PhonePe): behind "to" stands who issued the card. */
/** "…towards your loan account", "na Twój kredyt", "في حساب القرض": what was paid in went to the loan. Tested on the words in front of it. */
const TO_A_LOAN = /(?<!\p{L})(?:(?:towards?|against|into|onto|to|on|al?|para|ao|[àa]|au|sur|auf|zu|zum|op|naar|na|do|ke|kwenye|v[àa]o|на|до|по)\s+(?:(?:your|the|ur|tu|su|seu|o|votre|ton|le|dein(?:en|em)?|ihr(?:en|em)?|den|das|je|uw|tw[óo]j|pa[ńn]stwa|v[áa][šs]|tv[ůo]j|va[šs]|anda|kamu|ваш|твой|вашия|твоя)\s+)?(?:(?:personal|home|auto|car|housing|student|consumer|business)\s+)?|(?:لحساب|[إا]لى\s+حساب|في\s+حساب|لسداد)\s+)$/iu;
const PAYS_ISSUER = /(?<!\p{L})(?:payment|pmt|pymt|paid|repaid|repayment)\b[^\n;]{0,60}?\b(?:to|for|towards?)\s+(?:your\s+|ur\s+)?(?:hdfc|icici|sbi|axis|kotak|idfc|rbl|yes|indusind|federal|au|bob(?:card)?|pnb|canara|union|hsbc|citi|amex|american\s+express|standard\s+chartered|dbs|onecard|chase|capital\s+one|discover|barclay(?:s|card)|maybank|cimb|[\p{L}&.'-]{2,20}\s+bank)\s+(?:(?:bank|first|small|finance|mahindra)\s+){0,3}(?:(?!(?:on|with|using|via|from|at|in|by|arena|cent(?:er|re)|field|stadium|park|theat(?:er|re)|hall|pavilion|garden|plaza|tower)\b)\p{L}+\s+){0,2}?(?:credit\s+)?card\b/iu;
/**
 * Shorter and rarer ways to say it: "paid $120.00 to your Travel Card", "Payment … received on ABC Card-2211", "credited to
 * your Freecharge Pay Later", "PMT TO XXXXXXXXXXXX7490", "Credit Card … Credited with … Auto-Payment", and a receipt's heading:
 * "Credit Card:Payment", "بطاقة فيزا:سداد", "بطاقة ائتمان: تم السداد". A debit, gift or travel card is filled, never paid off.
 */
/** "Votre encours carte de 456,00 € a été prélevé": the month's purchases on a card that is settled later. */
const ENCOURS = /(?<!\p{L})encours\s+(?:de\s+(?:votre\s+|la\s+)?)?(?:carte|cb)(?!\p{L})[^\n;]{0,40}?\s(?:a\s+[ée]t[ée]\s+)?(?:pr[ée]lev[ée]|d[ée]bit[ée]|r[ée]gl[ée])(?!\p{L})/iu;
/** Firms that issue credit cards and are known for nothing else a person pays, and such cards by the name their bank gave them. */
const ISSUER = String.raw`(?:barclaycard|barclays\s+(?:credit\s*card|kreditkarten?)|american\s+express|amex|mbna|vanquis|newday|aqua\s+card|discover(?:\s+(?:card|bank|financial(?:\s+services)?|it))?|synchrony(?:\s+bank)?|comenity(?:\s+bank)?|(?:target\s+)?redcard|dubai\s+first|onecard|credit\s+one(?:\s+bank)?|capital\s+one|wizink|caixabank\s+payments|ics(?:\s+(?:cards|credit\s?card))?|international\s+card\s+services|viseca|swisscard|cornèrcard|cornercard|advanzia(?:\s+bank)?)`;
/** Behind such a name nothing may follow that makes another firm of it: "DISCOVER SEATTLE TOURS", "AMEX TRAVEL". */
const NAMED_TO_THE_END = String.raw`(?:\s+(?:bank|cards?|credit\s*cards?|uk|usa?|ltd|plc|europe|services?|payments?|(?:carte|card)\s+france))?(?=\s*(?:$|[.,;:)|\n])|\s+[-–—*]|\s*[*xX]+\d|\s+(?:was|has|is|on|from|via|by|ref\p{L}*|a\/c|acc\p{L}*|ending|am|le|el|il|op|den|left|tarjeta|\d{1,4})(?!\p{L}))`;
const BY_ORDER = String.raw`(?:direct\s+debit|bill\s?pay|standing\s+order|(?:sepa-?\s?)?lastschrift(?:einzug)?|einzug|dauerauftrag|pr[ée]l[èe]vement|recibo|adeudo|domiciliaci[óo]n|incasso|(?:automatische\s+)?afschrijving|addebito(?:\s+diretto)?|d[ée]bito\s+(?:autom[áa]tico|dire(?:c)?to)|autogiro|avtalegiro|betalingsservice|polecenie\s+zap[łl]aty|inkaso)`;
/** Between the two nothing but the sum, a day and small words: "Direct Debit £12.99 NETFLIX from your Amex" is Netflix's. */
const AND_ITS_SUM = String.raw`(?:[\s:.,|–—()-]|\p{Sc}|\d|(?<!\p{L})(?:aed|aud|brl|cad|chf|czk|dkk|eur|gbp|nok|nzd|pln|sek|usd|kr|k[čc]|z[łl]|to|for|an|a|à|de|di|do|da|von|van|naar|aan|f[üu]r|til|till|na|paid|payment|of|[üu]ber|par|per|pour|por|al|od|was|sent|wurden?)(?!\p{L}))*?`;
/**
 * "Direct Debit ¦ £128.00 to BARCLAYCARD", "Your $640.20 payment to AMERICAN EXPRESS was sent", "Lastschrift ¦ 88,10 EUR an Nordbank Kreditkarte",
 * "口座振替のお知らせ ¦ 楽天カード 45,210円": what the card owes, paid from an account at another bank. Tested on the whole text: the heading
 * says half of it.
 */
const PAYS_ANOTHERS_CARD: readonly RegExp[] = [
  new RegExp(String.raw`(?<!\p{L})(?:paid|payments?|pmt|pymt|bill\s?pay|direct\s+debit|standing\s+order)(?!\p{L})[^\n;]{0,70}?\s(?:to|for|towards?)\s+(?:your\s+)?${ISSUER}${NAMED_TO_THE_END}`, 'iu'),
  new RegExp(String.raw`(?<!\p{L})${BY_ORDER}(?!\p{L})${AND_ITS_SUM}(?<!\p{L})${ISSUER}(?!\p{L})(?!\s+(?:travel|seattle|shop|store|cafe|tours?)(?!\p{L}))`, 'iu'),
  new RegExp(String.raw`^\s*${ISSUER}(?!\p{L})${AND_ITS_SUM}(?<!\p{L})${BY_ORDER}(?!\p{L})(?![^\n;]{0,40}\sat\s)`, 'iu'),
  new RegExp(String.raw`(?<!\p{L})${BY_ORDER}(?!\p{L})${AND_ITS_SUM}(?:(?!(?:mit|sur|with|con|en|on|op|met|auf|a|your|votre|ihre[rn]?|deine[rn]?|tu|su|uw|je|la|le|sua|tua|din|from|von|vom|desde|dal|van)\s)[\p{L}&.'’-]+\s+){0,3}?(?:kreditkarten?(?:abrechnung)?|credit\s*cards?|creditcard|kredietkaart|cart[ãa]o\s+de\s+cr[ée]dito|tarjeta\s+de\s+cr[ée]dito|carte\s+de\s+cr[ée]dit|carta\s+di\s+credito|kart[ay]\s+kredytow(?:a|ej))(?!\p{L})(?!\s*(?:ending|[*•]))`, 'iu'),
  /(?:口座振替|口座引き?落と?し?|自動振替|自動引き?落と?し?)[^。]{0,40}?(?<!デビット|プリペイド|ギフト|ポイント|キャッシュ)カード(?!ローン|番号|(?:の)?ご?利用|でのお?支払)|(?<!デビット|プリペイド|ギフト|ポイント|キャッシュ)カード(?!ローン|番号|(?:の)?ご?利用|でのお?支払)[^。\n]{0,30}?引き?落と(?:されました|しされました|しました)/u,
  // "INR 3,100.00 debited A/c no. XX0221 12-10-26 NORTH CREDIT CARD BILLPAY"
  // "Rs.299 paid to JIO … Get 5% back when you make a credit card bill payment" is an offer behind another payment.
  /(?<!\p{L})(?:debited|paid)(?!\p{L})(?![^\n;]{0,60}?(?<!\p{L})(?:earn|get|win|enjoy|save|cash\s?back|offers?|rewards?)(?!\p{L}))[^\n;]{0,60}?(?<!\p{L})credit\s?card\s+bill\s?pay(?:ment)?(?!\p{L})/iu,
  // "Rs.5,200.00 debited from A/c XX1111 … to SBI CARD": the company is called so.
  /(?<!\p{L})(?:paid|payments?|transferred|transfer|debited|sent)(?!\p{L})[^\n;]{0,80}?\s(?:to|towards?)\s+(?:your\s+)?(?:sbi|bob|hdfc|icici|axis|kotak|rbl)\s?cards?(?!\p{L})/iu,
  // "تم سداد مبلغ 640 ريال لبطاقة النخبة الائتمانية *1234": to the card, by its name. "… ببطاقة …", "… من بطاقة …" is what paid.
  /(?<!\p{L})(?:سداد|تسديد|دفع)\s+(?:مبلغ\s+)?(?:[\d٠-٩][\d٠-٩.,٬٫]*\s?\p{L}[\p{L}.]*\s+)?(?:ل|[إا]لى\s+(?:ال)?)بطاق[ةه]\s+(?:\p{L}+\s+){0,3}?(?:ال)?[إا]ئتماني?[ةه]?(?!\p{L})/u,
  // "…debited for Rs 2,750.00 on 12-Oct-26; CreditCard Payment. UPI …": what it was for, in a sentence of its own.
  /[;|]\s*credit\s?card\s+(?:bill\s+)?payment\s*(?:[.;|]|$)/iu,
];
/** "your account", and not "your balance is …", which every bank adds, whoever paid. */
const YOURS_BUT_NO_BALANCE = /(?<!\p{L})your(?!\p{L})(?!\s+(?:(?:available|avl|current|new|updated|total|a\/?c|account)\s+)*bal(?:ance)?(?!\p{L}))/iu;
/** A bill told in fields, with American Express in the one for the service or the biller, and the sum on a line of its own. In "البطاقة: …", in "وسيلة الدفع: …" or behind "ببطاقة" it is what another bill was paid with, and so it is under "المفوتر: شركة الشمال". */
const PAYS_AMEX = /^(?![^]*(?:مفوتر|جه[ةه]|خدم[ةه]|مزود)[ \t]?[:：][ \t]?(?!(?:\p{L}+[ \t]+){0,2}[أا]مري?كان)[\p{L}\d])\P{L}*(?:تم\s+)?(?:سداد|تسديد|دفع)\s+(?:ال)?فاتور[ةه][^;]{0,60}?(?<!(?<!\p{L})(?:ب(?:ال)?|(?:بواسط[ةه]|عبر|من|باستخدام|على|في|طريق|خلال)\s(?:ال)?)بطاق\p{L}{1,3}\s(?:ال\p{L}+\s|من\s)?)(?<!بطاق\p{L}{1,3}\s?[:：]\s?(?![^]*(?:^|\s)من(?:\s+(?:ال)?حساب\p{L}*)?\s?[:：]\s?[*•xX\d]))(?<!(?:طريق|وسيل|[أا]دا)[ةه]\s+(?:ال)?(?:دفع|سداد)\s?[:：]?\s?)(?<!(?:ال)?(?:دفع|سداد)\s+(?:بواسط[ةه]|عبر|من\s+خلال)\s?[:：]\s?)(?<!(?<!\p{L})(?:ب|(?:بواسط[ةه]|عبر|باستخدام|عن\s+طريق)\s))[أا]مري?كان\s+[إا]كسبر?يس(?!\p{L})|^\P{L}*(?:تم\s+)?(?:سداد|تسديد|دفع)\s+(?:مبلغ\s+)?(?:[\d٠-٩][\d٠-٩.,]*\s?\p{L}+\s+)?(?:ل|[إا]لى\s+(?:ال)?)بطاق\p{L}{1,3}\s+(?:ال\p{L}+\s+)?[أا]مري?كان\s+[إا]كسبر?يس(?!\p{L})/u;
const A_BANKS_SHORT_NAME = /(?<!\p{L})bank(?!\p{L})|^(?:hdfc|icici|sbi|axis|kotak|idfc(?:\s+first)?|rbl|yes|indusind|federal|au|bob|pnb|canara|hsbc|citi|amex|standard\s+chartered|scb|dbs)$/iu;
/** "Rs.8,400.00 debited from A/c XX0221 … to NORTH BANK CREDIT CARD": whose card it is stands before the word. "… to a shop with your credit card" is a purchase. */
const TO_ITS_CREDIT_CARD = /(?<!\p{L})(?:paid|payments?|pmt|pymt|transferred|transfer|debited|sent)(?!\p{L})(?:[ \t]*\n)?[^\n;]{0,80}?\s(?:to|towards?|for\s+(?:the\s+)?payments?\s+of)\s+(?:your\s+)?((?:(?!(?:with|using|via|by|from|on|at|in|for|the|a|an|and)\s)[\p{L}&.'’-]+\s+){1,6}?)credit\s*card(?!\p{L})(?!\s+(?:coffee|company|co|processing|services?|shop|cent(?:er|re))(?!\p{L}))/iu;
/** Cards that a shop and a bank issue together, and banks that bear a word of a shop: what is paid to them is the card's bill. */
const BOTHS_CARD = /\s(?:to|for|towards?)\s+(?:your\s+)?(?:amazon\s+(?:pay|prime|store|chase|rewards?)|costco|target|walmart|best\s+buy|home\s+depot|macy['’]?s|kohl['’]?s|lowe['’]?s|sam['’]?s\s+club|flipkart\s+(?:axis|sbi)|swiggy\s+hdfc|myntra\s+kotak|airtel\s+axis|irctc|bpcl|ola\s+(?:money\s+)?sbi|paytm|makemytrip\s+icici|samsung\s+axis|tata\s+neu|talabat\s+adcb|lulu\s+adcb|noon\s+(?:one\s+)?(?:enbd|emirates)|emirates|etihad|air\s+(?:india|arabia)|marriott\s+bonvoy|skywards|fly\s?dubai|al\s?-?fursan)(?!\p{L})/iu;
/** What a shop's own words have become ("QQQQ", readWorldAlert). */
const A_HIDDEN_SHOP = /^Q[Qq.&'’-]*(?:\s[Qq][Qq.&'’-]*)*$/;
/** Shops the brand list knows only with a second word, since the first alone may mean something else. */
const SHOP_BY_AN_EVERYDAY_WORD = /^(?:noon|lulu|spinneys|nesto|viva|jarir|panda|othaim|danube|tamimi|extra|nahdi|jahez|herfy)$/iu;
/** What is no name of a bank by itself: "TESCO BANK", "ASDA MONEY". */
const NO_BANK_ALONE = /^(?:bank(?!\p{L})|(?:money|pay|finance|financial|direct|card)$)/iu;
const ISSUERS_NAME = new RegExp(String.raw`^\s*${ISSUER}\s*$`, 'iu');
const ORDERED = new RegExp(String.raw`(?<!\p{L})${BY_ORDER}(?!\p{L})`, 'iu');
/** "to pay your NatWest Mastercard", "payment of $96.40 for Citi Custom Cash": the card by its own name. */
const PAYS_CARD_BY_NAME = /\bto\s+pay\s+(?:off\s+)?(?:your|the|my)\s+(?:[\p{L}&.'’-]+\s+){0,3}?(?:master\s?card|visa|amex|barclaycard)(?!\p{L})|\bpayment\s+of\s+(?:[A-Z]{2,3}\$?\s?|\p{Sc}\s?)?\d[\d.,]*(?:\s?[A-Z]{3})?\s+(?:to|for|towards?)\s+(?:your\s+)?(?:chase|citi|capital\s+one|wells\s+fargo|td|rbc|cibc|bmo|scotiabank|amex)\s+(?:(?!(?:on|with|using|via|from|at|in|by|arena|cent(?:er|re)|field|stadium|park|theat(?:er|re)|hall|pavilion|garden|plaza|tower)\b)\p{L}+\s+){0,3}?(?:freedom|sapphire|slate|(?:double|custom|active)\s+cash|quicksilver|venture|savor|visa|master\s?card|amex)(?!\p{L})/iu;
/**
 * "Credit card payment of SGD 75.20 to NORTH SERVICES", "Creditcardbetaling ¦ € 64,30 bij NOORDWINKEL": paid with the card, as soon as a shop is
 * named. Without one the same words are the card's bill. "Pago de tarjeta" is no such word: in Mexico the bill itself is paid at a shop's till.
 */
const CREDIT_PAYMENT = /(?<!\p{L})(?:(?:credit|charge)\s?card\s+payment|(?:visa|master\s?card|amex)\s+payment|credit\s?card-?\s?betaling|kredietkaart-?\s?betaling|kredit\s?karten-?\s?zahlung|kredit\s?korts?-?\s?(?:betaling|betalning)|(?:pembayaran|bayaran)\s+(?:dengan\s+)?(?:kartu|kad)\s+kredit|thanh\s+to[áa]n\s+(?:b[ằa]ng\s+)?th[ẻe]\s+t[íi]n\s+d[ụu]ng|kredi\s+kart[ıi]\s+(?:(?:bor[çc]|ekstre)\s+)?[öo]deme(?:si|n[ıi]z))(?!\p{L})/iu;
/** "to NORTH PARTNERSHIP CARD": a card, whoever's name it bears. "to NANDOS card 4412" was paid with it. */
const A_CARD_ITSELF = /^\s*(?:\p{Lu}[\p{L}\d&.'’-]*\s+){0,5}(?:\p{Lu}*CARD|Card)(?!\p{L})(?!\s+\p{Lu}{2})(?!\s*(?:ending|[*•xX#.]*\s?\d{4}))/u;
/** "BİM'de": Türkiye's grocer. Mozambique has a bank of that name. */
const GROCER_NAMED_LIKE_A_BANK = /^B[İI]M$/u;
/** "NORTHSHOP'ta kredi kartı ödemesi 450 TL": the shop has its "at" behind it. "12 Ekim'de" is a day, "İzmir'de" a town, and "Üsküdar'da bulunan şubemizden" a branch of the bank. */
const AT_IN_TURKISH = /(?<![\p{L}\d'’])(?!(?:TL|TRY|Ocak|[ŞS]ubat|Mart|Nisan|May[ıi]s|Haziran|Temmuz|A[ğg]ustos|Eyl[üu]l|Ekim|Kas[ıi]m|Aral[ıi]k|Pazartesi|Sal[ıi]|[ÇC]ar[şs]amba|Per[şs]embe|Cuma(?:rtesi)?|Pazar|[İI]stanbul|Ankara|[İI]zmir|Bursa|Antalya|Adana|Konya|Gaziantep|Mersin|Kayseri|Eski[şs]ehir|Diyarbak[ıi]r|Samsun|Denizli|Trabzon|Kocaeli|Sakarya|Mu[ğg]la|Bal[ıi]kesir|T[üu]rkiye)(?!\p{L}))(\p{Lu}[\p{L}\d.&-]*(?:\s+\p{Lu}[\p{L}\d.&-]*){0,3})['’][dt][ae](?!\p{L})(?!\s+(?:bulunan|yer\s+alan))(?![^\n]{0,30}(?:[şs]ube|ATM))/u;
/** "Credit card payment of ¤ to NORTH FINANCE from account XXX1234": a card pays at a shop, and an account pays the card. */
const OUT_OF_AN_ACCOUNT = /(?<!\p{L})(?:from\s+(?:(?:your|my|the)\s+)?(?:\p{L}+\s+){0,2}?(?:a\/c|acc(?:oun)?t|che(?:ck|que|qu)ing|savings|current)|(?:van|von|vom|fr[åa]n?|dari|t[ừu])\s+(?:\p{L}+\s+){0,2}?(?:\p{L}*rekening|\p{L}*konto\p{L}*|akaun|t[àa]i\s+kho[ảa]n)|hesab[ıi]n[ıi]zdan)(?!\p{L})/iu;
/** A name that is a card's or a bank's own, whoever is asked: "to DBS Credit Card 1234", "at any BANK branch". */
const NAME_OF_A_CARD = new RegExp(String.raw`^(?:the\s+)?${ISSUER}(?!\p{L})(?!\s+\p{L})|(?<!\p{L})(?:cards?|cc|visa|master\s?card|amex|bank\p{L}*|loan|account|freedom|sapphire|slate|quicksilver|venture|savor|atm|c?cdm|cabang|branch|kartu|kad|kredit|kart[ıi]?|thẻ|the(?=\s+t[íi]n(?!\p{L}))|kaart|karte|konto|rekening)(?!\p{L})`, 'iu');
/** "¦ $23.50 COUNTDOWN": nothing but a name behind the sum. */
const NAME_BEHIND_SUM = /^[\s:|,–—-]{1,4}(\p{Lu}[\p{L}\p{M}\d.'’&-]*(?:\s+\p{Lu}[\p{L}\p{M}\d.'’&-]*){0,3})\s*(?:$|[.,;\n])/u;
const NO_CREDIT_CARD = String.raw`(?!(?:debit|prepaid|gift|travel|transit|sim|store|loyalty|metro|oyster|using|with|by|via|at|from|through)\b)`;
const PAYS_CREDIT: readonly RegExp[] = [
  new RegExp(String.raw`\b(?:[Pp]aid|[Pp]ayments?|[Pp]mt|[Pp]ymt|[Rr]epaid|[Rr]epayment|[Aa]uto-?[Pp]ay(?:ment)?)\b[^\n;]{0,70}?\b(?:to|into|towards?|for)\s+your\s+(?!(?:Debit|Prepaid|Gift|Travel|Transit|SIM|Store|Loyalty|Metro|Oyster)\b)(?:\p{Lu}[\p{L}\d&.'’-]*\s+){1,4}Card\b`, 'u'),
  new RegExp(String.raw`\b(?:payment|pmt|pymt)\b[^\n;]{0,60}?\b(?:posted|credited|applied|received|rec['’]?d)\b[^\n;]{0,30}?\b(?:to|for|on|towards?)\s+(?:your\s+)?(?:${NO_CREDIT_CARD}[\p{L}&.'-]+\s+){0,3}?${NO_CREDIT_CARD}(?:card|cc)\b(?![^\n;]{0,50}\bat\s+\p{L})`, 'iu'),
  new RegExp(String.raw`\b(?:credited|paid|pay|payments?|repay\p{L}*|received)\b[^\n;]{0,70}?\b(?:to|towards?|for|on|pay)\s+(?:your\s+)?(?:outstanding\s+)?(?:${NO_CREDIT_CARD}[\p{L}&.'-]+\s+){0,3}?(?:pay\s?later|paytm\s+postpaid|credit\s+line|line\s+of\s+credit)\b`, 'iu'),
  /\b(?:pmt|payment)\s+to\s+(?:[xX*•]{12}\d{4}|\d{4,6}[xX*•]{5,8}\d{4})(?!\d)|\bcredit\s+card\b[^\n;]{0,60}?\bcredited\b[^\n;]{0,40}?\b(?:auto-?\s?)?(?:re)?payment\b/iu,
  /^\s*(?:(?:credit|charge)\s+card|visa|master\s?card|amex)\s*[:–-]\s*(?:bill\s+)?(?:re)?payment(?!\s+(?:declined|failed|due|at)\b)(?!\p{L})/iu,
  /^\s*بطاق[ةه]\s+(?:ال)?(?:[إا]ئتماني[ةه]|فيزا|ماستر\s?كارد)\s*:\s*(?:تأكيد\s+)?(?:ال)?سداد/u,
  /(?:تسديد|سداد)\s+(?:حساب\s+|رصيد\s+|مستحقات\s+|مديوني[ةه]\s+)?(?:ال|لل)?بطاق(?:تك|تكم|[ةه])\s*(?:ال|لل)?[اإ]ئتمان/u,
  /(?<!\p{L})(?:pago|abono)\s+(?:mensual|m[íi]nimo|total|autom[áa]tico|domiciliado)\s+(?:de|a)\s+(?:tu|su|la|mi)\s+tarjeta(?!\p{L})|(?<!\p{L})халва\s+погашен/iu,
  // "Pagaste $450.00 a tu tarjeta de crédito", "Hizo un abono de … a su tarjeta", "Payment to card account **2211".
  /(?<!\p{L})(?:pagaste|abonaste|has\s+(?:pagado|abonado)|(?:hizo|hiciste|realiz(?:aste|[óo])|efectu(?:aste|[óo]))\s+un\s+(?:pago|abono))(?!\p{L})[^\n;]{0,60}?\sa\s+(?:tu|su|la|mi)\s+tarjeta(?!\s+(?:de\s+(?:d[ée]bito|regalo|transporte)|prepago))(?!\p{L})/iu,
  /^\s*(?:re)?payment\s+to\s+(?:your\s+)?(?:credit\s+)?card(?:\s+account)?\s*[*•xX#]*\s?\d/iu,
  // "Your payment of $249.00 to your Quicksilver card / Barclaycard was successful", "Tu pago de $249.00 a tu tarjeta Nu fue exitoso": a card by its own name.
  /\b(?:[Yy]our|[Aa])\s+(?:(?:[A-Z]{2,3}\$?\s?|\p{Sc}\s?)?\d[\d.,]*(?:\s?[A-Z]{3})?\s+)?payment\b[^\n;]{0,40}?\sto\s+your\s+(?!(?:[Dd]ebit|[Pp]repaid|[Gg]ift|[Tt]ravel|[Tt]ransit|SIM|[Ss]tore|[Ll]oyalty|[Mm]etro|[Oo]yster)(?!\p{L}))(?:(?:\p{Lu}[\p{L}\d&.'’-]*\s+){1,4}(?:card|Visa|Mastercard|Amex)|\p{Lu}\p{L}{1,14}card)(?!\p{L})/u,
  /(?<!recibi\p{L}{1,4}\s+un\s+)(?<!recibido\s+un\s+)(?<!\p{L})pago\s+(?:de|por)\s[^\n;]{0,40}?\sa\s+(?:tu|su|la|mi)\s+(?:tarjeta(?!\s+(?:de\s+(?:d[ée]bito|regalo|transporte)|prepago))|\p{L}{2,14}card)(?!\p{L})/iu,
  /(?<!\p{L})(?:paiement|r[eè]glement|versement|virement)[^\n;]{0,60}?\s(?:vers|sur|pour)\s(?:votre|ta)\scarte\sde\scr[eé]dit(?!\p{L})|(?<!\p{L})pagamento[^\n;]{0,60}?\s(?:para\s+o|ao)\s+(?:seu\s+|teu\s+)?cart[aã]o\sde\scr[eé]dito(?!\p{L})/iu,
  // "Your Apple Card payment of $249.00 was successful": no shop behind the sum. "Monzo Flex payment made": what was bought before is paid off.
  /\b[Yy]our\s+(?!(?:[Dd]ebit|Visa|Mastercard|[Bb]ank|[Pp]repaid|[Vv]irtual|[Oo]nline)(?!\p{L}))(?:\p{Lu}[\p{L}&.'’-]*\s+){1,3}[Cc]ard\s+payment\s+(?:of|for)\s+(?:[A-Z]{2,3}\$?\s?|\p{Sc}\s?)?\d[\d.,]*(?:\s?[A-Z]{3})?\s+(?:was|has|is)(?!\p{L})/u,
  /(?<!\p{L})Monzo\s+Flex\s+payment(?!\p{L})/iu,
  // "You've paid $85.00 off your credit card", "£120.50 has left your account to pay your credit card", "… AutoPay payment for Citi Double Cash".
  /\bpa(?:id|yment|ying)\b[^\n;]{0,40}?\soff\s+(?:your|the|my)\s+(?:[\p{L}&.'’-]+\s+){0,3}?(?:card|\p{L}{2,14}card)(?!\p{L})|\bto\s+pay\s+(?:off\s+)?(?:your|the|my)\s+(?:[\p{L}&.'’-]+\s+){0,3}?credit\s*card(?!\p{L})|\bpayment\s+(?:to|for|towards?)\s+(?:your\s+)?(?:chase|citi|capital\s+one|wells\s+fargo|td|rbc|cibc|bmo|scotiabank|amex)\s+(?:(?!(?:on|with|using|via|from|at|in|by|arena|cent(?:er|re)|field|stadium|park|theat(?:er|re)|hall|pavilion|garden|plaza|tower)\b)\p{L}+\s+){0,3}?(?:freedom|sapphire|slate|(?:double|custom|active)\s+cash|quicksilver|venture|savor|visa|master\s?card|amex)(?!\p{L})/iu,
  // "Barclaycard ¦ £120.50 Direct Debit paid", "Direct Debit to AMERICAN EXPRESS": a firm that has nothing but cards takes what the card owes.
  /^\s*(?:barclaycard|american\s+express|amex|mbna|vanquis|capital\s+one|newday)(?!\p{L})(?![^]{0,90}?\sat\s)[^]{0,60}?(?<!\p{L})direct\s+debit(?!\p{L})|(?<!\p{L})direct\s+debit(?!\p{L})[^\n;]{0,40}?\s(?:to|for)\s+(?:barclaycard|american\s+express|amex|mbna|vanquis|capital\s+one|newday)(?!\p{L})/iu,
  // "Credit Card **1234" over "Payment of QAR 200.00 received", "Discover Card: Pymt received on your acct ending in 4410".
  /^\s*credit\s+card\s*[*•.xX#]*\s?\d{2,6}\s*[:\n–-]+\s*(?:re)?payment\s+of\s[^\n;]{0,40}?\sreceived(?!\p{L})|^\s*(?:discover|amex|american\s+express|barclaycard|mbna|vanquis)(?:\s+card)?\s*[:\n–-]+\s*(?:(?:we(?:['’]ve|\s+have)?\s+)?(?:received\s+)?your\s+)?(?:pymt|pmt|payment)\s(?:[^\n;.]{0,40}?\s)?(?:received|posted|was\s+credited)(?!\p{L})|^\s*بطاق[ةه]\s+(?:ال)?[إا]ئتماني[ةه]\s*[*•.xX#]*\s?\d{2,6}[^\n]{0,20}\n[^\n]{0,20}(?:استلام|استلمنا)\s+(?:ال)?(?:دفع|سداد)/iu,
  // The month's bill of the card by its own name, in the languages where it is no single word of the vocabulary.
  /(?<!\p{L})(?:(?:visa|master\s?card|amex|kredit\s?karten?)[\s-]{0,2}(?:umsatz)?(?:ab)?rechnung|(?:ab)?rechnung\s+(?:ihrer|deiner|der|zu\s+(?:ihrer|deiner))\s+(?:\p{L}+[\s-])?(?:kredit\s?karte|visa|master\s?card)|(?:incasso|afrekening|rekening)\s+(?:van\s+(?:uw|je)\s+)?(?:credit\s?card|kredietkaart)|(?:credit\s?card|kredietkaart)\s?(?:afrekening|uitgaven|incasso|staat)|sp[łl]ac\p{L}*\s+(?:zad[łl]u[żz]eni\p{L}*\s+(?:na\s+)?)?kart\p{L}*\s+kredytow\p{L}*)(?!\p{L})/iu,
  /(?<!\p{L})(?:(?:liquidaci[óo]n|extracto|resumen|recibo|deuda)\s+(?:mensual\s+)?de\s+(?:la|tu|su|mi)\s+tarjeta|pag(?:aste|[óo])\s[^\n;]{0,40}?\sde\s+(?:tu|su|la)\s+tarjeta\s+de\s+cr[ée]dito[^\n;]{0,30}?\sdesde\s+(?:tu|su|la)\s+cuenta|fatura\s+(?:do|de|no)\s+(?:seu\s+|teu\s+)?cart[ãa]o|estratto\s+conto\s+(?:(?:della|di)\s+)?(?:(?:tua|sua)\s+)?carta|saldo\s+(?:di\s+[^\n;]{1,20}?\s)?(?:della|di)\s+(?:(?:tua|sua)\s+)?carta|kredi\s+kart\p{L}*[^\n;]{0,40}?\sbor[çc]\p{L}*[^\n;]{0,40}?\s[öo]den\p{L}*)(?!\p{L})/iu,
  /信用卡(?:\p{L}{0,2}?(?:还款|還款|账单|賬單|帳單)|款|費)|(?<!\p{L})(?:دفع|سداد|تسديد)\s[^\n;]{0,40}?(?:فاتور[ةه]|مستحقات|كشف|رصيد)\s+(?:ال)?بطاق\p{L}*\s+(?:ال)?[اإ]ئتمان|(?<!\p{L})(?:استلام|استلمنا|وصول)\s+(?:ال)?(?:دفع(?:[ةه]|تك|تكم)|سداد)\s[^\n;]{0,40}?\s(?:لل?|على\s+|[إا]لى\s+)بطاق\p{L}*/u,
  ENCOURS, PAYS_CARD_BY_NAME,
];
/** "… ΠΕΡΙΓΡΑΦΗ: DIRECT DEBIT CREDIT CARDS": what the order paid, in a sentence of its own. */
/**
 * "Your payment of $12.40 to SPOTIFY was charged to your credit card", "Pago de 12,40 EUR a SPOTIFY con cargo a tu tarjeta": the card
 * paid somebody. Its own bill is nobody's but the bank's.
 */
const PUT_ON_CARD = /(?<!\p{L})(?:charged|billed|debited|cargo|cargad[oa]|carg[óo]|d[ée]bit[ée]e?|imput[ée]e?|port[ée]e?|factur[ée]e?|lan[çc]ad[oa]|debitad[oa]|addebitat[oa]|afgeschreven)\s+(?:to|on|against|a|en|sur|[àa]|au|n?o|na|ao|sulla|alla|van)\s+(?:(?!(?:accounts?|a\/c|cuenta|compte|conto|conta|rekening)(?!\p{L}))[\p{L}&.'’-]+\s+){0,4}?(?:card|\p{L}{2,14}card|visa|amex|tarjeta|carte|cart[ãa]o|carta|kredietkaart)(?!\p{L})/iu;
/** "Payment of $12.40 to SPOTIFY was posted to your Discover card": somebody else is named as the one who was paid. */
const NAMED_ON_CARD = /\bpayment\s+(?:(?:of|for)\s+(?:[A-Z]{2,3}\$?\s?|\p{Sc}\s?)?\d[\d.,]*(?:\s?[A-Z]{3})?\s+)?to\s+(?!(?:your|the|my|card|credit|chase|citi|capital|discover|amex|american|barclaycard|wells|bank|bofa|td|rbc|cibc|bmo)(?!\p{L}))[\p{L}\d][^\n;]{0,40}?\s(?:was|has|is)\s[^\n;]{0,40}?\s(?:to|on)\s+(?:your|the|my)\s+(?:[\p{L}&.'’-]+\s+){0,4}?(?:card|\p{L}{2,14}card|visa|amex)(?!\p{L})/iu;
/** "Sua fatura de R$ 120,50 foi paga", "Sua fatura de outubro no valor de …": in a Brazilian bank's app a bill of nobody's is the card's own. */
const NUBANKS_BILL = /(?<!\p{L})sua\s+fatura\s+(?:de\s+(?:janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+)?(?:(?:de|no\s+valor\s+de)\s+(?:R?\$|¤|\d)|(?:foi|est[áa])\s+pag)/iu;
const CARDS_BY_ORDER = /(?<!\p{L})(?:direct\s+debits?|standing\s+orders?)\s+(?:of\s+|to\s+|for\s+)?(?:your\s+)?credit\s+cards?(?!\p{L})(?!\s*(?:ending|no\b|[*xX•]))/iu;
/** "Payment received AED 300.00 using your debit card": the customer's own card paid the shop. "… towards your card" pays the card. */
const PAID_BY_CARD = /\bpayment\b[^\n]{0,60}?\breceived\b(?![^\n]{0,60}?\b(?:towards?|to|into|in|on|against|for)\s+(?:your|ur|the)\s+(?:\p{L}+\s+){0,3}?card\b)[^\n]{0,60}?\b(?:using|with|by|via|through)\s+(?:your\s+|ur\s+|the\s+)?(?:\p{L}+\s+){0,2}?card\b/iu;
/** "Salary … paid to employee RAJESH KUMAR from your business account": told to the one who pays the wages. */
/** A card that is owed for: what comes in on it pays the bill. */
const CREDIT_CARD = /(?<!\p{L})(?:credit\s*cards?|tarjeta\s+de\s+cr[ée]dito|cart[ãa]o\s+de\s+cr[ée]dito|carte\s+de\s+cr[ée]dit|card(?:ul)?\s+de\s+credit|carta\s+di\s+credito|kredit\s?karten?|kreditn\p{L}+\s+kart\p{L}+|kart\p{L}*\s+kredytow\p{L}+|кредитн\p{L}+\s+карт\p{L}*|kredi\s+kart\p{L}*|kredit\s?kort\p{L}*|luottokort\p{L}*|hitelk[áa]rty\p{L}*|πιστωτικ\p{L}+\s+κάρτ\p{L}+|kartu\s+kredit|kad\s+kredit|thẻ\s+tín\s+dụng|[הבל]?כרטיס\s+ה?אשראי|[لب]?بطاق\p{L}*\s+(?:ال)?[إا]ئتمان\p{L}*)(?!\p{L})|信用卡|クレジットカード|신용카드|บัตรเครดิต|क्रेडिट\s+कार्ड|ক্রেডিট\s+কার্ড/iu;
/** The field that holds the price in the money of the shop's country. */
const IN_SHOPS_MONEY = /(?<!\p{L})(?:(?:foreign|original|overseas)\s+(?:currency\s+)?amount|(?:amount|value|price)\s+in\s+(?:the\s+)?(?:foreign|original|local|transaction)\s+currency|foreign\s+currency|(?:fremd|original)(?:w[äa]hrungs)?betrag|betrag\s+in\s+(?:der\s+)?(?:fremd|original|landes)w[äa]hrung|montant\s+(?:d['’]origine|en\s+devises?(?:\s+[ée]trang[èe]res?)?)|(?:importe|monto|valor)\s+(?:original|en\s+(?:divisa|moneda\s+(?:extranjera|original|local))|em\s+moeda\s+(?:estrangeira|original|local))|importo\s+(?:originale|in\s+(?:divisa|valuta(?:\s+(?:estera|originale))?))|(?:oorspronkelijk|origineel)\s+bedrag|kwota\s+(?:oryginalna|w\s+walucie(?:\s+(?:transakcji|obcej|oryginalnej))?)|сумма\s+в\s+(?:иностранной\s+)?валюте(?:\s+(?:операции|покупки|транзакции))?|orijinal\s+tutar|yabanc[ıi]\s+para(?:\s+tutar[ıi])?|(?:ال)?مبلغ\s+(?:ال[أا]جنبي|ال[أا]صلي|بالعملة\s+(?:ال[أا]جنبية|ال[أا]صلية|المحلية)))\s*(?:is|was|of)?\s*[:=–-]?\s*$/iu;
/** Words for a payment of any kind: a transfer is "an online payment" and "a transaction" as well. */
const WITH_A_CARD = /^\s(?:visa|master\s?card|maestro|dina|amex|mir|мир|дина)\s(?:kartic(?:om|o)|kart(?:ou|ą|o)|картицом|картичка|карт(?:ой|ою|кой|кою)|карткою|картка)(?!\p{L})/iu;
const ANY_PAYMENT = /^(?:(?:online|mobile|instant)[\s-]+payments?|online[\s-](?:betaling|zahlung)|(?:online\s+)?transactions?|transacci[óo]n|transa[çc][ãa]o|transazione|transakcija|трансакција|transaksi|trx|pagos?\s+m[óo]vil|pagamento|paiement(?:\s+en\s+ligne)?|plat[ăa]\s+online|оплата|oplata)$/iu;
/** "credited to MARIVIC ANDRADA's account", "deposited into Tom Brown’s wallet". */
const PAYEES_ACCOUNT = /(?<!\p{L})(?:credited|deposited|paid|sent|transferred|added|remitted|posted)\s+(?:in)?to\s+(?!your|Your|YOUR|you |the |our )\p{Lu}[\p{L}.'’ -]{1,48}?['’][sS]\s+(?:\p{L}+\s+){0,2}(?:accounts?|a\/c|acct?|wallet|card)(?!\p{L})/u;
/** "BHD 6.400 credited to the beneficiary's IBAN BH00… from your account": at its other end. */
const TO_BENEFICIARY = /(?<!\p{L})(?:credited|deposited|paid|sent|transferred|remitted)\s+(?:in)?to\s+(?:the\s+|your\s+)?(?:beneficiary|payee|recipient|receiver)(?!\p{L})/iu;
/** "تم إيداع مبلغ حوالتكم … في حساب المستفيد": the same, and with digits behind it that account may be the reader's. */
const TO_ARABIC_BENEFICIARY = /(?<!\p{L})(?:(?:في|فى|[إا]لى|الي)\s|ل)حساب\sالمستفيد(?!\p{L}|\s?[:：]?\s?[*•xX.-]*\d)/u;
/** "ingresados en la cuenta de Marta Ruiz", "credited to the account of MARTA BERG": put into somebody's account, by name and without its digits. */
const A_HOLDER = String.raw`(\p{Lu}(?:\.|[\p{L}\p{M}'’-]*)(?:\s\p{Ll}{1,3})?(?:\s\p{Lu}[\p{L}\p{M}'’.-]*){1,4})`;
/** The digits of the account behind the name: then it may as well be the reader's. A day, a reference and a phone's number are none. */
const NO_DIGITS = String.raw`(?![\p{L}\p{M}/]|(?:\s\p{Lu}[\p{L}\p{M}'’.-]*){0,3}[ \t]*[,(–-]?[ \t]*(?:(?:[Aa]\/?[Cc]|[Aa][Cc][Cc](?:(?:[Oo][Uu][Nn])?[Tt])?|[Nn][Oo]|[Nn][Rr]|[Nn][°º]|(?:ending|ENDING)(?:\s+(?:in|with|IN|WITH))?|[Xx]+)[.:]?[ \t]*){0,3}[*•xX#.…-]*\d{3,8}(?![\d.,/:-]?\d))`;
const SOMEBODYS_ACCOUNT = new RegExp(String.raw`(?<!\p{L})(?:(?:[Ee]n|[Aa])\sla\scuenta\sde|(?:[Nn]a|[Àà]|[Pp]ara\sa)\sconta\sd[eoa]|(?:[Ss]ul|[Aa]l)\sconto\sdi|(?:[Aa]uf|[Ii]n)\s(?:das\s)?[Kk]onto\s(?:von|der|des)|[Dd]em\s[Kk]onto\s(?:von|der|des)|(?:[Ss]ur|[Aa]u|[Vv]ers)\s(?:le\s)?compte\sd[eu]|(?:to|into|in)\s(?:the\s)?(?:[Aa]ccount|a\/c|A\/[Cc])\sof|(?:[Oo]p|[Nn]aar)\sde\srekening\svan|[Nn]a\s(?:konto|rachunek)(?:\sodbiorcy)?|(?:[Pp]å|[Tt]ill?)\s(?:kontot|kontoen|konto)\s(?:för|for|till?|tillhörande|tilhørende)|στον\sλογαριασμό\s(?:του|της)|ke\srekening\s(?:a\.\s?n\.?|atas\snama|milik)|vào\stài\skhoản\scủa)\s${A_HOLDER}${NO_DIGITS}`, 'u');
/** "på Marta Bergs konto", "Elif Kaya hesabına": the name stands first. */
const HOLDERS_ACCOUNT = /(?<!\p{L})(?:(?:[Pp]å|[Tt]il)l?\s(\p{Lu}[\p{L}'’-]+\s\p{Lu}[\p{L}'’-]+s)\s(?:konto|bankkonto)|(\p{Lu}[\p{L}'’-]+\s\p{Lu}[\p{L}'’-]+)\s[Hh]esab[ıi]na)(?!\p{L})/u;
/** "credited to MEERA NAIR on 12-10-2026": who got it, by name alone. */
const CREDITED_TO = new RegExp(String.raw`(?<!\p{L})(?:[Cc]redited|CREDITED|[Dd]eposited|DEPOSITED|[Rr]emitted)\s(?:in)?to\s(?:(?:Mr|Mrs|Ms|Miss|MR|MRS|MS)\.?\s)?${A_HOLDER}${NO_DIGITS}`, 'u');
/** "في حساب خالد عمر": Arabic has no capitals, so the name has to be a person's, and no kind of account. */
const ARABIC_HOLDER = /(?<!\p{L})(?:(?:في|فى|[إا]لى|الي)\s|ل)حساب\s(?:(?:المستفيد|العميل|السيد|السيد[ةه])\s)?((?!ال|(?:رقم|بنك|مصرف|شرك[ةه]|م[ؤو]سس[ةه]|مدى|راتب|توفير|جاري?|استثمار\p{L}*|وديع[ةه]|عميل\p{L}*|بطاق\p{L}*|محفظ\p{L}*|خارجي|داخلي|[آا]خر|[أا]خرى|لدى|في|من|برقم|بتاريخ|بمبلغ|ببنك|عبر|تاريخ)(?!\p{L}))\p{Script=Arabic}{2,}(?:\s\p{Script=Arabic}{2,}){1,3}?)(?=\s*(?:$|[.,،\n]|\s(?:في|بتاريخ|يوم|من|رقم\s+العملية|المرجع)(?!\p{L})))/u;
/** "на счёт Марты Берг", "на картку Олега Д.": the first name ends as whose account it is. */
const IN_THE_GENITIVE = /(?<!\p{L})[Нн]а\s(?:сч[её]т|карту|рахунок|картку)\s(\p{Lu}\p{Ll}*[аяыиії]\s(?:\p{Lu}\p{Ll}*[аяыиії]\s)?\p{Lu}(?:\.|\p{Ll}+))(?![\p{L}\d]|\s?[*•(,]?\s?[*•xX.]*\d{3,6}(?!\d))/u;
/** A kind of account, or the bank that keeps it. */
const KIND_OF_ACCOUNT = /(?<!\p{L})(?:ahorros?|cheques?|n[óo]mina|d[ée]bito|cr[ée]dito|valores|inversi[óo]n|corri?ente|poupan[çc]a|pagamentos?|investimentos?|dep[óo]sitos?|risparmio|titoli|giro\p{L}*|tagesgeld\p{L}*|spar\p{L}*|osobist\p{L}*|oszcz\p{L}*|walutow\p{L}*|firmow\p{L}*|\p{L}*bank\p{L}*|banco|banca|banque|caixa|caja|card|carte|tarjeta|vadesiz|vadeli|maa[şs]|birikim|yat[ıi]r[ıi]m|d[öo]viz|alt[ıi]n|kumbara|esnek|ortak|hesap|tl|usd|eur|l[öo]n|\p{L}*банк\p{L}*|вклад\p{L}*|накоп\p{L}*|кредит\p{L}*)(?!\p{L})/iu;
/** "from your account": what leaves there is no salary of the reader's. "Salarisbetaling … aan Felix de Wit van je rekening" is one they pay. */
const OUT_OF_YOUR_ACCOUNT = /(?<!\p{L})(?:(?:from|out\sof)\syour\s(?:\p{L}+\s){0,2}?(?:a\/c|acc(?:oun)?t?)|(?:von|aus)\s(?:ihrem|deinem)\s(?:\p{L}+\s)?\p{L}*konto|van\s(?:je|uw|jouw)\s(?:\p{L}+\s)?\p{L}*rekening|från\sditt\s(?:\p{L}+\s)?\p{L}*konto|fra\s(?:din|dit|ditt)\s(?:\p{L}+\s)?\p{L}*konto|desde\s(?:tu|su)\scuenta|de\s(?:tu|su)\scuenta|dal\s(?:tuo|suo)\sconto|(?:depuis|de)\s(?:votre|ton)\scompte|z\s(?:twojego|pana|pani|państwa)\s(?:\p{L}+\s)?(?:rachunku|konta)|со?\s(?:вашего|твоего)\sсч[её]та|з\s(?:вашого|твого)\sрахунку|din\scontul\s(?:dvs|dumneavoastr\p{L}*|tău)|από\sτον\sλογαριασμό\sσας|z\s(?:vašeho|vášho|tvého|tvojho)\súčtu|s\s(?:vašeg|vašega|tvog|tvojega)\sračuna|d[ea]\s(?:sua|tua)\sconta|dari\srekening\sanda|daripada\sakaun\sanda|hesab[ıi]n[ıi]zdan|tililt[äa]si|a\ssz[áa]ml[áa]j[áa]r[óo]l)(?!\p{L})|(?:^|[^\u0620-\u064a])من\sحساب(?:ك|كم)(?![\u0620-\u064a])/iu;
/** "salary for your maid", "إلى السائق": whoever keeps a household pays them. Tested on all that stands before the sum too. */
const TO_STAFF = /(?<!\p{L})(?:to|for)\s(?:your|the|my)\s(?:driver|maid|house(?:maid|keeper|help)|nanny|cook|gardener|helper|cleaner|domestic\s(?:worker|helper|staff))s?(?!\p{L})|(?<!\p{L})(?:(?:[إا]لى|الي)\s|ل)(?:ال)?(?:لعامل|عامل|لسائق|سائق|لخادم|خادم|لمربي|مربي)[ةه]?(?!\p{L})/iu;
/** "رواتب العمالة المنزلية", "Driver salary": the same, unless the text says that it came in: then the reader is the driver. */
const STAFF_WAGES = /(?<!\p{L})(?:(?:to|for)\s(?:driver|maid|house(?:maid|keeper|help)|nanny|cook|gardener|helper|cleaner|domestic\s(?:worker|helper|staff))s?|(?:driver|maid|housemaid|housekeeper|nanny|cook|gardener|helper|cleaner|domestic\s(?:worker|helper|staff)|household\s(?:staff|worker))['’]?s?['’]?\s(?:salar(?:y|ies)|wages?))(?!\p{L})|(?<!\p{L})(?:ال)?(?:راتب|رواتب|[أا]جر|[أا]جور)\s(?:ال)?(?:سائق|عامل|عمال|خادم|مربي|طباخ|حارس|مزارع|بستاني)\p{L}{0,3}(?!\p{L})/iu;
/** "إضافة راتب": put onto the account, at the head of the text or of a line. */
const ADDED_IN_ARABIC = /(?:^|\n)\P{L}*(?:تمت?\s+)?(?:ال)?[إا]ضاف[ةه](?!\p{L})/u;
/** "to ANIL KUMAR a/c XX1234", "إلى الراجحي *1234": a name, and behind it the digits of an account that may be the reader's. */
const NAME_THEN_DIGITS = /^[ \t:："'’«“(]*(?:(?!(?:from|von|vom|desde|del?|da|dal|van|du|depuis|fr[åa]n|fra|z|ze|из|со?|од|від|od|ut|via|on|am|le|el|by|with|من|عن)[ \t])[\p{L}\p{M}.'’-]+[ \t]+){1,5}?(?:(?:[Aa]\/?[Cc]|[Aa][Cc][Cc](?:(?:[Oo][Uu][Nn])?[Tt])?|[Nn][Oo]|(?:ending|ENDING)(?:[ \t]+(?:in|with|IN|WITH))?)[.:]?[ \t]*){0,3}[*•xX#.…-]*\d{3,8}(?!\d)/u;
/** "from ACME LTD", and not "from A/C XX1234": the money is somebody else's. */
const AN_ACCOUNT_AHEAD = /^(?:(?:your|my|the|own)\s)?(?:a\/?c|acc(?:oun)?t?|card|savings|current|salary|checking|wallet)(?!\p{L})/iu;
/** "Get 5% back when you make a credit card bill payment", "Get ₹20 back on your next …". */
const ON_OFFER = /(?<!\p{L})(?:earn|get|win|enjoy|save|cash\s?back|offers?|rewards?)(?!\p{L})/iu;
/** "from PNB A/c XX1111", "from HARBOR BANK CHECKING 1111": a bank's name, and behind it the digits of an account it keeps. */
const BANK_THEN_ACCOUNT = /^[ \t:]*((?:(?!(?:to|credited|for(?!\s+africa(?!\p{L}))|into)[ \t])[\p{L}&.'’-]+[ \t]+){1,4}?)(?:a\/?c|acc(?:oun)?t|acct|checking|chequing|savings|current|wallet)[.:]?[ \t]*(?:(?:no|ending|in|with)[.:]?[ \t]*){0,2}[*•xX#.…-]*\d{3,8}(?!\d)/iu;
/** "from Orange Everyday", "from Club Lloyds", "from Everyday Saver": an account with a name of its own, and nobody who paid. */
export const AN_ACCOUNTS_NAME = /(?<!\p{L})(?:every\s?day|savers?|savings?|current|che(?:ck|qu)ing|classic|gold|silver|platinum|premier|premium|club|basic|select|rewards?|flex\p{L}*|smart|easy|complete|access|advantage|main|joint|spend(?:ing)?|bills|acc(?:oun)?ts?|isa|pots?|offset|transaction|direct|student|plus|ultimate|maximi[sz]er|goals?|debit|credit|card|visa|master\s?card)(?!\p{L})/iu;
/** "من حساب الراتب": out of the account the wages come to. The first as it ends with the word, for one mark of it. */
const FROM_THE_WAGES_ACCOUNT = /(?<![\u0620-\u064a])من\s+حساب\s+(?:ال)?(?:راتب|رواتب|معاش)/u;
const FROM_WAGES_ACCOUNT = new RegExp(`${FROM_THE_WAGES_ACCOUNT.source}[\\u0620-\\u064a]*$`, 'u');
const INTO_WAGES_ACCOUNT = /(?<!\p{L})من\s+(?:ال)?حساب\s+(?:ال)?(?:راتب|جاري?|توفير|[إا]دخار)[\s\d*]{1,14}(?:[إا]لى\s+|ل)(?:ال)?حساب\s+(?:ال)?راتب$/u;
const OUT_OF_WAGES_ACCOUNT = /(?<!\p{L})(?:din|de(?:\s+la)?|depuis|desde|da|dal|van(?:af)?|from|ze?|со?|з|із|von|vom|fr[åa]n?)\s+(?:(?:your|votre|ton|tu|su|tuo|vostro|uw|je|jouw|sua|tua|ihrem|deinem|di[nt]|ditt|twojego|swojego|вашего|вашого)\s+)?(?:cont(?:ul)?|compte|cuenta|conta|conto|account|rekening|konta|konto|rachunku|сч[её]та|рахунку)\s+(?:(?:de|di|du|do|pentru)\s+)?(?:salar\p{L}*|salaires?|paie|n[óo]mina|sal[áa]rio|stipendi[oa]|wages?|payroll|salaris\p{L}*|loon|wynagrodze\p{L}*|зарплат\p{L}*)$/iu;
/** "da Conta Corrente", "dari Tahapan BCA", "z Konta Osobistego", "من حساب التوفير", "from OWealth Balance": what the money left, in any language, and nobody who paid. */
export const LEFT_BEHIND = /(?<!\p{L})(?:balance|wallet|purse|pocket|vault|cash|lite|ch(?:e)?[ck]k|ckg|sav|bus(?:iness)?|cuentas?|saldo\p{L}*|monedero|contas?|carteira|compte|livret|solde|portefeuille|conto|portafoglio|\p{L}*kont(?:o|a|os|u|em)?|rachun\p{L}*|\p{L}*rekening|tabungan|tahapan|dompet|hesa[bp]\p{L}*|bakiye\p{L}*|c[üu]zdan\p{L}*|cont(?:ul)?|soldul?|[úu][čc]\p{L}+|\p{L}*sz[áa]ml\p{L}*|\p{L}*tili(?:lt[äa]|st[äa]|lle|n)?|\p{L}*сч[её]т\p{L}*|баланс\p{L}*|карт\p{L}*|кошел\p{L}*|рахун\p{L}*|гаман\p{L}*|λογαριασμ\p{L}*|akaun|ví|t[àa]i\s?kho[ảa]n)(?!\p{L})|^(?:ال)?(?:رصيد|حساب|محفظ|بطاق|صندوق|توفير|جاري|راتب|[إا]?دخار|[إا]ستثمار|وديع)|บัญชี|กระเป๋า|口座|[账帳]|余额|계좌|통장|지갑|잔액/iu;
/** Two names one bank prints alike: capitals throughout, a capital each, or a script that has none. */
const howWritten = (name: string): string | null => {
  // "MARTA BERG Acct No: 1111": the word for the account behind the name is no part of it.
  const words = name.trim().replace(/(?:\s+(?:acc?(?:oun)?t?|no|ending))+$/iu, '').split(/\s+/);
  return words.every((word) => !/[\p{Lu}\p{Ll}]/u.test(word)) ? 'plain' : words.every((word) => !/\p{Ll}/u.test(word)) ? 'capitals' :
    words.every((word) => /^\p{Lu}[\p{Ll}\p{M}.'’-]*$/u.test(word)) ? 'capital each' : null;
};
/** "from Mobile App", "from ATM": by which way, and not by whom. */
const A_CHANNEL = /(?<!\p{L})(?:app|atm|c?cdm|banking|branch|mobile|internet|online|web(?:site)?|kiosk|machine|counter|portal)(?!\p{L})/iu;
/** "Перевод 52 000 ₽ Марте Б.": the bank shortens the surname of whoever was paid. */
const TO_AN_INITIAL = /^\s?\p{Lu}\p{Ll}{2,14}\s\p{Lu}\.(?!\p{L})/u;
/** "Elif Kaya hesabına", "Nagy Anna részére": the word for "to" stands behind both names. */
const BEHIND_BOTH_NAMES = /(?:^|[\s:(])(\p{Lu}[\p{L}'’-]+\s\p{Lu}[\p{L}.'’-]+)\s(?:hesab[ıi]na|r[ée]sz[ée]re|sz[áa]m[áa]ra|jav[áa]ra)$/u;
const PAYS_WAGES = /(?<!\p{L})(?:(?:to|for)\s(?:your\s|the\s)?(?:employees?|staff)|(?:staff|employees?['’]?s?|team)\s(?:salar(?:y|ies)|wages|payroll)|(?:a|para)\s(?:tu|su|tus|sus|el|la|los)?\s?(?:emplead[oa]s?|trabajador(?:a|es|as)?)|(?:ao|à|aos|às|para)\s(?:o\s|a\s)?(?:seus?\s|suas?\s)?(?:funcion[áa]ri[oa]s?|colaborador(?:a|es|as)?)|(?:à|a|aux|de|pour)\s(?:votre|vos)\s(?:salari[ée]|employ[ée])\p{L}*|(?:al|ai|alla)\s(?:tuo\s|suo\s|tuoi\s|suoi\s)?dipendent[ei]|(?:an|für)\s(?:ihren?\s|deinen?\s|den\s)?mitarbeiter\p{L}*|aan\s(?:uw\s|je\s)?(?:medewerker|werknemer)s?|(?:сотрудник|работник|працівник)(?:у|ам|ові|а)|(?:[çc]al[ıi][şs]an|personel)(?:[ıi]n[ıi]za|a|e)|kepada\s(?:karyawan|pekerja)|(?:from|desde|da|depuis|dal|dalla|von|vom|van)\s(?:your\s|the\s|la\s|tu\s|su\s|sua\s|votre\s|le\s|ihrem\s|deinem\s|uw\s|je\s|suo\s|tuo\s)?(?:business\s(?:a\/c|acc|acct|account)|cuenta\s(?:de\s)?empresa|conta\s(?:pj|empresarial|da\sempresa)|compte\s(?:pro|professionnel|entreprise)|conto\saziendale|gesch[äa]ftskonto|zakelijke\srekening))(?!\p{L})|(?:إلى|الى|لل?)\s?(?:ال)?موظف|من\sحساب\s(?:الشركة|الشركه|المنشأة|المنشاة|المؤسسة)/iu;
/** "Example a/c..123456 paid balance", "For example, GBP 25.00 has been …", "مثال: …" at the head of a sentence: how such a message would read, not one. */
const EXAMPLE = new RegExp(String.raw`(?:^|[.!?:;(\n]\s*)(?:(?:[Ff]or|FOR)\s+(?:example|EXAMPLE|instance)|e\.\s?g\.|(?:Example|EXAMPLE|example)(?=\s*[:,]|\s+(?:a|A)\/(?:c|C)|\s+\p{Ll})|(?:[Pp]or|[Pp]ar|[Pp]er|[Aa]d|[Dd]e|[Zz]um|[Tt]ill?|[Ff]or|[Nn]a)\s+(?:ejemplo|exemplo|exemple|esempio|exemplu|Beispiel|exempel|eksempel|przykład)(?!\p{L})|z\.\s?B\.|` +
  String.raw`(?:Ejemplo|Exemplo|Exemple|Esempio|Exemplu|Beispiel|Voorbeeld|Przykład|Příklad|Príklad|Primjer|Példa|Exempel|Eksempel|Esimerkki|Örnek|Contoh|Пример|Приклад|Παράδειγμα)\s*[:：]|(?:Bijvoorbeeld|Například|Napríklad|Na primjer|Például|Esimerkiksi|Örneğin|Misalnya|Halimbawa|Ví dụ|Например|Наприклад|Για παράδειγμα)(?!\p{L})|` +
  String.raw`例えば|例如|例\s*[:：]|예를\s?들어|예시?\s*[:：]|ตัวอย่าง|(?:على سبيل ال)?مثال(?!\p{L})|לדוגמה|דוגמה\s*[:：]|उदाहरण|উদাহরণ)`, 'u');
/** "USD 50.00 (approx.)", "about $50.00", "ca. 45 €", "约58.00元": nobody books an amount that is only near. "(approx. AED 183.65)" speaks of the next figure. */
const NEARLY = String.raw`(?:approx(?:\.|imate(?:ly)?|(?!\p{L}))|est(?:\.|imated?)|roughly|environ|env\.|aprox(?:\.|imad[ao](?:mente)?|(?!\p{L}))|circa|ca\.|zirka|ungefähr|ongeveer|około|примерно|ориентировочно|приблизно|yaklaşık|تقريبا[ًّ]?|大约|大約)`;
const NEAR_BEHIND = new RegExp(String.raw`^\s?\(?\s?${NEARLY}\s?\)?(?!\s*(?:\p{Sc}|\p{L}{2,3}\.?)?\s?\p{Nd})`, 'iu');
const NEAR_AHEAD = new RegExp(String.raw`(?:(?<!\p{L})(?:${NEARLY}|about|around|unos|unas|cerca de|около)\s?|(?<![契予条])[约約]\s?|(?<!\p{L})약\s?|[~≈≃]\s?)$`, 'iu');
/** A country behind the amount, written as card schemes write it, and then the card: where the payment was made. */
const ABROAD = /^\s+in\s+\p{Lu}{2,}(?:\s+\p{Lu}{2,}){0,3}\s+(?:on|with|using|from)\s/u;
/** "Paid into their account ending 4821", "sur son compte", "إلى حسابه": the account of somebody else. */
const THEIRS = new RegExp(String.raw`(?<!\p{L})(?:(?:to|into|in|on)\s+(?:their|his|her|somebody(?:\s+else)?['’]s|someone(?:\s+else)?['’]s|another\s+(?:person|customer)['’]s)\s+(?:\p{L}+\s+){0,3}?(?:accounts?|a\/c|acct|card|wallet)|(?:sur|dans|à)\s+(?:son|leur)\s+compte|auf\s+sein\s+Konto|op\s+(?:zijn|haar|hun)\s+rekening|(?:till?|på)\s+(?:hans|hennes|hendes|deras)\s+konto|` +
  String.raw`na\s+(?:jego|jej|ich)\s+(?:konto|rachunek)|на\s+(?:его|е[её]|их|його|її|їх)\s+(?:сч[её]т|карту|рахунок))(?!\p{L})|(?:[إا]لى|في|ل)\s?حساب(?:ه|ها|هم)(?!\p{L})`, 'u');
/** "JOAO recebeu R$ 50,00 de você": what somebody received from the reader has left the reader. */
const FROM_YOU = /(?<!\p{L})(?:from you(?!r)|de voc[êe]s?|de (?:ti|usted(?:es)?)|(?<!vien(?:t|nent)\s)de (?:vous|toi|(?:ta|votre) part)|da te|von (?:dir|ihnen|euch)|van (?:jou|u)|od (?:ciebie|pan[ai]|pa[ńn]stwa)|(?:от|від) (?:вас|тебя|тебе)|sizden|senden|dari (?:anda|kamu)|daripada anda|t[ừu] b[ạa]n|(?:från|fra) (?:dig|deg)|frá (?:þér|yður)|sinulta|teiltä|kutoka kwako|de la (?:tine|dvs|dumneavoastr[ăa])|od (?:tebe|teba)|t[őo]led|[öo]nt[őo]l|nuo (?:j[ūu]s[ųu]|tav[ęe]s)|sinult|teilt|s[əe]nd[əe]n|sizd[əe]n|сізден|сенден|сизден|sizdan|sendan|танаас|από (?:εσ[άέ]ς|εσένα|σένα))(?!\p{L})|من[كّ](?:م)?(?![\u0620-\u064a])|从您|從您|來自您|来自您|从你|從你|来自你|來自你|თქვენგან|შენგან|ձեզ(?:ա)?նից|քեզ(?:ա)?նից|(?<!\p{L})(?:ממך|מכם)(?!\p{L})|(?<!\p{L})(?:از\s+شما|آپ\s+(?:سے|کی\s+طرف\s+سے))(?!\p{L})|आपसे|आपकी\s+ओर\s+से|আপনার\s+(?:কাছ\s+)?থেকে|உங்களிடமிருந்து|あなたから|お客様から|(?:회원님|고객님)(?:으로부터|에게서)|จาก(?:คุณ|ท่าน)(?![\u0e00-\u0e7f])/iu;
/** "You've successfully sent …", "Du hast 50,00 € an Konto 9012 gesendet": the reader did it, with other words between the two halves. */
const YOU_SENT = /(?<!\p{L})(?:you(?:['’]ve|\s+have)?\s+(?:(?:successfully|just|already|now|recently)\s+){1,2}(?:sent|transferr?ed|wired|remitted|paid)|(?:du hast|sie haben|hast du|haben sie)(?!\p{L})(?:(?!\.\s)[^!?\n]){0,90}?(?<!\p{L})(?:gesendet|gesandt|geschickt|(?:ü|ue|u)berwiesen|transferiert|(?:be|ge)zahlt)|(?:je hebt|jij hebt|u hebt|u heeft|heb je|hebt u|(?<=(?:^|[.!:\n]\s*)(?:(?:vandaag|gisteren|zojuist|zonet|net|vanochtend|vanmiddag|vanavond|vannacht|daarmee|hiermee|eerder|onlangs|nu|inmiddels|(?:op|om|in|met|via|bij|aan|voor|van(?:af)?|uit|sinds|tijdens|deze)\s[^.!?\n]{1,40}?)\s)?)heeft u)(?!\p{L})(?:(?!\.\s)[^!?\n]){0,90}?(?<!\p{L})(?:gestuurd|verstuurd|verzonden|overgemaakt|overgeboekt|betaald)|(?:vous avez|tu as)\s+(?:(?:bien|déjà|deja|correctement)\s+){1,2}(?:envoy|vir|transf[ée]r|pay)[ée]e?s?|hai\s+(?:(?:appena|già|gia|correttamente)\s+){1,2}(?:inviato|trasferito|bonificato|pagato))(?!\p{L})|(?<!회원|고객)님(?:에게|께)\s?[^\n]{0,30}?(?:을|를)?\s?(?:보냈|송금했|이체했)|[您你](?:已(?:经|經)?)?(?:成功)?(?:尾[号號]\d{3,4}[^，,。\n向给給]{0,30})?(?:向|给|給)[^，,。\n]{0,40}?(?:转账|轉賬|轉帳|汇款|匯款|转出|轉出|付款|支付|过数|過數)|你(?:畀|俾|轉|過|付|比)咗\s?(?:HK)?[$＄]?\s?\d/iu;
/**
 * "£20.00 was sent to you by Alex", "Ana te ha enviado 30,00 €": somebody else sent it and the reader is the one it
 * reached. `¤` stands where the amount is printed: only words right beside it count, so "a code was sent to you" does not.
 */
const PAPER = String.raw`(?!(?:receipts?|statements?|codes?|bills?|invoices?|confirmations?|details?|cop(?:y|ies)|reminders?|requests?|cards?|pins?|otps?|links?|notices?|vouchers?|coupons?|points)(?!\p{L}))`;
const SUM_OF = String.raw`[\s:]*(?:(?:an?\s+(?:payment|transfer|amount)|un\s+(?:virement|paiement|montant|pago|bonifico)|una\s+(?:transferencia|cantidad)|uma\s+transfer[êe]ncia|la\s+somme|een\s+bedrag|einen\s+betrag|сумму|(?:ال)?مبلغ)\s+(?:(?:of|de|d['’]|di|van|von|por)\s*)?)?¤`;
const SENT_BY = String.raw`(?:sent|transferr?ed|paid|gifted|wired|remitted|forwarded)`;
const SENT_TO_READER = new RegExp([
  String.raw`¤\s+(?:${PAPER}[\p{L}-]+\s+){0,4}?(?:${SENT_BY}|given)\s+to\s+(?:you|u)(?!\p{L})(?!\s*(?:&|and)\s)`,
  String.raw`(?:${SENT_BY}|gave)\s+¤\s+to\s+(?:you|u)(?!\p{L})(?!\s*(?:&|and)\s)`, String.raw`${SENT_BY}\s+to\s+you${SUM_OF}`,
  // "You were paid £45.60 by ACME LTD", "Jane transferred you £20.00", "Vous avez été payé 250,00 €", "Marco ti ha pagato 25,00 €": paid, and not paying.
  String.raw`(?<!\p{L})you(?:\s+(?:were|got|have\s+been|had\s+been)|['’]ve\s+been)\s+(?:just\s+|now\s+)?(?:paid|wired|reimbursed)(?!\s+(?:back\s+)?(?:for|with)\s)[^.!?\n¤]{0,24}¤`, String.raw`(?:transferr?ed|wired|remitted|forwarded)\s+you${SUM_OF}`,
  String.raw`(?:du\s+wurdest|sie\s+wurden)\s+(?:\p{L}+\s+){0,2}(?:be|aus|ausbe)?(?:zahlt|gezahlt)(?!\p{L})[^.!?\n¤]{0,24}¤`, String.raw`(?:tu\s+as|vous\s+avez)\s+(?:bien\s+)?été\s+(?:pay|rémunér)ée?s?(?!\p{L})[^.!?\n¤]{0,24}¤`,
  String.raw`(?:has|ha)\s+sido\s+pagad[oa]${SUM_OF}`, String.raw`(?:sei|siete|è)\s+stat[oaie]\s+pagat[oaie]${SUM_OF}`, String.raw`(?:ti|le|vi)\s+ha(?:nno)?\s+pagato${SUM_OF}`,
  String.raw`voc[êe]\s+foi\s+pag[oa](?!\p{L})${SUM_OF}`, String.raw`pagou\s+¤\s+(?:para|a)\s+(?:você|voce|ti)(?!\p{L})`, String.raw`(?:je|jij|u)\s+bent\s+(?:uit)?betaald(?!\p{L})${SUM_OF}`,
  // German, Dutch, Afrikaans
  String.raw`¤\s+(?:(?:wurden?|sind|ist)\s+)?(?:von\s+[^.!?\n¤]{2,40}?\s+)?an\s+(?:dich|sie|euch)\s+(?:gesendet|gesandt|geschickt|(?:ü|ue|u)berwiesen|gezahlt|transferiert)`,
  String.raw`(?:hat|haben)\s+(?:dir|ihnen|euch)\s+(?:gerade\s+|soeben\s+|eben\s+)?¤\s+(?:gesendet|gesandt|geschickt|(?:ü|ue|u)berwiesen|gezahlt|transferiert)`,
  String.raw`¤\s+(?:(?:is|zijn|werd|werden)\s+)?(?:naar|aan|na)\s+(?:jou|je|u)\s+(?:overgemaakt|overgeboekt|gestuurd|verstuurd|verzonden|betaald|gestort|oorgeplaas|oorbetaal|gestuur)`,
  String.raw`(?:sendet|schickt|(?:ü|ue|u)berweist|zahlt)\s+(?:dir|ihnen|euch)\s+(?:gerade\s+)?¤`, String.raw`auf\s+(?:deine[mr]|ihre[mr])\s+[\p{L}\d-]+\s+(?:sind|ist)\s+(?:jetzt\s+)?¤\s+mehr`, String.raw`(?:stuurt|betaalt)\s+(?:je|jou|u)\s+¤|maakt(?:e)?\s+¤\s+(?:naar\s+(?:je|jou|u)|aan\s+(?:je|jou|u))\s+over`,
  String.raw`(?:heeft|hebben)\s+¤\s+(?:naar|aan)\s+(?:je|jou|u)\s+(?:gestuurd|verstuurd|overgemaakt|overgeboekt|betaald)`, String.raw`(?:heeft|hebben)\s+(?:je|jou|u)\s+(?:zojuist\s+|net\s+)?¤\s+(?:gestuurd|verstuurd|overgemaakt|overgeboekt|betaald|terugbetaald)(?!\s+(?:bij|aan|naar)\s+(?!(?:je|jouw|uw)\s))`,
  // Icelandic, Haitian Creole, Papiamento
  String.raw`(?:(?:sendi|borgaði|greiddi|millifærði|endurgreiddi)\s+(?:þér|yður)|(?:hefur\s+)?(?:sent|borgað|greitt|millifært)\s+(?:þér|yður))\s+¤`, String.raw`(?:lagði|lögðu|millifærði|hefur\s+lagt)\s+¤\s+inn\s+á\s+(?:þig|(?:reikninginn\s+)?(?:þinn|hjá\s+þér)|reikning\p{L}*\s+þinn\p{L}*)`,
  String.raw`(?:voye|transfere|peye|bay|remèt|renmèt)\s+¤\s+(?:ba|bay|pou)\s+(?:ou|w)(?!\p{L})`, String.raw`(?:voye|transfere|peye|bay|remèt|renmèt)\s+(?:ba\s+)?(?:ou|w)\s+¤`, String.raw`a\s+(?:manda|transfer[íi]|paga|pagá)\s+(?:¤\s+(?:pa|na)\s+bo|(?:pa\s+)?bo\s+¤)(?!\p{L})`, String.raw`het\s+vir\s+jou\s+¤\s+(?:gestuur|oorgeplaas|oorbetaal|betaal)`,
  // the Nordic languages and Finnish
  String.raw`(?:skickat|skickade|skickar|swishat|swishade|swishar|betalat|betalade|betalar|överfört|överförde|sendt|sendte|sender|overført|overførte|betalt|betalte|vippset|vippet|vippser|overfører)\s+(?:¤\s+(?:till?)\s+(?:dig|deg)(?!\p{L})|(?:dig|deg)\s+¤)`,
  String.raw`¤\s+(?:(?:har|er|ble|blev|blei)\s+)?(?:skickats|swishats|betalats|överförts|sendt|overført|betalt|vippset|vippet)\s+till?\s+(?:dig|deg)(?!\p{L})`,
  String.raw`(?:(?:lähetti|siirsi|maksoi|lähettää|siirtää|maksaa|palautti)\s+sinulle|(?:sinulle|teille)\s+(?:on\s+)?(?:lähet|siirre|makse)\p{L}*)\s+¤`, String.raw`(?:lähetti|siirsi|maksoi|lähettää)\s+¤\s+sinulle(?!\p{L})`,
  // French, Spanish, Portuguese, Italian, Romanian
  String.raw`(?:vous|t['’])\s?(?:a|ont)\s+(?:(?:bien|déjà)\s+)?(?:envoyé|versé|viré|transféré|payé)${SUM_OF}`,
  String.raw`¤\s+(?:vous|t['’])\s?(?:a|ont)\s+(?:bien\s+)?été\s+(?:envoy|vers|vir|transfér|pay)ée?s?`,
  // "Camille vient de t'envoyer 11,50 €", "Ana acaba de enviarte 30,00 €": sent a moment ago.
  String.raw`vient\s+de\s+(?:t['’]|te\s+|vous\s+)(?:envoyer|verser|virer|transférer|rembourser|payer)${SUM_OF}`,
  String.raw`(?:te\s+acaba\s+de\s+(?:enviar|transferir|mandar|pagar|hacer)|acaba\s+de\s+(?:enviarte|transferirte|mandarte|pagarte|hacerte))${SUM_OF}`,
  String.raw`(?:acabou\s+de\s+(?:te|lhe)\s+(?:enviar|transferir|mandar|pagar)|acabou\s+de\s+(?:enviar|transferir|mandar|pagar)-(?:te|lhe))${SUM_OF}`,
  String.raw`(?:ti|le|vi)\s+ha\s+appena\s+(?:inviato|mandato|trasferito|versato|pagato)${SUM_OF}`,
  String.raw`(?:te|os)\s+(?:envió|envio|enviaron|transfirió|transfirio|transfirieron|mandó|pagó|(?:ha|han)\s+(?:sido\s+)?(?:enviad|transferid|mandad|pagad)[oa]s?)${SUM_OF}`,
  String.raw`¤\s+(?:(?:fue|fueron|ha\s+sido|han\s+sido)\s+)?(?:enviad|transferid|mandad)[oa]s?\s+a\s+(?:ti|usted|vos)(?!\p{L})`,
  String.raw`(?:te|lhe)\s+(?:enviou|transferiu|mandou|pagou)${SUM_OF}`,
  String.raw`(?:(?:foram|foi)\s+(?:enviad|transferid)[oa]s?|enviou|transferiu|mandou)\s+¤\s+para\s+(?:você|voce|si|ti)(?!\p{L})`, String.raw`¤\s+(?:(?:foi|foram)\s+)?(?:enviad|transferid)[oa]s?\s+para\s+(?:você|voce|si|ti)(?!\p{L})`,
  String.raw`(?:ti|le|vi)\s+(?:ha|hanno|è|sono)\s+(?:stat[oaie]\s+)?(?:inviat|mandat|trasferit|versat)[oaie]${SUM_OF}`, String.raw`¤\s+(?:(?:è|sono)\s+stat[oaie]\s+)?(?:inviat|mandat|trasferit)[oaie]\s+a\s+te(?!\p{L})`,
  String.raw`(?:[țţt]i|v)-au?\s+(?:trimis|transferat|virat)\s+¤`,
  // the Slavic and Baltic languages, Hungarian, Greek
  String.raw`(?:wys[łl]ano|przelano|przes[łl]ano|wys[łl]a[łl]a?|przela[łl]a?|przes[łl]a[łl]a?)\s+(?:(?:do\s+ciebie|ci|tobie)\s+¤|¤\s+do\s+ciebie(?!\p{L}))`,
  String.raw`(?:(?:bylo|byla|bolo|bola|boli)\s+)?(?:v[aá]m|ti)\s+(?:(?:bylo|byla|bolo|bola|boli)\s+)?(?:zasláno|posláno|převedeno|zaslané|poslané|prevedené|zaslal[ai]?|poslal[ai]?|odoslal[ai]?)\s+¤`,
  String.raw`(?:вам|тебе)\s+(?:перев[её]л|перевел[аи]|отправил[аи]?|прислал[аи]?|переведено|отправлено|переказано|надіслано|переказа(?:в|ла|ли)|надісла(?:в|ла|ли)|изпрати|преведе)\s+¤`,
  String.raw`(?:перев[её]л|перевел[аи]|отправил[аи]?|прислал[аи]?|переказа(?:в|ла|ли)|надісла(?:в|ла|ли))\s+вам\s+¤`, String.raw`(?:ви|ти)\s+(?:изпрати|преведе)\s+¤`, String.raw`(?:vam|ti)\s+je\s+(?:poslao|poslala|uplatio|uplatila)\s+¤`,
  String.raw`(?:vam|ti)\s+je\s+(?:pravkar\s+|upravo\s+)?(?:poslal|nakazal|prenesel|poslao|uplatio|prebacio)(?:i|a|la|o)?\s+¤`, String.raw`(?:вам|ти)\s+(?:је|го|ја)\s+(?:упра?во\s+)?(?:послао|послала|уплатио|уплатила|испрати|уплати)\s+¤`,
  String.raw`jums\s+(?:pervedė|atsiuntė|persiuntė|nosūtīja|pārskaitīja)\s+¤`, String.raw`(?:saatis|kandis)\s+sulle\s+¤`,
  String.raw`¤(?:-?\p{L}{1,3})?\s+(?:küldött|utalt|átutalt)\s+(?:neked|önnek)(?!\p{L})`, String.raw`(?:σας|σου)\s+(?:στάλθηκ|έστειλ|μεταφέρθηκ|μετέφερ)\p{L}*\s+¤`,
  // Turkish and its neighbours, Georgian, Armenian, Mongolian
  String.raw`(?:sana|size|sənə|sizə|sizga|senga|saňa|сізге|саған|сизге|сага|сизга|сенга|танд|чамд|ба\s+шумо|ба\s+ту)\s+(?:[^.!?\n¤]{2,40}?\s+)?(?:¤\s+)?(?:gönder|yolla|transfer|aktar|havale|göndər|köçür|o[‘’'ʻ]?tkaz|yubor|jo[‘’'ʻ]?nat|tashla|iber|geçir|ugrat|аудар|жібер|салды|жөнөт|которду|шилжүүл|илгээ|явуул|юбор|жўнат|ўтказ|фиристод|равон|интиқол|гузаронд)\p{L}*`,
  String.raw`(?:გამოგიგზავნა|გადმოგირიცხა|ჩაგირიცხა)\p{L}*\s+¤`, String.raw`Ձեզ\s+(?:¤\s+)?(?:ուղարկ|փոխանց)\p{L}*`,
  // Arabic, Persian, Hebrew, Urdu, Hindi, Bengali
  String.raw`(?:[أا]رسل|حوّ?ل|بعث)(?:ت|وا)?\s+(?:لك|[إا]ليك|لكم)(?!\p{L})(?:\s+\p{L}+){0,4}\s+¤`, String.raw`تم\s+(?:[إا]رسال|تحويل)\s+(?:مبلغ\s+)?¤\s+(?:[إا]ليك|لك|لكم)(?!\p{L})`,
  String.raw`¤\s+(?:به|برای)\s+شما\s+(?:ارسال|واریز|منتقل|انتقال)`, String.raw`(?:העביר|שלח|הועבר|נשלח)[הו]?\s+(?:לך|אליך)\s+¤`, String.raw`¤\s+(?:הועבר|נשלח)[הו]?\s+(?:לך|אליך)`,
  String.raw`آپ\s+کو\s+¤\s+(?:بھیج|منتقل|ارسال)`, String.raw`(?:आपको|aapko)\s+¤\s+(?:भेज|ट्रांसफर|ट्रान्सफर|दिए|दिये|bhej|transfer)`, String.raw`(?:तुम्हाला|आपल्याला)\s+¤\s+(?:पाठव|ट्रान्सफर|दिले)`, String.raw`(?:तपाईंलाई|तपाईलाई)\s+¤\s+(?:पठा|ट्रान्सफर|दिनु)`, String.raw`আপনাকে\s+¤\s+(?:পাঠি|পাঠা|প্রেরণ|দিয়েছ)`, String.raw`உங்களுக்கு\s+¤\s+(?:அனுப்ப|அனுப்பி|மாற்ற)`, String.raw`ඔබට\s+¤\s*(?:ක්\s+)?(?:එව|යව|මාරු)`,
  // South-east Asia and Swahili
  String.raw`¤\s+(?:(?:telah|sudah|berhasil|berjaya)\s+)?(?:dikirim|ditransfer|dihantar|dipindahkan)(?:kan)?\s+(?:ke|kepada)\s+(?:kamu|anda|awak)(?!\p{L})`, String.raw`(?:mengirim|mentransfer|menghantar)(?:kan|i)?\s+(?:(?:kamu|anda|awak)\s+¤|¤\s+(?:ke|kepada)\s+(?:kamu|anda|awak)(?!\p{L}))`,
  String.raw`(?:chuyển|gửi)\s+(?:(?:khoản|tiền)\s+)?(?:cho\s+bạn\s+¤|¤\s+cho\s+bạn(?!\p{L}))`, String.raw`(?:โอน|ส่ง)(?:เงิน)?(?:มา)?(?:(?:ให้|ถึง)(?:คุณ|ท่าน)\s*¤|\s*¤\s*(?:ให้|ถึง)(?:คุณ|ท่าน))`,
  String.raw`pinadalhan\s+ka(?:\s+ni\s+\p{Lu}[\p{L} .]{1,30}?)?(?:\s+ng)?\s+¤`, String.raw`(?:nagpadala|ipinadala|pinadala)\s+(?:si\s+\p{L}+\s+)?(?:sa\s+iyo\s+(?:ng\s+)?¤|ng\s+¤\s+sa\s+iyo)`,
  String.raw`(?:umetumiwa|w?amekutumia|z?imetumwa\s+kwako)\s+¤`, String.raw`¤\s+z?imetumwa\s+kwako`, String.raw`¤\s+(?:ለእርስዎ|ወደ\s+እርስዎ)\s+(?:ተልኳል|ተላልፏል)`,
  // "1,500.00 ብር ከ Awash Bank ወደ ቴሌብር አካውንትዎ … ተላልፏል": from there, to your account. Not from one of the reader's own.
  String.raw`¤(?:(?!(?:አካውንት|ሂሳብ|ሒሳብ|ዋሌት)(?:ዎ|ህ|ሽ)\s+ወደ)[^።.\n])*?(?<!\p{L})ወደ\s+(?:\S+\s+){0,3}(?:አካውንት|ሂሳብ|ሒሳብ|ዋሌት|ቦርሳ)(?:ዎ|ህ|ሽ)(?!\p{L})[^።.\n]*(?:ተልኳል|ተላልፏል|ገብቷል)`,
].map((shape) => `(?<!\\p{L})(?:${shape})`).concat(
  // Chinese, Japanese and Korean leave no space before the words.
  String.raw`(?:向|给|給)[您你](?:转账|轉賬|轉帳|转款|汇款|匯款|付款|支付|转|轉)了?\s?¤`, String.raw`(?:转账|轉賬|轉帳|转款|汇款|匯款|付款|支付|转|轉)了?(?:给|給)[您你]了?\s?¤`,
  String.raw`(?:あなた|お客さま|お客様)(?:に|へ|宛に)\s?¤\s?を?(?:送|振り?込)`, String.raw`(?:회원님|고객님)(?:에게|께)\s?¤\s?(?:을|를)?\s?(?:보냈|보내|송금|이체)`, String.raw`[가-힣]{2,10}님이\s?¤\s?(?:을|를)?\s?(?:보냈|보내|송금했|송금하|이체했|입금했)`,
  String.raw`(?:付咗|畀咗|俾咗|過咗|轉咗|送咗|付|轉|转|汇|匯|发|發)\s?¤\s?(?:畀|俾|給|给)[你您]`, String.raw`[您你]收到[^，。,¤\n]{1,30}?(?:付|轉|转|汇|匯|发|發)[来來]的?\s?¤`,
  String.raw`(?:さん|様|くん|ちゃん)が\s?¤\s?を?\s?(?:送って(?:くれ|き)|送金して(?:くれ|き)|送りました|送金しました)`,
).join('|'), 'iu');
/** "auf Konto ***1234", "to account 5678", "на счет *1234": into an account named by its digits. ("a cuenta" and "sur le compte" are charged as often.) */
const TO_NUMBERED = /(?<!\p{L})(?:to|into|auf|naar|til|till|на|na)\s+(?:(?:your|the|ihr|das|dein|uw|je|din|dit|ditt|twoje)\s+)?(?:account|acct|acc|a\/c|konto|rekening|сч[её]т|рахунок|rachunek)(?!\p{L})\s*(?:nr\.?|no\.?|ending(?:\s+in)?|with|w)?[\s:.-]*[*xX•·.…#]*\d{3,}/iu;
/** "249,00 TL hesabınıza geri döndü", "R$ 24,90 voltou para sua conta": the words that also tell of a payment that bounced. */
const CAME_AGAIN = /geri\s+d[öo]n|imerud|voltou|voltaram|верн[уё]л|повернул|върна|вярнул|vrátil|wróci|visszaérk|(?:è|sono)\s+tornat|regresó|regresaron|kembali|kom\s+tillbaka|palasi|palautu|terug|grįž|atgriez|qayt|қайт|кайт|revenu/iu;
/** A cheque, in many languages: one that comes back was not honoured. */
const A_CHEQUE = /(?<!\p{L})(?:che(?:que|ck)s?|chqs?|chèques?|\p{L}*schecks?|assegn[oi]|czek\p{L}*|šek\p{L}*|csekk\p{L}*|чек\p{L}*|çek\p{L}*|cek|cec\p{L}{0,2}|t?šekk?\p{L}*|sjekk\p{L}*|séc|hundi|επιταγ\p{L}*|(?:ال)?شيك\p{L}*|(?:ال)?صك|چک|چیک|ה?שיק|ה?המחאה|ჩეკ\p{L}*|չեկ\p{L}*)(?!\p{L})|चेक|চেক|เช็ค|支票|小切手|수표|ቼክ/iu;
/** "Check 1234 for $500.00 cleared your acct": the reader's own cheque. One paid in says "deposited". */
const CHEQUE_PAID = /\bche(?:ck|que)\s+(?:(?:no|number|num)\.?\s*|#\s*)?\d{2,8}\b(?![^\n]{0,60}\b(?:deposit|credit|return|bounc|dishono))[^\n]{0,60}?\b(?:cleared|paid|posted|presented)\b/iu;
/** "Disney Plus took £9.99 from your account." */
const TOOK = /\btook\s+\S{1,16}(?:\s[A-Z]{3})?\s+(?:from|out\s+of)\s+(?:your|ur)\b/iu;
/** Venmo: "Jane Doe charged you $20.00 - rent" asks for money. A shop that charged a card gives no reason after a dash. */
const CHARGED_YOU = /^[^\p{L}]*\p{Lu}[\p{L}.'’-]*(?:\s\p{Lu}[\p{L}.'’-]*){1,2}\scharged\syou\s\S{1,14}\s[-–—]\s/u;
/** ING and Rabobank: "Af € 12,34 Albert Heijn", "Bij: € 1.500,00 Salaris". */
const DUTCH_COLUMN = /^\s*(af|bij)\s?:?\s(?=(?:€|EUR)\s?\d)/iu;
/** A bill the bank collects itself; "facture" and "Rechnung" may still be waiting to be paid. */
const DIRECT_DEBIT = /pr[ée]l[èe]vement|debit order|debietorder|giro (?:deduction|payment|debit|charge)|pre-?authori[sz]ed (?:debit|payment)|automatic payment|pago autom[áa]tico|pagamento autom[áa]tico|pagamento automatico|(?<!\p{L})einzug(?!s?erm)|lastschrift|incasso|domiciliaci[óo]n|\brecibo\b|addebito|autogiro|direct debit|avtalegiro|betalingsservice|d[ée]bito direc?to|d[ée]bito autom|inkaso|sipo|polecenie zap[łl]aty|zlecenie sta[łl]e|trval[ýé] p[řr][íi]kaz|πάγια εντολή|άμεση χρέωση|talimat|otomatik [öo]deme|avtomatik [öo]d[əe]ni[şs]|suoraveloitus|e-lasku|beingrei[ðd]sl|csoportos beszed[ée]s|csoportos beszedés|[áa]lland[óo] megb[íi]z[áa]s|debitare direct|debit direct|директен дебит|незабавно инкасо|trajni nalog|трајни налог|траен налог|izravno tere[ćc]enje|direktno zadu[žz]enje|direktna obremenitev|авто(?:плат[её]ж|списан|плат[іi]ж|т[өе]лем)|р[её]гулярн\p{L}* плат[іеё]ж|p[üu]sikorraldus|otsekorraldus|e-arve|regul[āa]r\p{L}* maks[āa]jum|tiesioginis debetas|periodinis mok[ėe]jimas|auto-?\s?deb[ie]t|debit otomatis|pembayaran otomatis|debit terus|arahan tetap|thanh toán tự động|trích nợ tự động|หักบัญชีอัตโนมัติ|ตัดบัญชีอัตโนมัติ|自动扣|自動扣|代扣|自動轉[帳賬]|口座振替|自動引|자동이체|자동납부|자동결제|הוראת קבע|חיוב אוטומטי|خصم (?:مباشر|تلقائي)|(?:السداد|الدفع|سداد|دفع) (?:ال)?تلقائي|أمر مستديم|پرداخت خودکار|ऑटो\s?(?:डेबिट|पे)|standing (?:order|instruction)|auto-?pay|debietorder|aftrekorder/iu;
/** Words a line of nouns may hold besides them: "with your", "mit Ihrer", "avec votre". Shorter words are not looked at. */
const FILLER = /^(?:amount|value|valor|importe|import|montant|monto|betrag|betrages|höhe|suma|kwot[aęy]|iznos|znesek|částka|částku|suma|sumu|összegű|értékű|értékben|ποσό|ποσού|ύψους|сумм[аеуы]|суммой|сум[аиу]|сумою|bedrag|belopp|beløb|beløp|summa|tutar|tutarında|tutarındaki|jumlah|sejumlah|sebesar|importo|your|with|from|using|through|here|ihrer?|ihrem|ihren|deiner?|deinem|deine|einer?|einem|über|durch|beim|votre|avec|pour|chez|dans|auprès|tuya|desde|mediante|sobre|para|pela|pelo|della|dello|dalla|dalle|presso|tramite|jouw|door|naar|voor|från|hos|przez|twojej?|twoim|kartą|kartou|vaší|pomocí|prostřednictvím|cardul|contul|dumneavoastră|kártya|kártyával|ile|için|dengan|menggunakan|kartu|dari|bằng|gói|նոր|через|картой|карткою|від)$/iu;
/** A bank's name at the head of its message, up to the colon or to "informs you". */
/** "Davivienda informa: compra por …": anybody's name, and that this is what they have to say. */
const NAME_SPEAKS = /^[\s¡¿*"'«“(\[]*\p{Lu}[\p{L}\p{M}\d&.'’-]*(?:\s+\p{Lu}[\p{L}\p{M}\d&.'’-]*){0,3}\s+(?:(?:le|te|les|ti|vi|vous|lhe|v[áa]s|sie)\s+)?(?:informa|informe|avisa|comunica|notifica|informs|notifies|informiert|meldet|informuje|informeaz[ăa]|informeert|informerer|informerar|tiedottaa|informon|bildirir|информирует|сообщает|уведомляет|інформує|повідомляє|обавештава|обавестува)\s*:\s/u;
const BANK_SPEAKS = /^[^\n:.!?¤]{0,28}?(?:(?:bank|banca|banco|banka|banque|bankas|banki|banc|банк|τράπεζα|hranilnica|sparkasse|spořitelna|sporiteľňa|kasa|kassa|caisse|caixa|mutual|union|citizens)\p{L}*|\p{L}+bank\p{L}*|\p{L}{1,3}bank|\p{L}+banco|bancolombia)[^\n:.!?\d]{0,24}?(?::\s|\s(?:le|te|les|ti|vi|vous|lhe)\s(?:informa|informe|comunica)\s|\s(?:informa|informe|meldet|alert:|alerta:)\s?)/iu;
/** "New", "alert", "movement": words beside a payment that say nothing about whether it was made. */
const BESIDE = new Set(foldText(`diferida diferido diferidas diferidos графику рассрочки nous money geld geldes argent dinero plata pisto lana soldi denaro dinheiro grana pengar penger penge raha peníze peniaze pieniądze kasa pénz bani деньги денег гроші грошей пари novac denar χρήματα para uang duit pera pesa been call dial contact large халва мир visa mastercard maestro mada rupay info banca online disputes queries enquiries inquiries assistance helpline clarification clarifications apple google samsung выдача выдачи наличных снятие сумму суммой сумме получатель получателя платежа платежу точка торговая торговой время операции операция пакет начислено баллов баллы итого клиента место терминал терминала комиссия комиссии счета счёта счету карте карты картой карту остаток vydacha vydachi nalichnyh nalichnykh snyatie snjatie summu summa summoj poluchatel poluchatelya platezha platezhu tochka torgovaya vremya operatsii operacii operacija operatsiya paket nachisleno ballov bally itogo balli klienta mesto terminal komissija komissiya scheta schetu karte karty kartoj sredstv vnesenie provedena видачі готівки торгова торговельна термінал одержувач призначення операції сума суму карткай картай рахунку рахунка aylıq taksit taksitlə aylık yıllık işletim işletme kullanım пенсия пенсии пенсию пенсій пенсія пенсію пенсії стипендия стипендии стипендія стипендії пособие пособия пособий допомога допомоги субсидія субсидії зейнетақы жәрдемақы стипендиясы пенсияси пенсиясы nafaqa pensiya pensiyasi stipendiya stipendiyasi důchod důchodu dôchodok dôchodku mirovina mirovine mirovinu pokojnina pokojnine pokojnino penzija penzije penziju penzió nyugdíj nyugdíja pensija pensijos pensijas pensijų pension pensioni pensionin pensionit pensión pensione pensioen pensions pensionsmyndigheten försäkringskassan rente renten retraite retraites rentes eläke eläkettä emerytura emerytury emeryturę renta renty rentu zus stypendium zasiłek zasiłku emekli maaşı aylığı burs bursu штраф штрафа штрафы штрафов налог налога налоги налогов пошлина пошлины госпошлина госпошлины податок податку податки daň daně dane daní pokuta pokuty pokutu porez poreza kazna kazne kaznu davek davka globa globă amendă amenda amenzii impozit impozitul mandat mandatu podatek podatku grzywna adó bírság pótdíj vergi vergisi ceza cezası imposta tassa tasse multa multas bollo impuesto impuestos tasa tasas tributo tributos imposto impostos amende amendes impôt impots impôts steuer steuern bußgeld belasting boete skatt skatten böter afgift gebyr mokestis mokesčio bauda nodoklis nodokļi skattur skatteverket verohallinto verottaja проезд проезда парковка парковки парковку паркування parkovné parkování parkovanie parkovania mýto mýtné mýtné cestnina cestarina cestarine parkirnina parkiranje parkiranja geçiş köprü otoyol otopark hgs ogs аренда аренды коммунальные коммунальных услуги услуг жкх связи интернет абонплата квартплата nájem nájemné nájom nájomné najemnina najamnina kirija kirije czynsz czynszu aidat kirası lakbér bérlet bérleti страховка страховки страховой страхование страхування pojištění pojistné poistenie poistné osiguranje osiguranja zavarovanje zavarovanja ubezpieczenie ubezpieczenia składka składki biztosítás biztosítási asigurare asigurări sigorta sigortası seguro seguros assicurazione assurance cotisation cotisations försäkring forsikring vakuutus draudimas draudimo apdrošināšana kindlustus metriton metrita agoron kartas logariasmou logariasmo ueber jsme zlorabe zloraba auszahlung meldet kontowecker informa informe shuma shumë ecole pomocą nalichnyh nalichnykh pokupki покупки покупок ezzel nyt movimentação cargo total telefon telefonu telefonem kwote pribitek waxaad ditt ditt mitt din
present during aplicada aplicado service services monthly annual yearly weekly quarterly maintenance international foreign overseas statement overdraft banking handling administration
mantención mantencion mantenimiento manejo mensual anual administración servicio manutenção mensal pacote serviços tenue compte mensuelle mensuel annuelle annuel cotisation tenuta mensile annuale canone
skaidras skaidrās grynųjų kontoführung kontofuehrung monatliche monatlicher jährliche jahrliche maandelijkse jaarlijkse maandelikse jaarlikse månedlig månedligt årlig månadsavgift årsavgift årsgebyr kuukausimaksu vuosimaksu miesięczna miesięczny roczna roczny
vedení měsíční roční vedenie mesačný mesačná ročný ročná havi éves számlavezetési administrare lunar lunară anuală vođenje vodjenje mjesečna mesečna mesečno mjesečno godišnja vodenje letna одржавање месечна месечно годишња одржување
поддръжка месечна годишна обслуживание обслуживания ежемесячная ежемесячный годовое годовая обслуговування щомісячна річна aylık yıllık aylıq illik μηνιαία ετήσια τήρησης tahunan perkhidmatan penyelenggaraan
xizmat oylik қызмет айлык тейлөө үйлчилгээ mėnesinis mėnesio metinis aptarnavimo mēneša gada apkalpošanas kuutasu aastatasu haldustasu huduma mwezi new alert alerts activity notification notice nueva nuevo nuevas nuevos alerta aviso notificacion movimiento movimientos nova novo novas novos notificacao movimento
nouveau nouvel nouvelle nouveaux nouvelles alerte avis notification mouvement operation nuova nuove nuovi avviso notifica movimento neue neuer neues neuen umsatz kontobewegung benachrichtigung hinweis
nieuwe nieuw melding bericht nytt nye varsel besked meddelande meddelelse uusi uudet ilmoitus tapahtuma nowa nowy nowe powiadomienie nová nový nové oznámení upozornění oznámenie upozornenie értesítés értesítő
nouă noua noul notificare alertă ново нова нов нови известие известување nove novi obavijest obavještenje obaveštenje obvestilo нове ново нови обавештење новая новый новое новые новую уведомление нова новий нове нову сповіщення новая новы новае апавяшчэнне
νέα νέο νέος νέες ειδοποίηση yeni bildirim yeni bildiriş жаңа хабарлама жаңы билдирүү yangi bildirishnoma шинэ мэдэгдэл njoftim uued uus teade teavitus jauns jauna jauni paziņojums naujas nauja nauji pranešimas
baru pemberitahuan notifikasi makluman mutasi thông báo bago bagong abiso mpya taarifa arifa nuwe kennisgewing entsha isaziso sabon sabuwar tuntun ohuru contact contactless sans kontaktlos kontaktlose kontaktloser kontaktlos
nuovo admin administrasi bulanan наличных готівки μετρητών χρημάτων işletim prowadzenie allo sportello kartična kartično kartičná kartičné kartová картична картична
截至 截止 目前 当前 當前 截至目前 截止目前 截至当前 截至當前 截止当前 截至今日 截止今日 至今 現在 現在の 현재 contactloos contactloze kontaktløs kontaktløst kontaktlös kontaktlöst zbliżeniowa zbliżeniowy zbliżeniowo bezkontaktní bezkontaktná érintéses érintőkártyás temassız təmassız contacto contatto senza`).split(/\s+/));
/** "International transaction fee $4.56": a charge of its own, not the cost field of a movement told elsewhere. */
const OWN_COST = /^[^\p{L}]*(?:international|foreign|overseas|cross-?border|non-sterling|currency|atm|cash|card)\s(?:\p{L}+\s){0,2}(?:fees?|charges?)(?!\p{L})/iu;
/** Short words that are no small talk either: "$50.00 off at Nike", "you can get …". */
const LOADED = /^(?:off|can|may|get|win|buy|pay|now|not|out|kan|kun|må|nur|jetzt|nu|já|va)$/iu;
export const isSmallTalk = (word: string): boolean => BESIDE.has(foldText(word));
const small = (word: string): boolean => FILLER.test(word) || isSmallTalk(word) || namesDay(word);
/** "Ending in", "équivalent", "kære kunde": what a language says beside a payment and never of whether it was made. */
const plainWords = new Map<number, ReadonlySet<string>>();
const saysNothing = (voices: ReadonlySet<number>, country: string | null) => {
  const heard = new Set([...voices, ...((country && WORLD_COUNTRIES[country]?.split('~')[5]?.split('|')) || []).map((lang) => LANG.get(lang) ?? -1), LANG.get('en')!]);
  const lists = [...heard].map((lang) => {
    let list = plainWords.get(lang);
    if (!list) { list = new Set((WORLD_PLAIN[LANGS[lang]] ?? '').split(' ')); plainWords.set(lang, list); }
    return list;
  });
  return (word: string): boolean => { if (small(word)) return true; const folded = foldText(word); return lists.some((list) => list.has(folded)); };
};
type SaysNothing = (word: string) => boolean;
/** Shops whose name is also how a sentence begins: "Next payment", "Target spending", "Match your purchase". */
const ALSO_A_WORD = /^(?:next|target|gap|track|wish|guess|match|save|saving|pick|shop|boost|discover|free|total|action|express|just|now|open|start|get|try|buy|use|win|earn|split|claim|real|normal|extra|always|direct|first|last|new|old|three|one|office|orange|coach|trust|prime|smart|simply|super|plus|more|best|big|good|hello|home|easy|quick|fast|fresh|go|max|mini)$/iu;
/** "بالبطاقة", "وتاريخ", "לעיריית": Arabic and Hebrew write "with", "and" and "to the" in one piece with the next word. */
const GLUED = /^(?:[وف]?(?:لل|[بلك]?ال|[بلك])|[ובלמהשכ]{1,2})(?=\p{L}{2})/u;
/** Whether a word is one of those that say nothing of the payment itself, in the languages of this country. */
export const plainWordIn = (country: string | null): SaysNothing => {
  const plain = saysNothing(new Set(), country);
  return (word) => plain(word) || (GLUED.test(word) && plain(word.replace(GLUED, '')));
};
/** Letters without capitals that are filed as small ones. */
const GEORGIAN = /^\p{Script=Georgian}/u;
/** What the lists leave of a sentence: everything but the known words and the figures. */
/** "Kreditangebot", "Dagsgräns", "Lainatarjous": what such a word ends in is a limit, an offer, a balance or a paper, and never a shop's name. */
const HEADING_ENDS = /\p{L}{3}(?:angebot|rahmen|limit|grenze|kontostand|auszug|abrechnung|antrag|anfrage|hinweis|warnung|[äa]nderung|erinnerung|mahnung|reklamation|anpassung|erh[öo]hung|aanbod|aanbieding|limiet|overzicht|aanvraag|wijziging|herinnering|waarschuwing|betwisting|erbjudande|gr[äa]ns|ans[öo]kan|[äa]ndring|h[öo]jning|p[åa]minnelse|varning|tilbud|gren[sz]e|gr[æa]e?nse|s[øo]knad|ans[øo]gning|endring|[æa]e?ndring|p[åa]mindelse|varsel|indsigelse|reklamasjon|tarjous|hakemus|muutos|muistutus|varoitus|reklamaatio|tiliote|pakkumine|limiit|v[äa]ljav[õo]te|taotlus|muudatus|meeldetuletus|hoiatus|vaidlustus|aj[áa]nlat|hitelkeret|egyenleg|kivonat|k[ée]relem|m[óo]dos[íi]t[áa]s|eml[ée]keztet[őo]|figyelmeztet[ée]s|reklam[áa]ci[óo]|tilbo[ðd]|heimild|yfirlit|ums[óo]kn|breyting|[áa]minning|vi[ðd]v[öo]run)$/iu;
const leftOver = (source: string, from: number, to: number, marks: readonly WorldMark[], placed: readonly Placed[]): string => {
  const known = [...marks, ...placed.map(({ figure }) => figure)].filter((item) => item.end > from && item.start < to);
  let rest = '';
  for (let i = from; i < to; i += 1) rest += known.some((item) => item.start <= i && item.end > i) ? ' ' : source[i];
  return rest;
};
/** "… exceeds preset amount for credit card ending 0991": the alert the reader asked for. Links and the names of wallets tell nothing either. */
const NO_NEWS = /(?:https?:\/\/|www\.)\S+|\breceipts?\s+(?:is\s+)?(?:required|needed|missing|requested)\b|(?:[\p{L}\d-]+\.)+\p{L}{2,}\/\S*|\b(?:apple|google|samsung|garmin|huawei)\s?pay\b|\bexceed(?:ed|s|ing)?\s+(?:the\s+|your\s+|a\s+)?(?:preset|set|specified|chosen)\s+(?:amount|limit|threshold)\b|\b(?:view|see|check|review)\s+(?:all\s+)?(?:your\s+|my\s+)?(?:recent|latest|last|full|other)\s+(?:account\s+|card\s+)?(?:activity|transactions?|purchases?|details|history)\b|\b(?:just|right)\s+now\b|\ba\s+(?:moment|minute)\s+ago\b|(?<!\p{L})(?:gerade\s+eben|soeben|agora\s+mesmo|ahora\s+mismo|hace\s+un\s+momento|[àa]\s+l['’]instant|proprio\s+ora|poco\s+fa|zojuist|just\s+nu|akkurat\s+nå|lige\s+nu|az\s+önce|biraz\s+önce|только\s+что|щойно|przed\s+chwilą|právě\s+teď|baru\s+saja|sebentar\s+tadi|vừa\s+xong|ngayon\s+lang)(?!\p{L})/giu;
/** "You have a $134.39 charge on your American Express Card": how one bank tells of every purchase. */
const HAVE_A_CHARGE = /^\s*you have an?(?=\s+[^\s\d]{0,4}\s?\d[\d.,]*\s+(?:charge|purchase|transaction)(?!\p{L}))/iu;
/** "Bank of America", "State Bank of India", "Banco de Chile", "Bank of the Philippine Islands": a bank's name with a small word inside it. */
const BANK_OF = /^\s*(?:\p{Lu}[\p{L}.&'’-]*\s+){0,3}?(?:Bank|Banque|Banco|Banca|Caja|Caixa|Credit Union|Trust)\s+(?:of|de|du|do|da|di|del|della|for)\s+(?:the\s+|la\s+|las\s+|los\s+)?\p{Lu}[\p{L}.'’-]*(?=\s)/u;
/** Up to six words between "card" or "account" and its last digits. */
const TO_ITS_DIGITS = /^((?:\s+[\p{L}\p{M}'’-]+){1,6}\s+)[*•·xX.…#]*\d{3,6}(?!\d|[.,]\d|\s?%)/u;
/**
 * A word that is in no list and is no name: "Track your $45.00 purchase", "Get $50.00 at Nike", "… at Nike is protected".
 * Where nothing says the payment happened, such a word may say that it did not. Scripts without capitals cannot show it.
 */
/** "Pagamento bolletta luce", "Electricity bill payment", "Оплата электроэнергии": what was paid for, beside the word for the payment or the bill. */
const WHAT_FOR = /^(?:electric(?:ity)?|energy|power|light|gas|water|heating|hydro|phone|mobile|internet|broadband|insurance|premium|medical|utility|rent|tax|luce|acqua|telefono|tel[ée]fono|telefone|t[ée]l[ée]phone|telefon|luz|agua|[áa]gua|g[áa]s|gaz|eau|[ée]lectricit[ée]|energ[íi]a|energie|curent|ap[ăa]|pr[ąa]d|wod[ęy]|elekt[řr]in[uy]|plyn|vodu|struje|vode|plina|elektrike|elektr[ąa]|dujas|vanden[įi]|elektr[īi]bu|g[āa]zi|[ūu]deni|электро(?:энерги[ияю]|снабжени[еяю])|электричеств[оау]|газ[ау]?|вод[аыу]|отоплени[еяю]|телефона?|интернета?|связ[ьи]|електро(?:енергі[яію]|постачання)|опалення|телефону|інтернету?|зв['’]язку|էլեկտրաէներգիայի|ապահովագրության|հաշվի|հոսանքի|գազի|ջրի|վարձի|цахилгааны|даатгалын|усны|дулааны|түрээсийн)$/iu;
const strangeWord = (source: string, start: number, to: number, marks: readonly WorldMark[], placed: readonly Placed[], small: SaysNothing): string | null => {
  // "Erste banka: Priliv …", "Bancolombia le informa Compra …", "Bank of America Purchase …": who is speaking, not what happened.
  const speaker = BANK_SPEAKS.exec(source.slice(start, to)) ?? NAME_SPEAKS.exec(source.slice(start, to)) ?? HAVE_A_CHARGE.exec(source.slice(start, to)) ?? BANK_OF.exec(source.slice(start, to)); const from = start + (speaker ? speaker[0].length : 0);
  // "Card ending in 7731 was not present during a $212.40 transaction": bought without showing the card.
  let quiet = source.replace(NO_NEWS, (words) => ' '.repeat(words.length)).replace(PART_WORDS, (words) => ' '.repeat(words.length))
    // "NS*Northshop rides": the card network's name for the shop runs on in small letters.
    .replace(/(?<=\p{L}\*\s?\S{2,24}\s)\p{Ll}{2,12}(?=\s\p{Lu}{2})/gu, (words) => ' '.repeat(words.length));
  // "með korti sem endar á 3071", "kartą o numerze kończącym się na 3071": what leads from a card to its last digits.
  for (const mark of marks) {
    const led = mark.meaning === CARD || mark.meaning === ACCOUNT ? TO_ITS_DIGITS.exec(source.slice(mark.end, mark.end + 60)) : null;
    if (led && !marks.some((other) => other.start >= mark.end && other.end <= mark.end + led[1].length && !'EmogCNweWzBA'.includes(other.meaning))) quiet = quiet.slice(0, mark.end) + ' '.repeat(led[1].length) + quiet.slice(mark.end + led[1].length);
  }
  // "Opis: vecera", "Zpráva: vyúčtování": what the sender typed, and its label.
  for (const field of typedFields(source, labelsIn(source, marks))) quiet = quiet.slice(0, field.at) + ' '.repeat(field.to - field.at) + quiet.slice(field.to);
  // "Your $45.00 purchase at NORTHSHOP earned 90 points" speaks of a payment; ", you earned 90 points" stands behind the bank's own word of it.
  for (const told of pointsTold(source, marks)) if (BESIDE_IT_STANDS.test(source.slice(0, told.start))) quiet = quiet.slice(0, told.start) + ' '.repeat(told.end - told.start) + quiet.slice(told.end);
  const rest = leftOver(quiet, from, to, marks, placed).replace(/\bnot present\b|(?<![\p{L}\p{M}'’])\p{Ll}{1,6}['’](?=\p{Lu}|qq|QQ)|(?<!\p{L})[xX]{3,}(?!\p{L})|\bexceed(?:ed|s|ing)?\b(?=(?:[^.!?\n]|\.\d){0,40}\balerts?\b)/giu, (words) => ' '.repeat(words.length));
  // A shop's own words have become "QQQQ" and "qqqq" (readWorldAlert).
  // …and "Ai-funan" is one name: "QQ-funan".
  const words = [...rest.matchAll(/(?<![\p{L}\p{M}'’]|(?:\p{Lu}[\p{L}\p{M}]*|q)-)\p{L}[\p{L}\p{M}'’]*/gu)].filter((word) => !/^[qQ]+$/.test(word[0]));
  const paidFor = (word: RegExpExecArray): boolean => WHAT_FOR.test(word[0]) && marks.some((mark) => (mark.meaning === DEBIT_NOUN || mark.meaning === BILL) &&
    (/^\s$/.test(source.slice(mark.end, from + word.index)) || /^\s$/.test(source.slice(from + word.index + word[0].length, mark.start))));
  // "BofA: $45.60 purchase": a capital inside the word makes it somebody's name.
  const first = words[0] && (/^\p{L}\p{Ll}*\p{Lu}/u.test(words[0][0]) || paidFor(words[0])) ? undefined : words[0];
  if (first && /^\p{Lu}\p{Ll}{2}/u.test(first[0]) && !small(first[0]) && !/[\p{L}\d]/u.test(source.slice(from, from + first.index))) {
    const end = from + first.index + first[0].length; const after = source.slice(end, to);
    // "Chase acct ending in 1234: Your $25.00 transaction with AMAZON": the bank's name before the account it writes about.
    if (/^[^\n:]{2,60}:\s/.test(after) && marks.some((mark) => (mark.meaning === CARD || mark.meaning === ACCOUNT) && /^\s$/.test(source.slice(end, mark.start)))) return null;
    const figure = placed.find((item) => item.figure.start >= from + first.index + first[0].length && !/[\p{L}\d]/u.test(source.slice(from + first.index + first[0].length, item.figure.start)))?.figure;
    // "Мандал даатгал", "Dunav osiguranje": a company whose trade is written small.
    const next = /^\s+(\p{Ll}[\p{L}\p{M}'’-]*)/u.exec(after)?.[1];
    if ((next && !tradesOf(next).length) || (figure && marks.some((mark) => mark.meaning === 'm' && mark.start >= figure.end && mark.start - figure.end <= 2))) return first[0];
  }
  // "at the coffee shop": a shop's name may be printed small, right after the word that leads to it.
  return words.find((word) => /^\p{Ll}/u.test(word[0]) && !GEORGIAN.test(word[0]) &&
    // "SEND TO M-PESA request of KES 4,444.00 from KCB A/C 558822. M-PESA REF: …": what the bank calls a transfer it has made.
    !(word[0] === 'request' && /\bSEND TO M-PESA\s$/.test(source.slice(0, from + word.index)) && marks.some((mark) => mark.meaning === REFERENCE)) && (word[0].length > 3 ? !small(word[0]) && !tradesOf(word[0]).length && !paidFor(word) : LOADED.test(word[0])) &&
    !marks.some((mark) => 'mgo'.includes(mark.meaning) && mark.end <= from + word.index && /^[\s:"'«“(]*(?:\p{Ll}[\p{L}\p{M}'’.&-]*\s+){0,2}$/u.test(source.slice(mark.end, from + word.index)) &&
      // "… chez DARTY a été bloqué", "plata … a fost oprită": the "a" is "has", and leads to no shop.
      !/^\s+(?:été|eté|ete|bien|pu|dû|fost)\s/iu.test(source.slice(mark.end, from + word.index + 1))))?.[0] ?? null;
};
/** "Kartica:", "Iznos:", "Datum:" in one line: where each field begins. */
const FIELD_LABEL = /(?<=^|\s)\p{Lu}[\p{L}\p{M}]{1,22}(?:\s\p{L}{1,12})?\s?:(?=\s?\S)/gu;
/** The one who paid, and the one who was paid, as the name of a field. */
const PAYER_NOUNS = String.raw`sender|payer|sent\s+by|отправитель|відправник|плательщик|платник|наредител|подател|remitente|ordenante|remetente|pagador|mittente|ordinante|pagatore|absender|zahler|auftraggeber|afzender|opdrachtgever|betaler|exp[ée]diteur|donneur\s+d['’]ordre|[ée]metteur|payeur|nadawca|zleceniodawca|płatnik|odesílatel|plátce|odosielateľ|platiteľ|pošiljatelj|platitelj|uplatilac|nalogodavac|plačnik|pošiljalac|feladó|küldő|fizető|expeditor|plătitor|ordonator|αποστολέας|πληρωτής|εντολέας|avsändare|betalare|avsender|afsender|lähettäjä|maksaja|saatja|maksja|sūtītājs|maksātājs|siuntėjas|mokėtojas|gönderen|gönderici|göndərən|ödeyen|pengirim|người\s+gửi|bên\s+chuyển|mtumaji|(?:ال)?مرسل|(?:ال)?راسل|המעביר|השולח|yuboruvchi|жіберуші|жөнөтүүчү|илгээгч|dërguesi|ผู้โอน|汇款人|匯款人|付款人|转出方|振込依頼人|依頼人|送金元|보낸\s?사람|보낸\s?분|입금자`;
const PAYEE_NOUNS = String.raw`receiver|recipient|beneficiary|payee|merchant|кому|получатель|отримувач|одержувач|получател|примач|прималац|beneficiari[oa]|benefici[áa]rio|destinat[áa]rio|b[ée]n[ée]ficiaire|destinataire|empfänger|begünstigter|begunstigde|ontvanger|penerima|odbiorca|beneficjent|příjemce|príjemca|primatelj|primalac|korisnik|prejemnik|kedvezményezett|címzett|beneficiar|δικαιούχος|παραλήπτης|mottagare|mottaker|modtager|saaja|saajan|saņēmējs|gavėjas|alıcı|alan|người\s+nhận|bên\s+nhận|mpokeaji|(?:ال)?مستفيد|(?:ال)?مستلم|(?:ال)?مرسل\s+إليه|המוטב|המקבל|oluvchi|qabul\s+qiluvchi|алушы|алуучу|хүлээн\s+авагч|përfituesi|ผู้รับ|收款人|收款方|受款人|受取人|받는\s?사람|받는\s?분`;
const RECORD_FROM = new RegExp(String.raw`^\s*(?:from|de|desde|von|van|od|da)\s+(?=[*•xX.]{2,}\s?\d)|^\s*(?:from|от|від|од|od|von|van|de(?:\s+parte)?|da|desde|dari|daripada|من|från|fra|ումից|kimdən|kimden|кімнен|кимден|kimdan|${PAYER_NOUNS})\s*[:：]`, 'iu');
const RECORD_TO = new RegExp(String.raw`^\s*(?:to|al?|para|à|an|naar|za|do|till?)\s+(?=[*•xX.]{2,}\s?\d)|^\s*(?:to|для|za|an|naar|para|à|ke|kepada|إلى|الى|till|til|ում|kimə|kime|кімге|кимге|kimga|${PAYEE_NOUNS})\s*[:：]`, 'iu');
const SENDER_FIELD = new RegExp(String.raw`(?:^|[\n|/;])\s*(?:${PAYER_NOUNS})\s*[:：]\s*([^\n|/;]{2,60})`, 'iu');
const RECEIVER_FIELD = new RegExp(String.raw`(?:^|[\s|/;,.])(?:to|${PAYEE_NOUNS})\s*[:：]`, 'iu');
/** The name of a bank or of a wallet, where money was sent to. */
const BANKISH = /bank|banqu|banco|banca|банк|بنك|مصرف|τράπεζα|money|wallet|pay(?!\p{L})|momo(?!\p{L})|mobile/iu;
/** "12.40GEL / (*2211) / BLUE DOOR BOOKS / Balance: 310.00GEL / Put aside: 0.20GEL / In your Holiday box: 2.40GEL": the record ends with what is left. */
const OPENS_A_RECORD = /^\s*[-+]?\s?(?:[\p{Sc}\p{L}]{1,4}\s?)?\d[\d.,\s]*(?:[\p{Sc}\p{L}]{1,4}\.?)?[ \t]*\n[^\n]{0,48}[*•xX·●∗][\d*•xX.#·●∗-]{3,}\)?[ \t]*\n/u;
const ofTheRecord = (source: string, from: number, placed: Placed[]): Placed[] => {
  if (!OPENS_A_RECORD.test(source.slice(from))) return placed;
  const left = placed.find(({ role }) => role === BALANCE || role === AVAILABLE);
  return left ? placed.map((item) => (item.figure.start > left.figure.end && (item.role === 'm' || item.role === '') ? { ...item, role: SUMMARY, owner: SUMMARY, by: null, verb: null } : item)) : placed;
};
/** "Purchase of SAR 24.90 at NORTHSHOP. You have spent SAR 1,240.00 of your monthly budget.": of two sums, the one a budget has used up was not paid now. */
const besideTheLimit = (source: string, placed: Placed[]): Placed[] => {
  const main = placed.filter((item) => item.role === 'm' || item.role === '');
  const counts = main.length < 2 ? [] : main.filter(({ figure }) => countsOfALimit(source.slice(0, figure.start), source.slice(figure.end)));
  // "… of your £200.00 budget": and neither was the budget.
  const used = main.filter((item) => counts.includes(item) || counts.some(({ figure }) => /^(?=[\p{L}\p{M}'’\s-])(?:[\p{L}\p{M}'’-]+[^\S\n]|[^\S\n]){0,7}(?:[\p{L}\p{M}'’-]+)?\p{Sc}?$/u.test(source.slice(figure.end, item.figure.start))));
  return used.length && used.length < main.length ? placed.map((item) => (used.includes(item) ? { ...item, role: SUMMARY, owner: SUMMARY, by: null, verb: null } : item)) : placed;
};
/** "SAR 5,000 left of the limit SAR 50 purchase at NORTHSHOP": a figure opens the text and a label follows each figure, so either sum may be the payment. */
const labelsBehind = (source: string, marks: readonly WorldMark[], placed: Placed[]): Placed[] => {
  const [first, second] = placed;
  if (!first?.figure.unit || !second?.figure.unit || /[\p{L}\d]/u.test(source.slice(0, first.figure.start)) || /[.:;,|\n]/.test(source.slice(first.figure.end, second.figure.start))) return placed;
  const label = marks.some((mark) => 'BAL'.includes(mark.meaning) && mark.start >= first.figure.end && mark.start <= first.figure.end + 2);
  const told = marks.some((mark) => 'dpna'.includes(mark.meaning) && mark.start >= second.figure.end && mark.start <= second.figure.end + 2);
  return label && told ? placed.map((item) => (item === first || item === second ? { ...item, role: 'm', owner: '' as Meaning, by: null, verb: null } : item)) : placed;
};
/**
 * A bank's own record in place of a sentence, each field on a line of its own, behind a bar or behind its label: "12.50 GEL / (*1234) /
 * SPAR / ნაშთი: 123.45 GEL / 13/10/26 14:32", "XXXX**1234 | Iznos 120,00 RSD | Gde: PEKARA | Raspoloživo 4.500,00 RSD". The sum stands
 * alone or behind one short label, and the digits of the card or the account have a field to themselves.
 */
const recordOf = (source: string, amount: WorldFigure, tail: { start: number; end: number } | null, from: number): 'in' | 'out' | 'card' | null => {
  if (!tail) return null;
  const cuts = [...source.matchAll(/\n+|\s\|\s/g)].map((bar) => [bar.index!, bar.index! + bar[0].length]);
  const labels = [...source.matchAll(FIELD_LABEL)];
  if (labels.length >= 4) for (const label of labels) cuts.push([label.index!, label.index!]);
  cuts.sort((a, b) => a[0] - b[0]);
  const fields: { start: number; end: number }[] = [];
  let at = from;
  for (const [start, end] of [...cuts, [source.length, source.length]]) { if (start > at && /[\p{L}\d]/u.test(source.slice(at, start))) fields.push({ start: at, end: start }); at = Math.max(at, end); }
  const sum = fields.find(({ start, end }) => amount.start >= start && amount.end <= end);
  const digits = fields.find(({ start, end }) => tail.start >= start && tail.end <= end);
  if (fields.length < 3 || !sum || !digits || sum === digits) return null;
  if (!/^\s*(?:\p{L}[\p{L}\p{M}.'’-]*\s?){0,3}[:：]?\s*$/u.test(source.slice(sum.start, amount.start)) || /[\p{L}\d]/u.test(source.slice(amount.end, sum.end))) return null;
  // Nothing but the masked digits and the name of the card: "(*1234)", "Kartica: Visa Gold XXXX********1234", "VISA CLASSIC 100 (***1234)".
  if (!/^\s*(?:\p{L}[\p{L}\p{M}.'’-]*\s){0,3}(?:\p{L}[\p{L}\p{M}.'’-]*\s?)?[:：]?\s?(?:[\p{L}\d][\p{L}\p{M}\d.'’-]*\s){0,7}[\s(\[]*(?=[^\s]*[*•xX.#·●∗])[\d*•xX.#·●∗-]{4,}[)\]\s]*$/u.test(source.slice(digits.start, digits.end))) return null;
  const said = fields.map(({ start, end }) => source.slice(start, end));
  // Somebody's name behind the label. "From: ****8888 / To: ****4444" names nobody: the digits in front are the reader's own account.
  const named = (field: string): boolean => /\p{L}{2}/u.test(field.replace(/^[^:：]*[:：]/u, ''));
  const payer = said.filter((field) => RECORD_FROM.test(field));
  const payee = said.filter((field) => RECORD_TO.test(field));
  if (payer.some((field) => !named(field))) return 'out';
  if (payer.length) return payee.some(named) ? null : 'in';
  return payee.length ? 'out' : 'card';
};
/** Whether the text names a movement and says nothing else: no verb of its own, no question, no advice. */
const isPlainLine = (source: string, lead: number, to: number, marks: readonly WorldMark[], placed: readonly Placed[], small: SaysNothing): boolean => !/[?？؟]/.test(source.slice(0, to)) && !strangeWord(source, lead, to, marks, placed, small) &&
  // Scripts without capitals cannot show which word is a name: only a short one is let through, or one that begins or ends with a trade: "شركة … للكهرباء".
  ((rest: string): boolean => {
    const words = rest.match(/[\p{Lo}\p{Script=Georgian}][\p{L}\p{M}]*/gu) ?? []; const letters = words.join('').length;
    return letters <= 16 || (letters <= 40 && words.length <= 5 && !/\S\s{3,}\S/u.test(rest.trim()) && [words[0], words[words.length - 1]].some((word) => tradesOf(word ?? '').length > 0));
  })(leftOver(source, lead, to, marks, placed));
/** "Zahlung in 30 Tagen", "Pay in 4", "in 3 rate": bought now, paid later. */
const PAID_LATER = /(?<!\p{L})(?:pay(?:ment)? (?:later|in \d)|(?:in|within|innerhalb von|binnen|binnen de|dans|sous|en|em|tra|entro|om|inom|innen|za|w ciągu|до|через)\s\d{1,3}\s(?:interest-free\s|zinslosen\s|sin intereses\s)?(?:days?|weeks?|months?|payments?|instal?ments?|tagen?|wochen|monaten|raten|dagen|weken|maanden|termijnen|jours|semaines|mois|fois|d[ií]as|semanas|meses|cuotas|plazos|dias|parcelas|giorni|settimane|mesi|rate|dagar|dager|dage|dni|rat(?:ach|y)?|дн\p{L}*))(?!\p{L})/iu;
/** What the last sentence of a purchase alert may add, with no figure of money: "Il sera débité sous 2 jours." */
/* "Use 432111 for ¤ at NOON", "Codigo 432111 para compra de ¤", "432111 pour ¤ chez AMAZON", "رمزك المؤقت 432111 لشراء ¤": a number of four to eight digits
   that the reader is given to type in. It comes before the payment, which the bank tells again once it is made. */
/** What asks for it, right in front of the digits. "WALMART USA 1234" is a branch. */
const TYPE_IT_IN = new RegExp(String.raw`(?<!\p{L})(?:use|enter|input|type|key\s+in|usar?|utilice|utiliza|introdu[cz]\p{L}+|ingres[ae]\p{L}{0,2}|digit[ae]|insira|saisi(?:ssez|r)|entrez|tapez|composez|utilisez|inserisci|inserire|utilizza|` +
  String.raw`geben\s+sie|verwenden\s+sie|nutzen\s+sie|gunakan|masuk+an|nh[aậ]p|wpisz|u[żz]yj|podaj|zadejte|zadajte|pou[žz]ijte|voer|gebruik|ange|använd|indtast|brug|bruk|syötä|käytä|` +
  String.raw`введите|используйте|введіть|використайте|въведете|използвайте|unesite|koristite|introduce[țt]i|folosi[țt]i|használja|írja\s+be|sisestage|ievadiet|įveskite|εισ[αά]γετε|eisagete|` +
  String.raw`[أإا]دخل|[أإا]دخال|استخدم|استخدام|استعمل|ilagay|gamitin|ingiza|tumia|הזן|הזיני|הזינו|הקש|使用|输入|輸入)\s*` +
  String.raw`(?:(?:the|this|your|el|la|le|il|o|den|der|das|de|code|pin|otp|rvn|kod|kode|c[oó]digo|codice|mã|(?:ال)?رمز|(?:ال)?كود)\s+){0,3}[:：]?\s?$`, 'iu');
/** What it is called. The approval code of a payment that was made has the word for the approval beside it. */
const ITS_NAME = String.raw`(?:otp|pin|rvn|passcode|password|code|c[oó]digo|codice|kode?|kodu|koodi|kodas|kods|код|пароль|κωδικ[οό]ς|kodikos|clave|contrase[ñn]a|senha|parola|has[łl]o|heslo|lozinka|[şs]ifre(?:niz)?|jelsz[oó]|mã|mật\s+khẩu|kata\s+sandi|sandi)`;
const ITS_ARABIC_NAME = String.raw`(?:(?:ال)?رقم(?:ك|كم)?\s+(?:ال)?(?:سر[يى]|م[ؤو]قت|تحقق|تفعيل|ت[أا]كيد)|(?:ال)?(?:رمز|كود)(?:ك|كم)?|(?:ال)?كلم[ةه]\s+(?:ال)?(?:مرور|سر))(?:\s+(?:ال)?(?:سر[يى]|م[ؤو]قت[ةه]?|تحقق|تفعيل|ت[أا]كيد|مصادق[ةه]|[أا]مان|دخول|لمر[ةه]\s+واحد[ةه])){0,2}`;
const IS_IT = String.raw`\s*(?:[:：#=-]|(?:is|es|est|è|e|é|ist|adalah|هو|هي)(?!\p{L}))?\s*`;
/**
 * "Código de autorización 123456", "Onay kodu 123456", "Reference code 123456": what the bank wrote down when the payment was made, and nobody types
 * in. Banks print one-time codes under the same names, so it counts as such only behind a payment that is told as done.
 */
const NUMBER_OF_PAYMENT = /(?<!\p{L})(?:(?:c[óo]digo|codice|codul|code|cod|kode|koden|kod|k[óo]d|код)\s+(?:(?:de|di|do|da|van|af|av)\s+|d['’])?(?:autori[sz]\p{L}*|autoryza\p{L}*|aprob\p{L}*|aprova\p{L}*|авториза\p{L}*|r[ée]f[ée]ren\p{L}*|confirma[cç]\p{L}*|potwierdz\p{L}*)|(?:onay|provizyon|referans|i[şs]lem)\s+(?:kod\p{L}*|no|numaras[ıi])|(?:reference|confirmation|approval|authori[sz]ation|auth|transaction)\s+(?:code|no)|(?:autorisierungs|genehmigungs|referenz)code|(?:رمز|كود|رقم)\s+(?:ال)?(?:مرجع\p{L}*|عملي[ةه]))\.?(?!\p{L})(?:\s*[:：#=-]|\s+(?:is|es|jest))?\s*[A-Z\d]{4,12}(?![\p{L}\d])/giu;
/** "رمز الموافقة: 123456", "Approval code 123456": this name is given to no other number. */
const NUMBER_OF_APPROVAL = /(?<!\p{L})(?:(?:رمز|كود|رقم)\s+(?:ال)?(?:موافق[ةه]|تفويض)|approval\s+(?:code|no)|provizyon\s+(?:kod\p{L}*|no|numaras[ıi]))\.?(?!\p{L})\s*[:：#=-]?\s*[A-Z\d]{4,12}(?![\p{L}\d])/giu;
/** "Do not share it", "Enter the code": such a number is meant to be typed in. */
const TO_BE_TYPED = /(?<!\p{L})(?:share|disclose|reveal|enter|type|use|valid|expires?|otp|one[- ]?time|compart\p{L}*|ingres\p{L}*|introdu\p{L}*|digit\p{L}*|insir\p{L}*|v[áa]lid\p{L}*|condivid\p{L}*|inseri\p{L}*|podawaj|udost[ęe]pniaj|wpisz|payla[şs]\p{L}*|gir(?:in|iniz)|ge[çc]erli\p{L}*|teilen|eingeben|g[üu]ltig|partag\p{L}*|saisi\p{L}*|valable|deel|delen|сообща\p{L}*|введите|никому|تشارك\p{L}*|[أا]دخل|صالح\p{L}*)(?!\p{L})/iu;
const NAMED_CODE = new RegExp(String.raw`(?<![\p{L}\d])${ITS_NAME}${IS_IT}$`, 'iu');
const NAMED_ARABIC_CODE = new RegExp(String.raw`(?<!\p{L})${ITS_ARABIC_NAME}${IS_IT}$`, 'u');
const OF_A_PAYMENT_MADE = /(?<!\p{L})(?:auth\p{L}*|approval|autori\p{L}*|aprob\p{L}*|confirmation|transaction|txn|trx|ref\p{L}*|promo\p{L}*|discount|coupon|voucher|gift|swift|sort|branch|postal|zip|merchant|terminal|mcc|bic|store|country|agent|biller|company|[iİ][şs]lem|onay|provizyon|операци\p{L}*|авториза\p{L}*|الموافق[ةه]|التفويض|المرجع)[\s.]+\p{L}+[\s:：#=-]*$/iu;
/** What it is for, right behind the digits. */
const CODE_FOR = /^\s*[,–-]?\s*(?:(?:for|to|para|per|pour|f[üu]r|fuer|voor|til|till|f[öo]r|na|pro|pre|dla|za|για|gia|для|за|untuk|utk|bagi|kwa|cho|x[aá]c\s+nh[aậ]n|için|icin)(?!\p{L})|(?:هو|هي)?\s*ل\p{L}{3,})/iu;
/** "432111 adalah kode transaksi Anda", "432111 هو رمز شراء": the digits open the message, and their name follows. */
const ITS_NAME_BEHIND = new RegExp(String.raw`^\s*(?:is|es|est|è|é|e|ist|adalah|jest|je|är|er|là|هو|هي)\s+(?:\p{L}+\s+){0,3}?(?:${ITS_NAME}(?!\p{L})|(?:ال)?(?:رمز|كود))`, 'iu');
/** "Confírmalo con el código 000482", "Potwierdź kodem 000482", "أكدها بالرمز 000482": an order to the reader, so the payment waits for the digits. */
const CONFIRM_WITH = new RegExp(String.raw`(?:^|[.!?¿¡…:\n]\s*|\s[-–]\s)(?:(?:please|kindly|por\s+favor|bitte|merci\s+de|veuillez|gelieve|v[äa]nligen|prosz[ęe]|pros[íi]m|silakan|mohon|يرجى|من\s+فضلك),?\s+)?(?:` + [
  String.raw`confirm|verify|authori[sz]e|approve|validate|(?:conf[ií]rm|autor[ií][zc]|v[aá]l[ií]d|apru[eé]b|aprov|verif[ií]c)(?:[ae]|ar|que)(?:l[oa]s?)?|verif[ií]que(?:l[oa]s?)?|(?:confirm|valid|autoris|authentifi)(?:ez|er)(?:-(?:l[ea]s?|vous))?|conferm[ai](?:l[oa]|re)?|(?:verifica|autorizza|convalida|valida)(?:l[oa]|re)?`,
  String.raw`(?:best[äa]tig|autorisier)en\s+sie|best[äa]tige|bevestig(?:en)?|keur|bekr[äæ]fta?|bekrefta?|godk[äa]nn|godkjenn|godkend|vahvista|hyv[äa]ksy|sta[ðd]festu|potwierd[źz](?:cie)?|zatwierd[źz]|autoryzuj|potvr[ďd](?:te|i(?:te)?)?|potrdi(?:te)?|odobri(?:te)?|ov[ěe][řr]te|autorizujte`,
  String.raw`patvirtinkite|apstipriniet|kinnitage|подтверд(?:ите|и)|п[іи]дтверд(?:[іи]ть|и)|потв[ъ]?рд(?:ете|и(?:те)?)|επιβεβαι[ώω]στε|επιβεβα[ίι]ωσε|confirma[țtţ]i|confirm[ăa]|valideaz[ăa]|autorizeaz[ăa]|er[őo]s[íi]ts[ed]\s+meg|hagyja\s+j[óo]v[áa]`,
  String.raw`konfirmasi(?:kan)?|sahkan|verifikasi(?:kan)?|kumpirmahin|i-?confirm|i-?verify|thibitisha|bevestig|[أا]ك[ّ]?د(?:ها|ه|وا|ي)?|قم\s+بت[أا]كيد(?:ها|ه)?|אשרו?|תאשרו?|ת[أا]یید\s+کنید`,
].join('|') + String.raw`)(?![\p{L}\p{M}])(?:[ \t]+[^\s.!?]+){0,5}?[ \t]+(?:` +
  String.raw`c[óo]digo|codice|codul|codes?|cod|kode|koden|kod(?:em|om|as|u|ą)?|k[óo]d(?:dal|om|em)?|koodi(?:lla)?|код(?:ом|от|а)?|κωδικ[όο]ς?|clave|otp|pin|tan|passcode|senha|парол(?:ем|ь)|has[łl]em|heslem|[بل]?(?:ال)?(?:رمز|كود)|ב?קוד|کد)` +
  String.raw`(?:[ \t]+(?:sms|otp|pin|(?:d[ei]\s+)?(?:segur\p{L}*|verific\p{L}*|sicurezza|conferma|s[ée]curit[ée]|v[ée]rification|validation|autoryzacyjnym|weryfikacyjnym)|подтверждения|підтвердження|التحقق|السري|المؤقت|التالي))?[ \t]*[:：]?[ \t]?$`, 'iu');
/** …and where the order stands last: "000482 koduyla onaylayın", "Mit Code 000482 bestätigen", "Erősítse meg a 000482 kóddal". */
const CONFIRM_BEHIND: readonly (readonly [RegExp, RegExp])[] = [
  [/(?:^|[.!?\n])\s*(?:\p{L}+\s+){0,3}$/u, /^\s*(?:numaral[ıi]\s+|raqamli\s+)?(?:(?:kod|[şs]ifre)\p{L}*|код\p{L}*)\s+(?:(?:ile|il[əe]|bilan|арқылы|менен)\s+)?(?:onaylay[ıi]n|do[ğg]rulay[ıi]n|tamamlay[ıi]n|t[əe]sdiql[əe]yin|tasdiqlang|растаңыз|ырастаңыз)/iu],
  [/(?:^|[.!?\n])\s*mit\s+(?:dem\s+|der\s+)?(?:(?:sms-?)?code|tan)\s*$/iu, /^\s*(?:best[äa]tigen|freigeben|autorisieren)/iu],
  [/(?:^|[.!?\n])\s*(?:er[őo]s[íi]ts[ed]\s+meg|hagyja\s+j[óo]v[áa])\s+(?:az?\s+)?$/iu, /^-?\p{L}{0,2}\s*k[óo]d(?:dal|ot)/iu],
];
/** A line with nothing else in it. */
const ALONE = (before: string, behind: string): boolean => /(?:^|\n)\s*$/.test(before) && /^\s*(?:\n|$)/.test(behind);
const isHandedOver = (source: string, at: number, length: number, opens: number, marks: readonly WorldMark[]): boolean => {
  const before = source.slice(Math.max(0, at - 90), at); const behind = source.slice(at + length, at + length + 60);
  const wanted = TYPE_IT_IN.exec(before);
  if (wanted && !wanted[0].startsWith('USA')) return true;
  if (at >= opens && (CONFIRM_WITH.test(before) || CONFIRM_BEHIND.some(([ahead, order]) => order.test(behind) && ahead.test(before)))) return true;
  if (OF_A_PAYMENT_MADE.test(before)) return false;
  const first = at >= opens && !/[\p{L}\d]/u.test(source.slice(opens, at));
  if (first && (CODE_FOR.test(behind) || ITS_NAME_BEHIND.test(behind))) return true;
  if (NAMED_ARABIC_CODE.test(before)) return true;
  // Vietnamese "mã" is the code, and written without its accent the word for many things.
  if (/(?<![\p{L}\d])m[aã]\s*[:：]?\s*$/iu.test(before) && /^\s*x[aá]c\s+(?:nh[aậ]n|th[uự]c)(?!\p{L})/iu.test(behind)) return true;
  const named = NAMED_CODE.exec(before);
  if (named && (CODE_FOR.test(behind) || !/[\p{L}\d]/u.test(source.slice(opens, at - named[0].length)))) return true;
  // "الرقم السري المؤقت لعملية الشراء من AMAZON بمبلغ 450.00 ريال هو 432111", and one that has a line of its own beside the word.
  return marks.some((mark) => mark.meaning === CODE && (mark.end <= at
    ? (/(?:^|\s)(?:هو|هي|is|est|ist|adalah)\s*$/iu.test(before) && !/[.!?؟](?=\s)|\n/u.test(source.slice(mark.end, at))) || (ALONE(source.slice(0, at), source.slice(at + length)) && !/\n[^\n]*\n/.test(source.slice(mark.end, at)))
    : ALONE(source.slice(0, at), source.slice(at + length)) && !/\n[^\n]*\n/.test(source.slice(at + length, mark.start))));
};
const SETTLES_LATER = /[.!]\s+(?:\p{L}+(?:['’]\s?|\s)){0,3}?(?:(?:sera|seront)\s+(?:d[ée]bit|pr[ée]lev)|will\s+be\s+(?:debited|charged|taken|deducted)|(?:wird|werden)\s+(?:\p{L}+\s+){0,4}?(?:abgebucht|belastet)|(?:sar[àa]|verr[àa])\s+addebitat|se\s+(?:cargar[áa]|descontar[áa]|debitar[áa])|ser[áa]\s+(?:cargad|debitad|descontad)|zostanie\s+(?:pobran|obci[ąa][żz]on)|wordt\s+(?:\p{L}+\s+){0,4}?afgeschreven)[^.!?\n\p{Sc}]{0,70}[.!]?\s*$/iu;
/** "Konfirmasi pembayaran", "Xác nhận thanh toán", "ยืนยันการชำระ": "confirm the payment" as well as "payment confirmation". */
export const CONFIRMATION = /^\s*(?:konfirmasi|x[áa]c\s+nh[ậa]n|ยืนยัน)/iu;
/** …"towards your Credit Card" names the card that is paid off, whatever other card the text speaks of. */
const TO_A_CREDIT_CARD = /(?<!\p{L})(?:to|towards?|for|against)\s+(?:(?:your|the|my)\s+)?(?:\p{L}+\s+){0,3}credit\s+card(?!\p{L})/iu;
/** Cards that are filled before they pay. What a credit card owes is another matter. */
const FILLED_FIRST = /(?<!\p{L})(?:fastag|(?:prepaid|pre-paid|gift|meal|food|forex|toll|nol)\s+(?:\p{L}+\s+)?card|(?:transit|metro)\s+card)(?!\p{L})/iu;
/** A fee that was made smaller. */
const LESSENED = /(?<!\p{L})(?:cut|slashed|dropped|waived|halved|reduced|lowered)(?!\p{L})/iu;
/** "Includes", "inkl.", "davon", "dont", "di cui", "в т. ч.": what follows is a part of what was said. */
const PART_OF_IT = /(?<!\p{L})(?:includ(?:es|ing|ed)|incl\.?|inkl\.?|einschlie(?:ß|ss)lich|davon|darin|dont|y\s+compris|incluye|incluid[oa]s?|incluyendo|de\s+l[oa]s\s+cuales|inclui|incluindo|sendo|di\s+cui|inclus[oiae]|compres[oiae]|waarvan|inclusief|w\s+tym|včetně|vrátane|z\s+toho|ebből|din\s+care|из\s+них|включая|в\s+т(?:ом\s+числе|\.\s?ч\.?)|у\s+тому\s+числі|heraf|herav|varav|josta|dahil)[\s:(]*(?:a\s+|an\s+|the\s+|una?\s+|eine?\s+|une?\s+)?$|(?:شامل[ةا]?|منها|うち|內含|内含|含|포함)[\s:(（]*$/iu;
const PART_WORDS = /(?<!\p{L})(?:includ(?:es|ing|ed)|inklusive|einschlie(?:ß|ss)lich|davon|darin|dont|compris|incluye|incluid[oa]s?|incluyendo|cuales|inclui|incluindo|cui|inclus[oiae]|compres[oiae]|waarvan|inclusief|včetně|vrátane|toho|ebből|care|из\s+них|включая|в\s+том\s+числе|у\s+тому\s+числі|heraf|herav|varav|josta|dahil)(?=\s(?:[^.!?\n]|\.\d){0,16}\d)/giu;
/** Whom to call, where to look, what to press: the lines a bank prints under every alert. */
const ANOTHER_MATTER = /(?:https?:\/\/|www\.|(?<![\p{L}\d])[a-z0-9-]+\.(?:com|net|org|co|bank|[a-z]{2})(?![\p{L}\d]))|(?:\+?\d[\s().–-]{0,2}){5,15}(?!\d)|(?<!\p{L})(?:call|contact|visit|view|see|open|tap|click|log\s?in|sign\s?in|check|download|reply|app)(?!\p{L})/iu;
/** "Your payment", "tu pago", "ödemeniz": whose payment it was says who paid. Not "your transfer", which may be one in. */
const YOUR_PAYMENT = /(?<!\p{L})(?:(?:your|tu|su|votre|ton|seu|sua|tuo|suo|ihre|deine|uw|je|jouw|din|ditt|deres|twoj\p{L}*|tvoje|vaše|vaša|ваш\p{L}*|твой|твоя)\s+(?:\p{L}+\s+)?(?:payment|pago|paiement|pagamento|zahlung|kartenzahlung|betaling|betalning|płatność|platnosc|platba|platbu|plaćanje|плат[её]ж|оплата|плащане|уплата)|plata\s+(?:dvs|ta|dumneavoastră)|(?:η\s+)?πληρωμή\s+σας|ödemen(?:iz)?|ödənişin(?:iz)?|төлеміңіз|төлөмүңүз|to['‘’ʻ]?lovingiz|maksusi|maksunne|fizetés(?:ed|e)|pembayaran\s+(?:anda|kamu)|thanh\s+toán\s+của\s+(?:bạn|quý\s+khách)|malipo\s+yako|پرداخت\s+شما|دفعت(?:ك|كم))(?!\p{L})/iu;
/**
 * "Get $50.00 at Nike", "Ahorra 5,00 € en Zara": an order to the reader right before the amount is an advert. Words that a bank
 * also uses for money that came or went ("Nhận", "รับ", "Belanja", "Erhalten") are left out.
 */
const OFFERED = /^[^\p{L}\d]*(?:(?:(?:buy|shop|order)\s+now(?:\s+(?:for|from))?|(?:finish|complete)\s+your|pay\s+(?:in\s+\d|later|over\s+time)(?:\s+for\s+your)?|kauf(?:e|en\s+sie)\s+jetzt(?:\s+(?:für|ab))?|compra\s+ahora(?:\s+(?:por|desde))?|achetez(?:\s+maintenant)?(?:\s+(?:pour|dès))?|acquista\s+ora(?:\s+(?:a|da|per))?|compre\s+agora(?:\s+(?:por|a\s+partir\s+de))?|koop\s+nu(?:\s+voor)?|kup\s+teraz(?:\s+za)?|get|earn|save|spend|win|enjoy|claim|grab|redeem|unlock|score|ahorra|gana|cons[ií]gue|ll[eé]vate|obt[eé]n|gasta|[ée]conomisez|gagnez|profitez de|obtenez|d[ée]pensez|spar(?:e|en sie)|sichere? dir|erhalte|hol dir|gewinne|risparmia|guadagna|ottieni|spendi|vinci|economize|ganhe|receba|gaste|poupe|aproveite|bespaar|krijg|win|verdien|spendeer|besteed|zaoszczędź|odbierz|zyskaj|wygraj|wydaj|spara|tjäna|vinn|vind|tjen|säästä|voita|ansaitse|ušetřete|získejte|vyhrajte|utraťte|ušetrite|získajte|nyerj|szerezz|takaríts meg|költs|economisește|câștigă|primește|cheltuie|κερδίστε|εξοικονομήστε|получите|сэкономьте|выиграйте|потратьте|заработайте|отримайте|заощаджуйте|виграйте|витратьте|[اإ]حصل عل[ىي]|[اإ]ربح|وف[ّ]?ر|[أا]نفق|dapatkan|hemat|menangkan|raih|jimat|menangi|manalo ng|makakuha ng)(?!\p{L})[\s:]*(?:(?:up to|hasta|jusqu['’]à|bis zu|fino a|até|tot|nawet|do|upp till|op til|opptil|jopa|až|akár|până la|έως|до|حتى|hingga|sampai|an extra|another|un|une|una|um|uma|einen|a|de)\s+){0,2})$/iu;
/**
 * "Split your purchase of $45.00 into 4 payments", "3개월 할부로 전환하세요", "可申请分期": the bank offers to spread a payment it told
 * about before. Not "3개월 할부", "分割3回", "en 3 cuotas", which say how a purchase was made. Each pair: an order, and into what.
 */
export const SPLIT_OFFER = new RegExp([
  ...([
    [String.raw`(?<!(?:is|was|are|were|been|being)\s)(?:split|spread|divide|convert|turn|switch|change)`, String.raw`(?:into|over|in|to)\s(?:\p{L}+\s){0,2}(?:\d{1,2}\s)?(?:\p{L}+[-\s]){0,2}(?:instal?ments?|emis?|payments?|months?|parts?)`],
    ['kunt|kun|betaal|betalen|splits(?:en)?|spreid(?:en)?|verdeel|verdelen|deel', String.raw`in\s(?:\d{1,2}|twee|drie|vier)\s(?:gelijke\s)?(?:delen|termijnen|keer|stukken|maanden|betalingen)`],
    ['kannst|können|kann|zahle?|zahlen sie|teile?|verteile?|verteilen sie|wandle|wandeln sie|splitte', String.raw`raten(?:zahlung|kauf)?|teilzahlung(?:en)?|monaten`],
    ['peut|peux|pouvez|payez|payer|paie|r[ée]gle[rz]|[ée]tale[rz]?|[ée]chelonne[rz]|fractionne[rz]|divise[rz]', String.raw`en\s(?:\d{1,2}|deux|trois|quatre|plusieurs)\s(?:fois|mensualit[ée]s|mois)|sur\s\d{1,2}\smois`],
    ['pued(?:e|es)|div[ií]de(?:la|lo)?|dividir(?:la|lo)?|fracci[oó]na(?:r)?(?:la|lo)?|apl[aá]za(?:r)?(?:la|lo)?|difi[eé]re(?:la|lo)?|diferir(?:la|lo)?|paga|p[aá]sa(?:la|lo)?|convi[eé]rte(?:la|lo)?|convertir(?:la|lo)?|financia(?:r)?(?:la|lo)?|cambia', 'plazos|cuotas|meses|partes|pagos|msi'],
    ['puoi|pu[oò]|divid(?:i|ere)(?:l[oa])?|suddivid(?:i|ere)|rateizza(?:re)?|trasforma(?:re)?|paga(?:re)?', String.raw`(?:in|a)\s(?:\d{1,2}\s)?(?:comode\s)?(?:rate|volte|mesi)`],
    ['pode|parcel(?:e|ar)|fracion(?:e|ar)|divid(?:a|ir)|pag(?:ue|ar)|transform(?:e|ar)', String.raw`em\s(?:até\s)?\d{1,2}\s?(?:x|vezes|meses)|parcelas|presta[çc][õo]es`],
    ['możesz|można|rozłóż|rozłożyć|podziel(?:ić)?|zamie(?:ń|nić)|rozdziel(?:ić)?|spłaca(?:j|ć)', 'rat(?:y)?|części'],
    ['můžete|môžete|rozlož(?:te|it|iť)?|rozděl(?:te|it)?|rozdeľ(?:te)?|rozdeliť|převeďte|preveďte', String.raw`splát\p{L}*|část\p{L}*|čast\p{L}*`],
    ['poți|puteți|μπορείτε|μπορείς|împarte|împărțiți|transformă|plătește|εξοφλήστε|εξόφλησε|πληρώστε|χωρίστε|σπάστε|μετατρέψτε', 'rate|δόσεις'],
    ['može(?:te|š)?|podijeli(?:te)?|podeli(?:te)?|raspodijeli(?:te)?|razdijeli(?:te)?|razdeli(?:te)?', String.raw`rat[aeu]|obrok\p{L}*`],
    ['можете|можно|можна|може|раздел(?:ите|ить|и)|разбейте|разбить|оформ(?:ите|ить|и)|переведите|перевести|платите|разделете|разсрочете|розділ(?:іть|ити)|розбийте|розбити|оформ(?:іть|ити)', String.raw`част\p{L}*|рассрочк\p{L}*|плат[её]ж\p{L}*|вноски|разсроч\p{L}*|розстрочк\p{L}*`],
    ['قسّ?ط(?:ي|وا)?|حوّ?ل(?:ي|وا)?|قسّ?م(?:ي|وا)?|يمكنك|بإمكانك|بامكانك', String.raw`على\s\d{1,2}|[أا]قساط|تقسيط\p{L}*|دفعات`],
    ['פצלו?|חלקו?|פרסו?|פרוס', 'תשלומים'],
    ['قسطی|اقساط|قسط', 'تبدیل|کنید|بپردازید'],
    ['ubah|jadikan|ganti|cicil|tukar|bayar|pecah|hatiin|gawing|i-convert|chuyển|đổi|chia', 'cicilan|ansuran|kali|installment|hulugan|trả góp|kỳ'],
  ] as const).map(([order, parts]) => String.raw`(?<!\p{L})(?:${order})(?!\p{L})(?:[^.!?؟\n]|\.\d){0,90}?(?<!\p{L})(?:${parts})(?!\p{L})`),
  String.raw`(?<!\p{L})(?:(?:want|need|fancy|like|you\scan)\s(?:to\s)?(?:split|spread)|in\s(?:\d{1,2}\s)?(?:raten|teilzahlungen)\s(?:aufteilen|umwandeln|zahlen|zu zahlen)|dela upp|delbetala|delbetal|del opp|del køb\p{L}*|opdel|jaa)(?!\p{L})|¿[^?\n]{0,40}(?:fraccionar|aplazar|diferir|financiar)`,
  String.raw`(?:taksi[td]\p{L}*|hissə\p{L}*)\s(?:böl|yap|dönüştür|ayır|bölün)\p{L}*|taksitlendir\p{L}*|részletre\s(?:vált|bont)\p{L}*|(?:ossza|oszd)\sfel`,
  '(?:分割払い|リボ払い|リボ|分割)[にへ]?(?:変更|切り?替|でき|可能|いかが)|할부\\s?(?:로|으로)?\\s?(?:전환|변경|바꾸|바꿔|나눠|나누)',
  '(?:可|能|点击|點擊|立即|马上|馬上|轻松|輕鬆)以?(?:申请|申請|办理|辦理|享|选择|選擇)?(?:账单|帳單)?分期|(?:申请|申請|办理|辦理)(?:账单|帳單)?分期',
  '(?:ईएमआई|किस्तों|किश्तों|EMI)\\s?में\\s?(?:बदल|बाँट|बांट)|(?:แบ่ง(?:จ่าย|ชำระ)|ผ่อน(?:ชำระ|จ่าย)?)[^\\n]{0,24}(?:ได้|เลย|สบาย)|เปลี่ยน[^\\n]{0,30}(?:ผ่อน|แบ่ง)',
].join('|'), 'iu');
/** "$50.00 off at Nike", "5,00 € offerts chez Zara", "£12.00 left for Groceries": money to be had, or left in a budget. */
const OFFERED_AFTER = /^\s?(?:off|back)\s(?:at|on|your|when|with|for)(?!\p{L})|^\s?(?:to\s(?:use|spend)|left\s(?:for|in|to\sspend)|away\sfrom)(?!\p{L})|^\s?(?:de\s(?:descuento|r[ée]duction|remise|desconto)|di\s(?:sconto|cashback)|offert[es]*|rabatt|gutschein|korting|kortingsbon|zni[żz]ki|rabatu?|slevy|zľavy|kedvezm\p{L}*|reducere|скидк\p{L}*|знижк\p{L}*|отстъпка|indirim\p{L}*|خصم\s(?:على|عند)|הנחה|diskon|diskaun|giảm\sgiá|ส่วนลด|割引|할인|优惠|優惠)(?!\p{L})/iu;
/** "£5.00 at PRET ¦ Your first coffee is on us", "Geht auf uns": somebody else pays. Of the next one it is an offer beside the payment. */
const ON_US = /(?<!(?<!\p{L})next\s(?:\p{L}+\s){0,3})(?<!\p{L})(?:(?:is|are|it['’]?s|this\sone['’]?s|that['’]?s)\son\s(?:us|the\shouse)|geht\sauf\suns|c['’]est\spour\snous|offriamo\snoi|invita\sla\scasa|corre\spor\snuestra\scuenta|[ée]\spor\snossa\sconta)(?!\p{L})/iu;
/** "Price drop! … now $45.00", "Hulu raised its price", "Preisalarm": what something costs. "PRICE CHOPPER" is a shop: only the plain word, or one that opens the text. */
const PRICE_TALK = /(?<!\p{L})(?:prices?|Preis(?:e|es|alarm|senkung|sturz|nachlass)?|prix|precios?|prezz[oi]|pre[çc]os?|prijs\p{L}*|priset?|prisen|cen[aeęy]|цен[аыу]|ціна|fiyat\p{L}*|τιμή|harga|giá\s(?:bán|mới)|السعر|سعر|מחיר)(?!\p{L})|ราคา|価格|値下げ|가격|价格|價格|降价|降價|^[^\p{L}\d]*(?:Price\s(?:drop|alert|cut|update)|Baisse\sde\sprix|Alerte\sprix|Bajada\sde\sprecio|Alerta\sde\s(?:precio|preço)|Calo\sdi\sprezzo|Queda\sde\spreço|Prijs(?:alarm|daling)|Spadek\sceny|Prissänkning|Prisfald|Hinnanalennus)/u;
/** "Rate your purchase of $45.00 at Nike", "How was your …?": the shop or the bank wants an opinion on a payment it told about before. */
const ASKS_OPINION = /^[^\p{L}\d]*(?:please\s+|bitte\s+|por favor,?\s+)?(?:(?:rate|review|track)\s+(?:your|this|the|us|my|our)|how\s+(?:was|did|would|is)|tell\s+us|share\s+your|bewerte(?:n sie)?|wie\s+war|[ée]valuez|notez|donnez(?:-nous)?\s+votre\s+avis|val[oó]ra(?=\s+(?:tu|su|el|la|los|las|nuestr\p{L}*|esta|este|c[oó]mo)(?!\p{L})|[^\p{L}\d]*$)|eval[uú]a|califica|punt[uú]a|cu[eé]ntanos|qu[eé]\s+tal|valuta(?=\s+(?:il|la|lo|i|le|l['’]|come|quanto|questa|questo)(?!\p{L}))|com['’]è\s+andato|avalie|como\s+foi|beoordeel|hoe\s+was|oceń|jak\s+oceniasz|ohodnoťte|hodnoťte|jak\s+jste|értékeld|értékelje|evalueaz[aă]|αξιολογήστε|оцените|как\s+вам|оцініть|оценете|ocijenite|ocenite|değerlendirin|puanlayın|betygsätt|hur\s+var|bedøm|vurder|hvordan\s+var|arvioi|قيّ?م(?:وا)?|كيف\s+كان|امتیاز\s+دهید|דרגו?|איך\s+הי[הי]ת?|beri(?:kan)?\s+(?:rating|penilaian|ulasan)|nilai(?:kan)?(?!\s+(?:transaksi|pembayaran|tagihan|transfer|belanja|pembelian|rp))|bagaimana|đánh\s+giá|i-rate|kumusta\s+ang|ให้คะแนน|รีวิว|रेट\s+करें|评价|评分|評價|評分|리뷰|평가|評価|レビュー)(?!\p{Ll})/iu;
/** "Your Nike order of $45.00 has shipped": where the parcel is, not a payment. */
const ORDER_SENT = /(?<!\p{L})(?:(?:your|je|uw|jouw|deine|ihre|votre|ta|tu|su|seu|sua|il tuo|la tua|twoje|vaše|tvoje|ваш|ваше|din|ditt|comanda ta|η παραγγελία)\s+(?:(?:\p{L}+|[\p{Sc}A-Z]{0,4}\s?\d[\d.,]*(?:\s?[\p{Sc}\p{L}]{1,4})?)\s+){0,2}(?:order|purchase(?=[^!?\n]{0,90}(?:shipped|dispatched|delivered|on its way))|parcel|package|delivery|bestelling|pakket|bestellung|sendung|paket|commande|colis|pedido|paquete|encomenda|ordine|pacco|zam[oó]wienie|objednávka|zásielka|заказ|замовлення|поръчка|beställning|bestilling|ordre)|sipari[sş]in(?:iz)?|rendelésed|pesanan\s+(?:kamu|anda)|đơn hàng|طلبك|注文|订单|訂單|주문)(?!\p{L}*\s*(?:n[o°.]|#)?\s*\d*\s*(?:was |is |has been )?(?:paid|charged|bezahlt|betaald|pay[ée]|pagad|pagat|opłacon))(?:[^.!?\n]|\.\d){0,90}?(?:shipped|dispatched|delivered|on\s(?:its|the)\sway|out\sfor\sdelivery|ready\s(?:for|to)\s(?:collect|pick)|sent|arriv|verzonden|bezorgd|geliefert|versandt|verschickt|zugestellt|unterwegs|expédi|livr[ée]|en route|enviad|entregad|en camino|a caminho|entregue|spedit|consegnat|wysłan|dostarczon|kargo|teslim|odeslán|doručen|odoslan|отправлен|доставлен|відправлен|изпратен|skickat|levererat|sendt|leveret|levert|kiszállít|feladt|dikirim|diantar|được gửi|đang giao|شحن|توصيل|发货|發貨|配送|送达|배송|발송|発送)/iu;
/** "Your card is loaded with ¤", "¤ was loaded onto your card", "La tua carta è stata caricata con ¤": the sum of the clause is written as ¤. Spanish "cargar en tu tarjeta" charges it. */
const CARD_FILLED = new RegExp([
  String.raw`(?<!\p{L})your\s+(?:[\p{L}\d&.'’*-]+\s+){0,5}?cards?(?!\p{L})[^.!?\n¤]{0,30}?\s(?:is|was|has\s+been|are)\s+(?:successfully\s+)?(?:re-?)?(?:loaded|topped\s+up|charged\s+up|funded|recharged)\s+(?:with|by)\s+¤`,
  String.raw`¤\s+(?:is|was|has\s+been|have\s+been|were)\s+(?:successfully\s+)?(?:re-?)?(?:loaded|topped\s+up|added)\s+(?:on|onto|to|into)\s+your\s+(?:[\p{L}\d&.'’*-]+\s+){0,5}?cards?(?!\p{L})`,
  String.raw`(?<!\p{L})(?:tu|su)\s+tarjeta(?!\p{L})[^.!?\n¤]{0,30}?\s(?:fue|ha\s+sido|est[áa])\s+(?:re)?(?:cargada|fondeada)\s+(?:con|por)\s+¤`,
  String.raw`(?<!\p{L})(?:seu|teu|o)\s+cart[ãa]o(?!\p{L})[^.!?\n¤]{0,30}?\sfoi\s+(?:re)?carregado\s+(?:com|em)\s+¤|¤\s+(?:foi|foram)\s+(?:re)?carregad[oa]s?\s+(?:no|para\s+o)\s+(?:seu|teu)\s+cart[ãa]o`,
  String.raw`(?<!\p{L})(?:votre|ta)\s+carte(?!\p{L})[^.!?\n¤]{0,30}?\sa\s+[ée]t[ée]\s+(?:re)?charg[ée]e\s+(?:de|avec|du\s+montant\s+de)\s+¤|¤\s+(?:a|ont)\s+[ée]t[ée]\s+(?:re)?charg[ée]e?s?\s+sur\s+(?:votre|ta)\s+carte`,
  String.raw`(?<!\p{L})(?:la\s+)?(?:tua|sua)\s+carta(?!\p{L})[^.!?\n¤]{0,30}?\s[èe]['’]?\s+stata\s+(?:ri)?caricata\s+(?:con|di)\s+¤|¤\s+(?:[èe]['’]?\s+stat[oi]|sono\s+stati)\s+(?:ri)?caricat[oi]\s+sulla\s+(?:tua|sua)\s+carta`,
  String.raw`(?<!\p{L})(?:twoja|pa[ńn]stwa|pana|pani)?\s*karta(?!\p{L})[^.!?\n¤]{0,30}?\szosta[łl]a\s+(?:zasilona|do[łl]adowana|na[łl]adowana)\s+(?:kwot[ąa]\s+|o\s+)?¤`,
  String.raw`(?<!\p{L})na\s+(?:va[šs]i|tvoji|tvou|va[šs]u|tvoju)\s+kart[uě](?!\p{L})[^.!?\n¤]{0,20}?\s(?:bylo?|bola?|bolo)\s+(?:nabito|dobito|nabit[ýy]ch|dobit[ýy]ch)\s+¤|(?<!\p{L})(?:va[šs]e|tvoje)\s+karta\s+(?:byla|bola)\s+(?:dobita|nabita)\s+(?:o\s+|[čc][áa]stkou\s+|sumou\s+)?¤`,
  String.raw`(?<!\p{L})cardul\s+(?:t[ăa]u|dvs\.?|dumneavoastr[ăa])\s+a\s+fost\s+(?:[îi]nc[ăa]rcat|alimentat)\s+cu\s+(?:suma\s+de\s+)?¤`,
  String.raw`(?<!\p{L})(?:va[šs]a|tvoja|tvoj)\s+kartica\s+je\s+(?:na|do)punjena\s+(?:s(?:a)?\s+|iznosom\s+(?:od\s+)?|za\s+)?¤|(?<!\p{L})(?:ваша|твоя)\s+карта\s+(?:была\s+|беше\s+)?(?:пополнена|заредена)\s+(?:на|с(?:ъс)?)\s+(?:сумму\s+)?¤|(?<!\p{L})(?:вашу|твою)\s+картку\s+поповнено\s+на\s+(?:суму\s+)?¤`,
  String.raw`(?<!\p{L})η\s+κάρτα\s+σ(?:ας|ου)\s+φορτίστηκε\s+με\s+¤|הכרטיס\s+של(?:ך|כם)\s+נטען\s+ב-?\s?¤|נטענו\s+¤\s+(?:ל|ב)כרטיס|תם\s+טעינת`,
  String.raw`(?<!\p{L})ditt?\s+kort(?:et)?\s+(?:har\s+(?:laddats|fyllts)\s+p[åa]?\s*med|er\s+(?:blitt\s+)?(?:lastet|fylt)\s+(?:opp\s+)?med|er\s+blevet\s+(?:tanket|fyldt)\s+op\s+med)\s+¤|(?<!\p{L})kartu\s+(?:anda|kamu)\s+(?:telah\s+|sudah\s+)?(?:diisi|ditop-?up)\s+(?:ulang\s+)?(?:sebesar\s+|dengan\s+)?¤`,
].join('|'), 'iu');
const FILLED = /(?<!\p{L})(?:has\s+been|was|is|a\s+[ée]t[ée]|ha\s+sido|fue|foi|[èe]['’`]?\s+stat[oa]|wurde|ist|werd|har\s+blitt|er\s+blevet|blev|zosta[łl][ao]?|byla?|bola?|je|est[áa]|[şs]arj|imetoz\p{L}+)(?!\p{L})/iu;
/** A ticket for the bus is filled from the reader's account: "Your nol card has been topped up". */
const TRAVEL_CARD = /(?<!\p{L})(?:nol|darb|hafilat|navigo|oyster|opal|myki|octopus|ez-?link|troika|тройка|подорожник|istanbulkart|hop\s+(?:fastpass|card)|presto|clipper|metrocard|transit|bus|metro|m[ée]tro|train|toll|salik|rapid\s*pass|suica|pasmo|icoca|t-?money|leap\s+card|snapper|bip!)(?!\p{L})|티머니|캐시비|레일플러스|悠遊卡|公交卡|交通卡|スイカ|パスモ/iu;
/** "You topped up £100.00 with your card", told by the app the money went into. A phone number in it makes it airtime. */
const TOPPED_UP = /(?:you(?:['’]ve|\s+have)?\s+topped\s+up|du hast(?:[^.!?\n]|\.\d){0,40}aufgeladen|vous avez rechargé|has recargado|recargaste|(?:você )?(?:re)?carregou|hai ricaricato|je hebt(?:[^.!?\n]|\.\d){0,40}opgewaardeerd|doładowałe[śs]|doładowała[śs]|(?:hesabınıza|bakiyenize)(?:[^.!?\n]|\.\d){0,40}yüklediniz|пополнили)(?![^\n]{0,60}(?:celular|m[óo]vil|mobile|phone|handy|telefon|t[ée]l[ée]phone|telemóvel|telefoon|airtime|телефон|\d(?:[\s().-]?\d){7,}))/iu;
/** The purse in an app, which is not a telephone: "Novčanik nadopunjen", "Rahakott laetud", "Кошелёк пополнен", "Wallet charged". */
const PURSE = new RegExp(String.raw`(?<!\p{L})(?:(?:e-?)?wallet|sald[ooiuá]\p{L}{0,2}|balance|guthaben|tegoed|solde|баланс\p{L}{0,2}|portfel\p{L}{0,2}|portmonetk\p{L}{1,2}|nov[čc]ani[kc]\p{L}{0,2}|нов[чћ]ани[кц]\p{L}{0,2}|портфейл\p{L}{0,2}|паричник\p{L}{0,2}|rahakot\p{L}{1,2}|pinigin\p{L}{1,2}|maci[ņn]\p{L}{0,2}|pen[ěe][žz]enk\p{L}{1,2}|pe[ňn]a[žz]enk\p{L}{1,2}|p[ée]nzt[áa]rc\p{L}{1,3}|denarnic\p{L}{1,2}|c[üu]zdan\p{L}{0,8}|portofel\p{L}{0,3}|portefeuille|portemonnaie|porte-monnaie|monedero|billetera|cartera|carteira|portafoglio|borsellino|plånbok\p{L}{0,2}|lommebok\p{L}{0,2}|tegnebog\p{L}{0,2}|lompak\p{L}{0,2}|veski\p{L}{0,2}|πορτοφόλι\p{L}{0,2}|кошел[её]\p{L}{1,3}|гаман\p{L}{1,3}|hamyon\p{L}{0,8}|ҳамён\p{L}{0,8}|ҳамьён\p{L}{0,8}|gapjy[kg]\p{L}{0,8}|әмиян\p{L}{0,8}|капчы[кг]\p{L}{0,8}|түрийвч\p{L}{0,5}|хэтэвч\p{L}{0,5}|kulet\p{L}{1,2}|portofol\p{L}{0,2}|dompet(?:mu)?|pitaka|pochi|mkoba|vi)(?!\p{L})|` +
  String.raw`محفظ\p{L}*|ארנק\p{L}*|کیف\s?پول|والٹ|वॉलेट|वालेट|ওয়ালেট|ওয়ালেট|வாலட்|钱包|錢包|ウォレット|지갑|กระเป๋า(?:เงิน|ตัง)?|(?<!\p{L})ví(?!\p{L})|საფულ\p{L}*|դրամապանակ\p{L}*`, 'iu');
const EACH_PURSE = new RegExp(PURSE.source, 'giu');
/** "goods purchased", "compra realizada", "списания": what a refund was for, though the word tells of something done. */
/** Between the word for a payment and the verb that says what became of it: "purchase that was debited", "compra cargada". */
/** A card, a statement, a limit, a fee, a payee: what a bank writes about beside a payment, and never a payment asked back. */
const OTHER_NEWS = /(?<!\p{L})(?:cards?|statements?|invoice|bill|limit|payee|beneficiary|fees|karten?|abrechnung|rechnung|tarjeta|extracto|estado\s+de\s+cuenta|factura|tarifas|comisiones|cartes?|relev[eé]|facture|tarifs?|carta|fattura|cart[ãa]o|fatura)(?!\p{L})|بطاق|الرسوم|مستفيد/iu;
/** Behind the sum: "from RAVI for your payment request". */
const FOR_MY_REQUEST = /(?<!\p{L})(?:for|on|towards|para|por|pour|für|per|voor|för|for|za)\s+(?:your|you|tu|su|sua|votre|ta|deine?|ihre?|jouw|je|uw|din|ditt)\s+(?:\p{L}+\s+){0,2}\p{L}+$/iu;
const APPLIED_FOR = /^(?:başvur|claims?$|applicat|заяв|müraciət|ariza|өтініш|арыз|hakemu|antrag|aanvra|ansökan|søknad|ansøgning)/iu;
const THAT_WAS = /^\s+(?:(?:that|which|que|qui|che|som)\s+(?:(?:was|were|is|has\s+been|had\s+been|got|fue|fueron|ha\s+sido|foi|a\s+[ée]t[ée]|[èe]\s+stat[oa]|blev|ble)\s+)?)?(?:already\s+|earlier\s+|previously\s+|wrongly\s+)?$/iu;
const THE_SUM_THAT = /(?<!\p{L})(?:amounts?|sum|money|te?xns?|trxn?s?|importe|monto|valor|montant|importo|somma|betrag|bedrag|kwot\p{L}*|сумм\p{L}*|(?:ال)?مبلغ)\s+(?:(?:that|which|que|qui|che)\s+(?:(?:was|has\s+been|had\s+been|fue|foi|a\s+[ée]t[ée]|[èe]\s+stat[oa])\s+)?)?(?:already\s+|earlier\s+|previously\s+|wrongly\s+)?$/iu;
const OF_A_PURCHASE = /compra|purchas|k[äa]uf|achat|achet|acquist|покуп|zakup|n[áa]kup|k[öo]p|kj[øo]p|k[øo]b|sat[ıi]n|al[ıi][şs]veri[şs]|belanja|pembelian|списани|списанн|куповин|cump[ăa]r|αγορ|شراء|خريد|רכיש|charge|cargo/iu;
/** "Realizaste una recarga", "you made a top-up": the verb says who did it, and not which way the money went. */
const MADE = /^(?:(?:you|tu|usted|vous|hai|has|ha|você|voce|kamu|anda|telah|sudah|đã|был[ао]?|was|has\s+been)\s+(?:have\s+|avez\s+)?)?(?:made|berhasil|sukses|success|exitos|con\s+[ée]xito|sucesso|riuscit|r[ée]ussi|erfolgreich|th[àa]nh\s+c[ôo]ng|tagumpay|ba[şs]ar[ıi]|успешн|успішн|pomy[śs]ln|realiz|hiciste|hizo|efectu|effettuat|effectu|fizeste|fez|fatto|melakukan|gemacht|get[äa]tigt|yapt|gedaan|gjort|соверш|выполн|сделал|зробил|здійсн)/iu;
/** Cards a phone's wallet keeps beside the bank's: what stands on them was not paid. */
export const NO_BANK_CARD = /(?<!\p{L})(?:gift|loyalty|membership|transit|public\s+transport|boarding|coupon|voucher|library|geschenk|cadeau|regalo|presente(?!\p{L})|hediye)/iu;
/** "melalui BANK MANDIRI", "dari BCA", "via ATM Bersama", "por PSE": where the money for a wallet came from. */
const THROUGH_A_BANK = /(?<!\p{L})(?:melalui|via|dari|from|through|lewat|daripada|por|desde|mediante|qua|từ|mula\s+sa|gamit\s+ang)\s+(?:(?:your|ang|tu|su|rekening)\s+)?(?:(?:[Bb]ank|BANK|ATM|PSE|VA|SPEI|FPX|InstaPay|PESONet|OTC)(?!\p{L})|(?:BCA|BRI|BNI|BSI|CIMB|Mandiri|MANDIRI|Permata|PERMATA|BTN|Danamon|DANAMON|BDO|BPI|Metrobank|UnionBank|Landbank|Maybank|Vietcombank|Techcombank|MB\s?Bank|VietinBank|BIDV|Agribank)(?!\p{L}))/u;
/** "ke GOPAY", "to your GCash", "naar PayPal": another provider's wallet, by its name. */
const ANOTHERS_PURSE = /(?<!\p{L})(?:ke|kepada|to|into|sa|al?|para|naar|auf|na|vào|đến)\s+(?:(?:your|e-?wallet|dompet|v[íi]|tu|su)\s+)?(?:go-?pay|ovo|dana|linkaja|shopee\s?pay|grab\s?pay|gcash|maya|paymaya|coins(?:\.ph)?|momo|zalo\s?pay|vnpay|viettel\s?money|true\s?money|touch\s?['’]?n\s?go|tng|boost|paypal|skrill|neteller|paytm|phonepe|bkash|nagad|easypaisa|jazzcash)(?!\p{L})/iu;
/** "Tcell 93 *** ** 71, +20 сомонӣ": the number that got the talk time. */
const HIDDEN_NUMBER = /(?<!\d)\+?\d{2,4}[\s()-]{0,2}(?:\d{2,4}[\s()-]{0,2}){0,2}[*•xX]{2,}[\s*•xX\d-]{0,10}\d{2,3}(?!\d)/u;
/** A telephone, by its word or by a number of which some digits may be hidden: "numer 600 *** 214", "+7 705 ***-**-18". */
const TELEPHONE = /(?<!\p{L})(?:phone|mobile|handy|gsm|sim|airtime|t[ée]l[ée]phon\p{L}*|telefon\p{L}*|telemóvel|celular|m[óo]vil|m[òo]bil|mobil\p{L}*|prepaid|pre-?pago|pr[ée]pay\p{L}*|pripejd|puhel\p{L}*|matkapuh\p{L}*|liittym\p{L}*|frel[íi]s\p{L}*|s[íi]man[úu]mer\p{L}*|predpla[čc]ni\p{L}*|k[õo]nekaart\p{L}*|k[õo]neaeg\p{L}*|priek[šs]apmaksas|sarunu|i[šs]ankstin\p{L}*|kont[öo]r\p{L}*|pulsa|телефон\p{L}*|мобильн\p{L}*|мобільн\p{L}*|мобилн\p{L}*|мобилен|единиц\p{L}*|бірлік\p{L}*|нэгж|номер\p{L}*|numer\p{L}*|numuram|numuru|broj\p{L}*|број\p{L}*|τηλ[εέ]φ\p{L}*|κινητ\p{L}*|χρόν\p{L}+\s+ομιλίας|(?:ال|لل|بال)?(?:هاتف|جوال|موبايل|خط|رقم)\p{L}{0,3}|تلفن|ت[يی]لفون|س[يی]م\s?[‌]?[كک]ارت|همراه|موبائل|فون|(?:ה|ל)?(?:טוקמן|נייד|סלולרי|טלפון)|मोबाइल|फ़?ोन|মোবাইল|ফোন|மொபைல்|கைபேசி|ජංගම|දුරකථන\p{L}*|โทรศัพท์|มือถือ|ໂທລະສັບ|ມືຖື|ဖုန်း|điện\s+thoại|thuê\s+bao|ስልክ)(?!\p{L})|(?:话费|話費|手机|手機|电话|電話|携帯|ケータイ|휴대폰|핸드폰|ទូរស័ព្ទ|เบอร์|ເບີ|ဖုန်း|မိုဘိုင်း)|(?<!\p{L})(?:მობილურ|ტელეფონ|ნომერ|հեռախոս|բջջային|(?:የ|ለ)?ስልክ|የ?አየር\s+ሰ[ዓአኣ]ት|எண்ணுக்கு)|(?<!\d)\+?\d{2,4}[\s()-]{0,2}(?:\d{2,4}[\s()-]{0,2}){0,2}[*•xX]{2,}[\s*•xX\d-]{0,10}\d{2,3}(?!\d)|\+\d{1,3}[\s-]?\d{2,3}[\s*•xX\d()-]{5,}/iu;
/** The telephone that got the talk time, by its number: "for 0300 1234567", "for Jio 98000 00000", "لرقم 01000000000", "0530 000 00 00 numaralı hatta". A day is no number. */
const LONG_NUMBER = /(?<![\p{L}\d.,*•#:\/-])(?!\d{1,2}[\s-]\d{1,2}[\s-]\d{2,4}(?:\s+\d{1,2}[:.]\d{2}|(?![\s()-]{0,2}\d))|\d{4}-\d{2}-\d{2}(?!\d))\+?\d(?:[\s()-]{0,2}\d){7,12}(?![\d*•]|[.,/:-]\d|\p{L})/gu;
const NUMBER_FOLLOWS = /(?<!\p{L})(?:for|to|on|al?|para|en|no|na|pour|au|sur|per|sul|für|auf|naar|voor|op|til|till|på|do|dla|pro|pre|za|на|для|за|pentru|pe|για|στο|στον|numeriui|numurs|numuram|numuru|numeris|numerį|numbrile|numeroon|číslo|cislo|broj|број|numberka|lambarka|taleefanka|nambari|namba|nombor|nimewo|numri|numrin|için|üçün|uchun|untuk|ke|kepada|cho|đến|kwa|kwenye|ku|sa|pou|numaralı|an['’]ny|amin['’]ny|nomor|number|numero|número|nº|numéro|номер\p{L}{0,2})\s+(?:(?!(?:ref|refer|reference|txn|trx|tid|rrn|utr|id|order|invoice|bill|meter|a\/?c|acct?|account|iban|card|kart\p{L}*|konto|cuenta|conta|compte|cont|code|c[oó]digo|pin|token)(?!\p{L}))[\p{L}\p{M}&.'’-]{1,20}\s+){0,3}[(+]?$|(?:ל(?:מספר|נייד|טלפון)|ل|إلى|الى|على|برای|به|شماره|پر|ለ|ให้|เบอร์|หมายเลข|ຫາ|ເບີ|ໃຫ້|លេខ|ទៅ|为|為|给|給|号码|號碼|手机|手機|電話番号|번호)\s?(?:(?:ال|لل)?(?:رقم|هاتف|خط|جوال|موبايل|شماره|หมายเลข|เบอร์|手机|手機|号码|號碼)\p{L}{0,2}\s*)?[(+]?$/iu;
const NUMBER_BEFORE = /^\s?(?:numaral[ıi]|nolu|raqamiga|рақамига|nömrəsinə|нөмірін|номерине|дугаарт?|numberka|namba|számra|számhoz|sz[áa]m[úu]|के\s+लिए|पर(?!\p{L})|को(?!\p{L})|नंबर|नम्बर|নম্বরে?|নাম্বারে?|எண்|க்கு|අංකයට|නම්බර්|پر(?!\p{L})|کو(?!\p{L})|کے\s+لیے|သို့|に(?!て)|へ|번|番号)/iu;
const namesALine = (text: string): boolean => [...text.matchAll(LONG_NUMBER)].some((number) => NUMBER_FOLLOWS.test(text.slice(0, number.index)) || NUMBER_BEFORE.test(text.slice(number.index + number[0].length)));
/** "Doładowanie telefonu 600 000 000 kwotą 30,00 zł": what stands behind such a word is no money. */
const EACH_TELEPHONE = new RegExp(TELEPHONE.source, 'giu');
const isTelephones = (source: string, start: number, end: number): boolean => {
  const digits = source.slice(start, end); if ((digits.match(/\p{Nd}/gu)?.length ?? 0) < 8 || /[.,]\p{Nd}{2}(?!\p{Nd})/u.test(digits)) return false;
  const from = Math.max(0, start - 32); const word = [...source.slice(from, start).matchAll(EACH_TELEPHONE)].at(-1);
  return !!word && /^[\s:：.#№+()-]{0,4}$/u.test(source.slice(from + word.index + word[0].length, start));
};
/** "Пополнение Beeline +7 705 …", "Поповнення Київстар": the operator's own name behind the word for filling. */
const OPERATOR_FILLED = /(?<!\p{L})(?:пополнени[еяю]|поповнення|папаўненне|to['’ʻ]?ldirish|тўлдириш|artım[ıi]?|толтыру|толуктоо)\s+(?:(?:счета|номера|баланса|рахунку)\s+)?["«]?(?:beeline|билайн|мтс|mts|мегафон|megafon|tele\s?2|теле\s?2|yota|йота|altel|алтел|kcell|activ|актив|[оo]!|мегаком|megacom|ucell|uzmobile|mobiuz|perfectum|humans|tcell|babilon|zet-?mobile|київстар|kyivstar|vodafone|лайфселл|lifecell|velcom|a1|а1|azercell|bakcell|naxtel|moldcell|orange)(?!\p{L})/iu;
/** Another way to say whose wallet was filled: "Top up OVO ke 081234567890". */
const NAMED_PURSE = /(?<!\p{L})(?:go-?pay|ovo|dana|linkaja|shopee\s?pay|grab\s?pay|gcash|maya|paymaya|momo|zalo\s?pay|vnpay|viettel\s?money|true\s?money|touch\s?['’]?n\s?go|tng|boost|paypal|skrill|neteller|paytm|bkash|nagad|easypaisa|jazzcash|m-?pesa)(?!\p{L})/iu;
/** The twenty digits of a prepaid electricity meter: "PLN Prabayar … Token: 4829 1301 7755 2046 8813". No telephone is filled with them. */
const POWER_TOKEN = /(?<!\p{L})tokens?(?:\s(?:no|number|code)\.?)?\s?[:#-]?\s?(?:\d[\s-]?){19}\d(?!\d)/iu;
/** Talk time, in the words right behind the sum. */
const AIRTIME_NEXT = /^\s*(?:(?:of|worth\s+of|de|d['’]|in|as|en|la|ya)\s*)?(?:air\s?time|talk\s?time|call\s+credit|phone\s+credit|mobile\s+credit|(?:prepaid\s+)?load(?!\p{L})|cr[ée]dit\s+(?:de\s+)?(?:communication|t[ée]l[ée]phon\p{L}+|d['’]appels?)|temps\s+d['’]antenne|cr[ée]dito\s+de\s+chamadas|saldo\s+de\s+(?:voz|chamadas)|muda\s+wa\s+(?:maongezi|hewani|simu)|የአየር\s+ሰዓት|رصيد\s+مكالمات)/iu;
/** "Your payment of", "ihre Zahlung über": the vocabulary files it as told, though it holds no verb. */
const OWN_NOUN = /^(?:your|ihre|deine|votre|ton|su|tu|sua|seu|tuo|suo|uw|je|jouw|din|ditt|twoja|vaše|ваш|ваша)\s+\p{L}+(?:\s(?:of|for|über|von|de|van|di|su|på|na))?$/iu;
/** "Payment", said without whose it is, in languages that put nothing in front of it. */
const PAYMENT_ALONE = /^(?:お?支払い?|পেমেন্ট)$/u;
const CARD_BILL_NEWS = (() => {
  const sum = String.raw`(?:\p{L}{1,3}\.?\s?)?\p{Sc}?\s?\p{Nd}[\p{Nd}.,]*(?:\s?\p{L}{3})?`;
  return new RegExp(String.raw`^\W*(?:credit\s+)?card\s+(?:activity|updates?|alerts?|news|notifications?)[^\p{L}\p{N}]+(?:payment(?:\s+of)?[\s:]+${sum}|${sum}\s+payment)\s*\.?\s*$`, 'iu');
})();
/** Nouns for a payment that name no side by themselves; "Lastschrift", "cargo" and "direct debit" do. */
const EITHER_WAY = /^(?:.*(?:zahlung|payment|betaling|p[łl]atno|плат[её]ж|оплат|pay-?out).*)$/iu;
/** "Deposit reversed", "입금 취소", "salary credit reversal": the money that had come in went back out. */
const TAKEN_BACK = /revers|cancel|anul|annul|estorn|extorn|storn|return|devuel|devolv|retour|취소|取消|撤|عكس|إلغاء|الغاء|iptal|отмен|скас/iu;
/** "This month", "this week", beside a word for spending: what an app says when it adds payments up. */
const THIS_PERIOD = /(?<!\p{L})(?:(?:so far )?(?:this|last) (?:week|month|year)|ce mois(?:-ci)?|cette (?:semaine|année)|(?:en lo que va de(?:l| la)? |este |esta )(?:mes|semana|año)|(?:n?este|n?esta) (?:mês|semana|ano)|(?:in )?diese[nmr]? (?:monat|woche|jahr)|quest[oa] (?:mese|settimana|anno)|deze (?:maand|week)|dit jaar|w tym (?:miesiącu|tygodniu|roku)|bu (?:ay|hafta|yıl)|(?:в этом|за этот) (?:месяце?|году?)|(?:на этой|за эту) недел[юе]|с начала месяца|(?:цього|за цей) (?:місяця|місяць|тижня|тиждень|року)|(?:و?هذا|خلال)\s+(?:الشهر|الاسبوع|الأسبوع|العام)|(?:bulan|minggu|tahun) ini|(?:tháng|tuần|năm) (?:này|nay)|den(?:ne|na| här) (?:måned|måneden|månad|månaden|uge|uken|vecka|veckan)|tässä kuussa|tällä viikolla|tento (?:měsíc|týden|mesiac|týždeň)|ebben a hónapban|ezen a héten|(?:luna|săptămâna) (?:aceasta|asta)|(?:αυτόν|τον τρέχοντα) τ?ο?ν? ?μήνα|αυτή την εβδομάδα|این (?:ماه|هفته)|اس (?:ماہ|مہینے|ہفتے)|mwezi huu|wiki hii)(?!\p{L})|(?:เดือน|สัปดาห์)นี้|本月|本周|本週|这个月|這個月|今月|今週|이번\s?(?:달|주)|इस (?:महीने|हफ्ते|माह)|এই (?:মাসে|সপ্তাহে)|(?<!\p{L})ה(?:חודש|שבוע)(?!\p{L})/iu;
/** "You made 5 UPI transactions worth Rs 2,350": several payments in one figure. "3 payments of $15" and "en 3 pagos" are one bought in parts. */
/** Interest on savings, never money back from a shop. */
const MONTHS_INTEREST = new RegExp(String.raw`(?<!\p{L})(?:interest|bunga|faedah|hibah|interes(?:es|i|a)?|zins(?:en|erträge|gutschrift)?|juros|int[ée]r[êe]ts|interessi|rendimento|rendiments|ränta|räntan|rente[rn]?|vext(?:ir|ina)|korko(?:a|ja)?|intress(?:i|id)?|palūkan(?:os|ų)|procent(?:i|us)|odsetki|úrok[yů]?|kamat(?:e|a|ot|ok)?|obresti|dobân(?:da|zi|zile|dă)|τόκ(?:οι|ους|ος)|τοκ(?:οι|ους|ος)|faiz|foiz|göterim|lãi|riba|inyungu|zana-?bola|ruwa|juru|enterè)(?!\p{L})|` +
  String.raw`процент|відсотк|лихв|камат|сыйақы|пайыз|хүү|фоиз|տոկոս|პროცენტ|სარგებ|ריבית|ربح|[أا]رباح|فائدة|فوائد|عائد|سود|منافع|ब्याज|व्याज|সুদ|মুনাফা|வட்டி|පොලිය|පොලී|వడ్డీ|ಬಡ್ಡಿ|പലിശ|વ્યાજ|ਵਿਆਜ|利息|利子|이자|ดอกเบี้ย|ດອກເບ້ຍ|ការប្រាក់|အတိုး|ወለድ`, 'iu');
const SEVERAL = new RegExp(String.raw`(?<!(?:^|[^\p{L}])(?:in|into|of|en|em|von|à|a|per|de|sur|x|z|na|w|od|za|по|на|из|в|i|till|på)\s)(?<![\p{L}\d.,:/*#-])(?:[2-9]|[1-9]\d{1,2})\s+(?:\p{L}{2,12}\s+)?(?:transactions?|purchases|payments|transaktionen|ums[äa]tze|zahlungen|k[äa]ufe|buchungen|paiements|op[ée]rations|achats|transacciones|compras|pagos|movimientos|operaciones|pagamenti|operazioni|acquisti|transazioni|transa[çc][õo]es|pagamentos|movimenta[çc][õo]es|transacties|betalingen|aankopen|transakcj[ie]|p[łl]atno[śs]ci|zakup[óo]w|транзакци[ийя]|покуп(?:ок|ки)|плат[её]ж(?:ей|а)|операци[ийя]|операці[ийя]|i[şs]lem|[öo]deme|harcama|transaksi|pembayaran|giao dịch|transaksjoner|transaktioner|k[öo]p|kj[øo]p|k[øo]b|tapahtumaa|ostosta|עסקאות|תשלומים|عمليات|معاملات|लेनदेन|লেনদেন)(?!\p{L})` +
  // "3 pagos de 20 €" is one thing paid in parts; "5 compras por 45,60 €" are five.
  String.raw`(?!(?<!(?<!\p{L})(?:purchases|k[äa]ufe|achats|compras|acquisti|aankopen|zakup[óo]w|покуп(?:ок|ки)|k[öo]p|kj[øo]p|k[øo]b|ostosta|al[ıi][şs]veri[şs]))\s+(?:of|de|von|di|à|zu|por|van|po|по|à|av|af|x)\s+[^\p{L}\n]{0,4}\d)`, 'iu');
/** "credited … for spends in September": what the month earned. */
const FOR_WHAT_WAS_SPENT = /(?<!\p{L})(?:for|on)\s(?:your\s|the\s)?(?:\p{L}+\s)?(?:spends?|spending|purchases)\s(?:in|of|during|for)(?!\p{L})/iu;
/** "up from ", "compared to ", "contre ": what stands before the sum that another month came to. */
const COMPARED_WITH = /(?<!\p{L})(?:(?:up|down)\s+from|compared\s+(?:to|with)|versus|vs\.?|against|contre|gegen[üu]ber|statt|frente\s+a|rispetto\s+a(?:i|gli|lle)?|contro|tegenover|j[äa]mf[öo]rt\s+med|sammenlignet\s+med|w\s+por[óo]wnaniu\s+(?:z|do)|مقارن[ةه]\s+(?:بـ?|مع)|مقابل)\s*$/iu;
/** "…, so far this month you earned AED 7.50", "…، ووفرت 9 ريال هذا الشهر": what a month earned, saved or has left, told behind a payment. */
const BESIDE_THE_PAYMENT = new RegExp([
  String.raw`(?<!\p{L})(?:earn(?:ed|t)?|saved?|savings|left|remain\p{L}*|cash\s?-?back|rewards?|points?|bonus\p{L}*|budget\p{L}*|gespart|erspart|gesammelt|verdient|[üu]brig|punkte|[ée]conomis\p{L}*|gagn[ée]\p{L}*|restent|reste(?!\s+[àa]\s)|ahorr(?:ad\p{L}*|aste)|gan(?:ad\p{L}*|aste|hou|hos?)|quedan?|acumul\p{L}*|puntos|presupuesto|poup(?:ad\p{L}*|ou)|economizou|restam?|pontos|or[çc]amento|guadagnat\p{L}*|risparmiat\p{L}*|ottenut\p{L}*|rimast\p{L}*|rimangono|punti)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:bespaard|gespaard|verdiend|resterend\p{L}*|punten|zaoszcz[ęe]dz\p{L}*|(?:po)?zosta[łl]\p{L}*|zyska[łl]\p{L}*|punkt[óo]w|bud[żz]e\p{L}*|spara[td]|sparet|spart|tj[äa]nat|op(?:p)?tjent|kvar|tilbage|igjen|po[äa]ng|poeng|s[äa][äa]st[iö]\p{L}*|j[äa]ljell[äa]|ansait\p{L}*|pistett[äa]|u[šs]et[řr]\p{L}*|zb[ýy]v[áa]|z[íi]ska\p{L}*|bod[ůu]|megtakar\p{L}*|maradt|gy[űu]jt\p{L}*|pontot|economisi\p{L}*|r[ăa]mas\p{L}*|c[âa][șsş]tig\p{L}*|puncte|kazand\p{L}*|kald[ıi]\p{L}*|kalan|biriktir\p{L}*|tasarruf\p{L}*|puan\p{L}*|b[üu]t[çc]e\p{L}*|hemat|jimat|sisa|baki|poin|tiết\s+kiệm|còn\s+lại|hoàn\s+tiền|điểm|umeokoa|pointi)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:с[эе]коном\p{L}*|остал\p{L}*|заработ\p{L}*|накопл\p{L}*|к[эе]шб[эе]к\p{L}*|балл\p{L}*|бонус\p{L}*|бюджет\p{L}*|заощад\p{L}*|залиш\p{L}*|зароб\p{L}*|бал(?:и|ів)|εξοικονομ\p{L}*|απομέν\p{L}*|κέρδισ\p{L}*|πόντ\p{L}*|חסכת|נותר\p{L}*|נשאר\p{L}*|צברת|נקודות|תקציב|و?كسبت|و?وف\u0651?رت|و?ربحت|و?[اأ]دخرت|(?:ال)?متبقي?|(?:ال)?باقي|(?:ال)?ميزاني\p{L}*|كاش\s?باك|نقاط|نقطة|مكاف[أآ]\p{L}*|باقی|بچت|بچائے)(?!\p{L})`,
  'ประหยัด|เหลือ|คะแนน|เงินคืน|貯ま|残り|ポイント|[还還]元|[节節]省|剩|返[现現]|[积積]分|적립|남은|남았|캐시백|포인트|बच(?:ा|त)|कैशबैक|शेष',
].join('|'), 'iu');
const SPENT = /(?<!\p{L})(?:spent|used|handl[ae]t\s+f[öo]r|đ[ãa]\s+chi|مشتريات(?:ك|كم)|verwendet|utilisée?s?|utilizad[oa]s?|usad[oa]s?|usat[oa]|utilizzat[oa]|gebruikt|użył\p{L}*|użyto|использовал\p{L}*|використал\p{L}*|استخدمت|spends|dépensé\p{L}*|gast(?:ado|aste|ou|os?|é)|ausgegeben|ausgaben|speso|spese|uitgegeven|uitgaven|wydał\p{L}*|wydano|wydatki|harcad\p{L}+|harcama\p{L}*|потра(?:тили|чено|тил[аи]?)|расход\p{L}*|витра(?:тили|чено|ти)|[اأ]نفقت|صرفت|مصروفات\p{L}*|(?:di)?belanja\p{L}*|menghabiskan|pengeluaran|chi tiêu|đã tiêu|brukt|spenderat|brugt|käytit|käyttänyt|utra(?:til[ia]?|cen[éoý])|minuli|elköltött\p{L}*|költött\p{L}*|cheltui\p{L}*|potroši\p{L}*|potrosi\p{L}*|потроши\p{L}*|похарчи\p{L}*|изхарчи\p{L}*|xərclə\p{L}*|жұмса\p{L}*|sarfla\p{L}*|ξόδεψ\p{L}*|ξοδέψατε|έξοδα|הוצאת|הוצאות|خرج|خرچ|(?:u|ni|li)?(?:me|li)?tumia|matumizi|spend(?:ing)?|spenderad\p{L}*|brukte|brugte|eyddir|eytt|kulutasi\p{L}*|kulutanud|iztērēj\p{L}*|išleido\p{L}*|išleista|shpenzuar|shpenzove|depanse|bestee|(?:mem|ber)belanja\p{L}*|g[iu]n?ast(?:os|os\s+ka|a)|gumastos|nagastos|porabi\p{L}*|zapravi\p{L}*|ծախսել|ծախսեցիք|დახარჯ\p{L}*|зарцуул\p{L}*|харж\p{L}*|жумша\p{L}*|harçla\p{L}*|nandany|fandaniana|wakoresheje|isticmaashay|ծախս\p{L}*)(?!\p{L})|썼|쓰셨|ใช้จ่าย|ໃຊ້ຈ່າຍ|ចំណាយ|သုံးစွဲ|වියදම්|செலவ|ወጪ|消费|消費|花费|花費|支出|利用|사용|지출|खर्च|খরচ/iu;
/** Words by which a purchase was let through: "aprovada", "approved", "승인". */
const LET_THROUGH = /aprov|aprob|approv|autori[sz]|authori[sz]|genehm|goedgek|godk|одобр|авториз|схвал|승인|承認|批准|موافق|onay/iu;
/** "Nagy Anna részére", "山田太郎様宛", "김철수님에게", "Ayşe Yılmaz hesabına": here the word for "to" stands behind the name. */
const BEHIND_NAME = /(?:\p{Lu}[\p{L}.'’-]+\s+(?:r[ée]sz[ée]re|sz[áa]m[áa]ra|jav[áa]ra|hesab[ıi]na)|\p{Lo}{2,}\s?(?:様|さん|님|씨)?\s?(?:宛て?|へ|에게|께))$/iu;
/** What a payment may not have cost: "no fee", "sans frais". */
const WITHOUT = /(?<!\p{L})(?:no|zero|free|without|sin|sans|ohne|keine?|senza|sem|nessun\p{L}*|zonder|geen|uden|ingen|uten|utan|ilman|bez|без|f[ăa]r[ăa]|χωρίς|tanpa|không|ไม่มี|無料|免|무료|بدون|بلا|ללא)(?:\s|$)/iu;
const LINK_ENDS = /(?:https?:\/\/|www\.)\S*$/iu;
/** "ti ha rimborsato", "erstattet dir", "a devolve", "أعاد": the word that says who gave it back, in every language. */
const GIVEN_BACK = /rimbors|erstatt|rembours|reembols|refund|returned|devol[vu]|devuel|reintegr|terugb|teruggest|tilbakeb|tilbagebet|[åa]terbet|palaut|hyvit|zwr[oó]c|vr[aá]til|vrać|vrat|vrnil|visszat|visszaut|returnat|rambours|restitu|kthye|επιστρ|възстанов|върн|повер[нт]|верну|возвра[щт]|iade|qaytar|қайтар|кайтар|ga[ýy]tar|баргард|буцаа|վերադ|დაბრუნ|[أا]\u064f?عاد|[أا]\u064f?عيد|عكس|ع\u064fكس|[أا]رجع|استرجع|استرد|החזיר|הוחזר|זיכ|برگشت|عودت|مسترد|واپس|लौटा|वापस|परत|फर्का|ফেরত|திருப்|ආපසු|退|返|환불|돌려|คืน|ຄືນ|សង|ပြန်|ho[àa]n|tr[ảa] l[ạa]i|kembali|binalik|rejesh|rudish|celi|garuts|subiz|averin|naverina|መልሷል|ተመልሷል|rem[èe]t/iu;
/** "(retour de marchandise)", "pou machandiz ou te tounen an": goods that went back to the shop. */
const SELLER = /(?<!\p{L})(?:satyjy\p{L}*|сатушы\p{L}*|сатуучу\p{L}*|sotuvchi\p{L}*|сотувчи\p{L}*|sat[ıi]c[ıi]\p{L}*|merchants?|sellers?|продавц\p{L}*|торговц\p{L}*|торговой\sточк\p{L}*)(?!\p{L})/iu;
/** "أعاد متجر MISWAG مبلغ …": the one who gave it back is called a shop. */
const A_SHOP = /(?<!\p{L})(?:ال)?متجر|(?<!\p{L})(?:store|shop|merchant|tienda|comercio|loja|lojista|boutique|marchand|commer[çc]ant|negozio|esercente|h[äa]ndler|winkel|butik\p{L}*|sklep\p{L}*|магазин\p{L}*|продав[ец]\p{L}*|ma[ğg]aza\p{L}*|do['’‘ʻ]kon\p{L}*|дүкен\p{L}*|дэлгүүр\p{L}*|فروشگاه|دکان\p{L}*)(?!\p{L})|[商店]店|商[户戶家]|판매자|ร้านค้า/iu;
const GOODS_BACK = /retours?\s(?:de\s)?(?:marchandises?|produits?|articles?)|(?:merchandise|goods|item)s?\s(?:return|you\sreturned)|for\sa\sreturn(?!\p{L})|warenr[üu]ck|retourenummer|reso\s(?:merce|articol)|devoluci[óo]n\sde\s(?:mercanc|producto|compra)|devolu[çc][ãa]o\sde\s(?:mercador|produto|compra)|machandiz\sou\ste\stounen|zwrot\stowaru|vr[áa]cen[íi]\szbo[žz]|возврат\sтовара|повернення\sтовару|إرجاع\s(?:البضاعة|المنتج|السلعة)|退货|退貨|반품|返品/iu;
/** A subscription told as renewed. */
const RENEWED = /(?<!\p{L})hernu(?!\p{L})|mehuishwa|mefanywa\s?upya|cusboon|renew|renov|verl[äa]nger|verleng|fornyet|f[öo]rny|rinnov|odnow|obnov|продл|продовж|yenilen|تجديد|جدد|续|續|更新|갱신|gia h[ạa]n|perpanjang|узарт|ұзарт|uzald|uza[ýy]|uzat[ıi]l|сунга|podalj|produ[lž]|продуж|предълж|подновен|pikend|pagarin|prat[ęe]s|meghosszabb|megúj|ανανε|παρατ[άα]|შეხსენ|განახლ|երկարաձգ|նորոգ|नवीनीक|नूतनीक|नवीकर|নবায়ন|புதுப்பி|අලුත්|تمديد|تمدید|تجدید|ต่ออายุ|ຕໍ່ອາຍຸ|သက်တမ်းတိုး|חוד[שׁ]/iu;
/** "Tom Baker", "NORTHSHOP UK LIMITED", "Juan de la Cruz 🍕": a name and nothing behind it. Where letters have no capitals, four words at most. */
const NAME_ALONE = /^\p{Lu}[\p{L}\p{M}'’&-]*(?:\s+(?:(?:de|del|della|di|da|dos|das|do|du|van|von|zu|der|den|ter|ten|bin|bint|ibn|al|el|la|le|y|e|and|und|et|of|the|&)\s+){0,2}\p{Lu}[\p{L}\p{M}'’&-]*){0,5}$/u;
const OWN_POCKET = /(?<!\p{L})(?:savings?|everyday|current|checking|main|joint|spending|pots?|vaults?|pockets?|spaces?|jars?)(?!\p{L})/iu;
const isBareGiver = (words: string): boolean => {
  const name = words.replace(/[\s\p{Extended_Pictographic}\u{fe0f}\u{200d}]+$/u, '').trim();
  return !OWN_POCKET.test(name) && (/^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}]/u.test(name) ? NAME_ALONE.test(name) : name.split(/\s+/).length <= 4);
};
const FAMILIES: readonly [Meaning, WorldFamily][] = [[CARD_PAYMENT, 'card-payment'], [REFUND, 'refund'], [CASHBACK, 'cashback'], [SALARY, 'salary'], [CASH, 'cash-withdrawal'], [LOAN, 'loan'],
  [TOPUP, 'topup'], [BILL, 'utility'], [SUBSCRIPTION, 'recurring-payment'], [PURCHASE, 'purchase'], [DEPOSIT, 'transfer'], [TRANSFER, 'transfer'], [SENDING, 'transfer'], [FEE, 'fee']];

/** Which side the sentence with the sum tells: `alone` asks it without the sentences behind it, of at least so many words. */
interface OwnSide { side: 'debit' | 'credit' | 'alone'; least: number }
const wordsOf = (text: string): number => text.match(/[\p{L}\p{M}'’]+/gu)?.length ?? 0;
/**
 * Whether a word stands in a later sentence: "… at BLUE HARBOR. Your salary is on its way." A line of a record is no sentence of its own
 * ("Amount: 50 SAR / At: NOON / Type: Refund").
 */
const inLaterSentence = (source: string, clauses: { start: number; end: number }[], at: number, amountEnd: number, least: number): ((mark: WorldMark, clause: number) => boolean) => {
  const behind = new Set<number>(); let told = false;
  for (let i = at + 1; i < clauses.length; i += 1) {
    const before = source.slice(clauses[i - 1].start, clauses[i].start); const own = source.slice(clauses[i].start, clauses[i].end);
    told = /\n\s*$/.test(before) ? (wordsOf(own) >= 4 && !/^[^\n:：]{1,32}[:：]/.test(own)) || /[\p{L}\p{M}][.!?…。]\s*$/u.test(own) : /[.!?؟。।۔။።！？]\s*$/u.test(before);
    if (told && wordsOf(own) >= least) behind.add(i);
  }
  // "… at NOON.COM. Your salary …": the full stop behind an address ends no clause.
  return (mark, clause) => behind.has(clause) || (clause === at && mark.start > amountEnd && least < 2 && /\.\p{L}{2,3}\.\s/u.test(source.slice(amountEnd, mark.start)));
};

const decide = (source: string, context: WorldReadContext, marks: WorldMark[], shopNames: { start: number; end: number }[], clauses: { start: number; end: number }[], placed: Placed[], small: SaysNothing, own: OwnSide | null = null): WorldReading => {
  const why: string[] = [];
  const lead = context.lead ?? 0;
  const clauseOf = (mark: WorldMark): number => { const found = clauses.findIndex((clause) => mark.start < clause.end); return found < 0 ? clauses.length - 1 : found; };
  // "$5.00" and "£12.34" are no time of day.
  const wordsOnly = placed.reduce((text, { figure }) => (figure.unit === null ? text : text.slice(0, figure.from) + ' '.repeat(figure.to - figure.from) + text.slice(figure.to)), source);
  const clock = CLOCK.test(wordsOnly); const day = DAY.test(wordsOnly);
  const reading: WorldReading = { status: 'unknown', direction: 'unknown', family: 'unknown', principal: null, candidates: [], foreign: null, balance: null,
    figures: placed.map(({ figure, role }) => ({ figure, role })), clause: null, tail: readTail(source, marks), marks, shops: shopNames, ownEnd: 0, receipt: false, unread: false, dated: clock || day, why };
  reading.balance = placed.find(({ role, figure }) => (role === BALANCE || role === AVAILABLE) && figure.readings.length > 0)?.figure ?? null;
  const ifs = marks.filter((mark) => mark.meaning === CONDITIONAL);
  const conditional = new Set(ifs.map(clauseOf));
  // "Havale gönderilmiştir", "payment made": every word of it is neutral, so it does not say which way.
  const neutral = marks.filter((mark) => mark.meaning === NEUTRAL || mark.meaning === NEUTRAL_DONE);
  const soft = (mark: WorldMark): boolean => {
    let rest = '';
    for (let i = mark.start; i < mark.end; i += 1) rest += neutral.some((other) => other.start <= i && other.end > i) ? ' ' : source[i];
    return /^(?:\s|\b(?:\p{L}{1,2}|for|del|von|van|por|per|para|sur|with|für)\b)*$/iu.test(rest) && rest.trim().length < mark.end - mark.start;
  };

  /* which figure moved */
  const home = context.ledgerCurrency;
  const currencyOf = (item: Placed): string => item.figure.readings[0].currency;
  const minor = (item: Placed): number => Number(item.figure.readings[0].minorUnits);
  const movement = (item: Placed): boolean => item.role === 'm' || item.role === '';
  const hasNamedMovement = placed.some((item) => item.figure.unit !== null && movement(item));
  // "TK 8842137(VND) - 11,000": an account's number beside its currency is not money.
  const numbersAccount = (figure: WorldFigure): boolean => /^\D*\d{6,}\D*$/.test(source.slice(figure.start, figure.end)) &&
    marks.some((mark) => mark.meaning === ACCOUNT && mark.end <= figure.from && figure.from - mark.end <= 3);
  const usable = placed.filter(({ figure }) => figure.readings.length > 0 && !numbersAccount(figure) && !(figure.unit === null && isTelephones(source, figure.start, figure.end)) && figure.readings[0].minorUnits !== '0' && (figure.unit !== null || !hasNamedMovement || figure.sign !== 0));
  const pick = (test: (item: Placed) => boolean, from: Placed[]): Placed[] => { const kept = from.filter(test); return kept.length ? kept : from; };
  let moved = usable.filter(movement);
  // "You've spent £12.30 today", "you can deposit another £601" and a figure that repeats the balance or the fee are not this payment.
  const sums = new Set(marks.filter((mark) => mark.meaning === SUMMARY || mark.meaning === TODAY).map(clauseOf));
  moved = pick((item) => !sums.has(item.clause) && !ifs.some((word) => clauseOf(word) === item.clause && word.end <= item.figure.start), moved);
  if (reading.balance) moved = pick((item) => !same(item.figure.readings[0], reading.balance!.readings[0]), moved);
  moved = pick((item) => !usable.some((other) => other.role === FEE && same(other.figure.readings[0], item.figure.readings[0])), moved);
  // "Avail Bal 8,932.45 / Total 8,932.45": what follows the balance belongs to it.
  if (reading.balance) moved = pick((item) => item.role !== '' || item.figure.start < reading.balance!.start, moved);
  // "Foreign transaction fee USD 1.50 charged for your purchase of USD 20.00", "Fee: 1.50 / Transaction: USD 20.00": the message opens with
  // its fee and names what it was charged on. A payment that is told as done keeps its own sum.
  const fee = usable[0]?.role === FEE && usable[0].by ? usable[0] : null;
  // …"International transaction fee / Fee: £1.50 / Transaction: USD 20.00", too: the words above it lead to the fee.
  const heads = (mark: WorldMark): boolean => marks.some((other) => other.meaning === FEE && other.end > mark.start && other.start - mark.end <= 1);
  // "Fee JD 1.000; Your card … was charged JD 12.345 at TESCO": a verb of its own.
  const toldAsDone = ({ verb }: Placed): boolean => !!verb && marks.some((mark) => (mark.meaning === DEBIT_DONE || mark.meaning === CREDIT_DONE) && mark.start < verb.end && mark.end > verb.start);
  if (fee && fee.by!.start - lead <= 48 && !marks.some((mark) => 'dcnhpatrsbvkuyqlij'.includes(mark.meaning) && mark.end <= fee.by!.start && !heads(mark)) && usable.some((item) => item.role === 'm') &&
    // "Fee USD 15.00. From HSBC: 05OCT26 TT Payment to 012-345 USD 200.00+": a printed sign says which of them moved.
    usable.slice(1).every((item) => 'BA'.includes(item.role || '-') || (item.role === 'm' && !item.figure.sign && 'ptaznb'.includes(item.owner) && !toldAsDone(item)))) moved = [fee];
  const labelled = moved.filter(({ role }) => role === 'm');
  // "Purchase 812.40 JPY … 2": when the figure the words own cannot be read, no other may stand in for it.
  if (!labelled.length && placed.some(({ figure, role }) => figure.garbled && role === 'm')) moved = [];
  else if (labelled.length) {
    // "USD 29.99 (THB 987.42)": one movement printed twice; the account moved by the ledger's own currency.
    const twin = labelled.some((item) => currencyOf(item) === home) ? undefined
      : moved.find((item) => item.role === '' && currencyOf(item) === home && labelled.some((other) => other.clause === item.clause || Math.abs(other.figure.end - item.figure.start) < 60));
    moved = twin ? [...labelled, twin] : labelled;
  }
  // "Your bill of 64.20 was paid", "a monthly fee of 5.00 has been taken", "cashback of 12 credited".
  // "Confirmed. Your balance was 2,992.98 … Transaction cost, 0.89" confirms the request, not the cost.
  const finished = new Set(marks.filter((mark) => 'dcZY'.includes(mark.meaning) && !marks.some((other) => other.meaning === APPROVED && other.start < mark.end && other.end > mark.start)).map(clauseOf));
  // "A $65.00 debit was returned unpaid. An NSF fee of $10.00 has been charged": the first never left, the fee did.
  const undoneIn = new Set(marks.filter((mark) => mark.meaning === FAILED).map(clauseOf));
  const penalty = moved.length && moved.every(({ clause }) => undoneIn.has(clause)) && usable.find(({ role, clause }) => role === FEE && !undoneIn.has(clause) && finished.has(clause));
  if (penalty) moved = [penalty];
  // …but "you received a bill of 49.99" is one still to pay.
  const paid = new Set(marks.filter((mark) => 'dZY'.includes(mark.meaning)).map(clauseOf));
  if (!moved.length) moved = usable.filter(({ role, clause }) => role === DUE && paid.has(clause));
  // "Your balance was 2,992.98. Transaction cost, 0.89" is a balance check, "Fee 50. Bal 1,000" a charge.
  // …and "Min due 462.48. Late fee of 750 applies if unpaid" a statement.
  const owing = placed.some(({ role, figure }) => role === DUE && figure.readings.length > 0);
  if (!moved.length) moved = pick(({ clause }) => !undoneIn.has(clause), usable.filter(({ role, clause, figure }) => (role === FEE && (finished.has(clause) || (!owing && (!reading.balance || figure.start < reading.balance.start)))) || role === CASHBACK)).slice(0, 1);
  const signed = moved.filter(({ figure }) => figure.sign !== 0);
  if (signed.length && signed.length < moved.length && new Set(moved.map(currencyOf)).size === 1) moved = signed;
  const distinct = moved.filter((item, i) => moved.findIndex((other) => same(other.figure.readings[0], item.figure.readings[0])) === i);
  const native = distinct.filter((item) => currencyOf(item) === home);
  const pool = native.length ? native : distinct.filter((item) => currencyOf(item) === currencyOf(distinct[0]));
  // "Transferred 20,000.00 … debited 20,300.00": the plain verb names what left the account.
  const rank = (item: Placed): number => (item.owner === '' ? 1 : 'dc'.includes(item.owner) && item.verb && soft(item.verb) ? 3.5 : 'dcYij'.includes(item.owner) ? 4 : 'nhpaZ'.includes(item.owner) ? 3 : item.owner === CASHBACK ? 1 : 2);
  const best = Math.max(...pool.map(rank));
  const leaders = pool.filter((item) => rank(item) === best);
  const chosen = leaders[0];
  reading.candidates = distinct.map(({ figure }) => figure);
  if (!chosen) {
    const role = placed.find((item) => item.role)?.role ?? '';
    reading.status = role === DUE ? 'due' : 'informational';
    why.push(`only:${role || 'none'}`);
    if (role === SUMMARY && THIS_PERIOD.test(source) && SPENT.test(source)) why.push('tally');
    // "Your overdraft limit is now £500.00", "Netflix went up to £12.99", "Twoje zamówienie na 45,00 PLN zostało wysłane".
    // "The balance on your a/c ~4415 at close of business was EUR 214.66CR", "das Tageslimit … von EUR 1.200,00 auf EUR 2.000,00": nothing moved.
    const held = placed.filter((item) => item.role !== '');
    const still = (((role === BALANCE || role === AVAILABLE) && held.every((item) => !!item.by && item.by.end <= item.figure.start)) || (role === LIMIT && held.some((item, i) => i > 0 && CHANGED_TO.test(source.slice(held[i - 1].figure.end, item.figure.start))))) &&
      held.every((item) => item.role === role) && placed.every((item) => item.role !== '' || item.figure.unit === null) && !marks.some((mark) => ('dcnhaijqkrsbfvuMxX'.includes(mark.meaning) && !/^(?:cr|dr)$/i.test(source.slice(mark.start, mark.end))) || ('pt'.includes(mark.meaning) && clauseOf(mark) === held[0].clause && role !== LIMIT));
    if (still) why.push('still'); else if (ORDER_SENT.test(source) || ((role === LIMIT || role === THRESHOLD) && !reading.tail && !reading.dated && !reading.balance)) why.push('aside');
    return reading;
  }
  // "Confirmed. Transaction cost, Ksh23.00. New balance is …": the cost field of a movement that is not told.
  if (chosen.role === FEE && !finished.has(chosen.clause) && chosen.by && !(context.app && OWN_COST.test(source)) && marks.some((mark) => 'pzt'.includes(mark.meaning) && mark.start >= chosen.by!.start && mark.end <= chosen.by!.end)) {
    reading.status = 'informational'; why.push('cost-only');
    return reading;
  }
  // "Perevedeno 6400.00 RUR … Spisano 6440.00 RUR", "Transferred 6,400.00 … debited 6,440.00": what was sent, and what left the account with its fee.
  const sent = distinct.length === 2 && !!chosen.verb && !soft(chosen.verb) && chosen.owner === DEBIT_DONE &&
    distinct.find((item) => item !== chosen && currencyOf(item) === currencyOf(chosen) && item.owner === DEBIT_DONE && !!item.verb && soft(item.verb) && minor(item) < minor(chosen) && minor(item) * 1.1 >= minor(chosen));
  if (sent) { for (const item of reading.figures) if (item.figure === sent.figure) item.role = SUMMARY; reading.candidates = [chosen.figure]; }
  // "Foreign amount AED 50.00", "المبلغ بالعملة الأجنبية: 50 USD": the same payment in the shop's money, so the day's rate has to fit.
  reading.foreign = (distinct.find((item) => currencyOf(item) !== currencyOf(chosen)) ??
    placed.find((item) => item.role === '' && item.figure.readings.length > 0 && currencyOf(item) !== currencyOf(chosen) && IN_SHOPS_MONEY.test(source.slice(Math.max(0, item.figure.start - 48), item.figure.start))))?.figure ?? null;
  reading.principal = leaders.length > 1 ? null : chosen.figure;
  if (leaders.length > 1) why.push('two-figures');
  // "Amount 60.96, fee 1.40, total due 62.36", "23 USD … total due 88.10 SAR": the total is what left the account.
  const charges = usable.filter((item) => item.role === FEE && currencyOf(item) === home).slice(0, 5).map(minor);
  const addsUp = (target: number): boolean => { for (let set = 1; set < 1 << charges.length; set += 1) { if (charges.reduce((sum, value, i) => sum + (set & (1 << i) ? value : 0), 0) === target) return true; } return false; };
  const total = reading.principal && usable.find((item) => item.role === DUE && currencyOf(item) === home &&
    (currencyOf(chosen) === home ? addsUp(minor(item) - minor(chosen)) : marks.some((mark) => 'np'.includes(mark.meaning))));
  if (total) { if (currencyOf(chosen) !== home) reading.foreign = chosen.figure; reading.principal = total.figure; why.push('total'); }
  const amount = chosen.figure;
  const at = chosen.clause;
  reading.clause = clauses[at];
  if (!undoneIn.has(at)) reading.figures.forEach((item, i) => { if (undoneIn.has(placed[i].clause) && item.role !== BALANCE && item.role !== AVAILABLE) item.role = FAILED; });

  /* what may be believed: the amount's own clause, and clauses that hold no other figure and no "if" */
  const holdsFigure = (clause: number): boolean => placed.some((item) => item.clause === clause && (item.role !== '' || item.figure.unit !== null));
  const owned = new Set(placed.filter((item) => item !== chosen && item.by).map((item) => item.by));
  // "… dont 1,20 € de frais": the fee is a part of the payment, and the payment is no fee.
  for (const item of placed) if (item.role === FEE && !item.by) for (const mark of marks) if (mark.meaning === FEE && mark.start >= item.figure.end && mark.start <= item.figure.end + 24) owned.add(mark);
  // "Hai pagato 4,50 € e ricevuto 0,45 € di Cashback": the word that brings a reward says nothing of the payment beside it.
  for (const item of placed) {
    if (item === chosen || item.role !== CASHBACK) continue;
    const from = Math.max(0, ...placed.filter(({ figure }) => figure.end <= item.figure.start).map(({ figure }) => figure.end));
    for (const mark of marks) if (mark.meaning === CREDIT_DONE && clauseOf(mark) === item.clause && mark.start >= from && mark.start <= item.figure.end + 24) owned.add(mark);
  }
  const over = (mark: WorldMark, meanings: string): boolean => marks.some((other) => meanings.includes(other.meaning) && other.start < mark.end && other.end > mark.start);
  // "You paid £50.00 at BLUE HARBOR. Chargeback raised.", "… Refund to be issued.": money given back that a later sentence only names. The payment
  // stays what it was told to be, and what became of it is asked. "It was refunded" says that it is back.
  const tellsSpending = own?.side === 'debit' || marks.some((mark) => 'dnpa'.includes(mark.meaning) && clauseOf(mark) === at && !over(mark, REFUND));
  // "… at BLUEHARBOR.COM. Refund raised.": the full stop behind an address ends the sentence too.
  const nextSentence = (mark: WorldMark): boolean => clauseOf(mark) > at || (clauseOf(mark) === at && mark.start > amount.end && /[.!?؟。]\s/u.test(source.slice(amount.end, mark.start)));
  const justNamed = new Set(tellsSpending ? marks.filter((mark) => mark.meaning === REFUND && nextSentence(mark) && !over(mark, CREDIT_DONE)) : []);
  // The sentence with the sum has told its side: what a later one says of the other side is of other money. A refund is asked about.
  const isLater = inLaterSentence(source, clauses, at, amount.end, own?.least ?? 1);
  const aside = new Set(own ? marks.filter((mark) => SIDE[mark.meaning] && isLater(mark, clauseOf(mark)) &&
    (own.side === 'alone' || (SIDE[mark.meaning] !== own.side && mark.meaning !== REFUND && !over(mark, REFUND)))) : []);
  // "Your salary is on its way": what is on its way is not the payment.
  const elsewhereTold = new Set([...aside].map(clauseOf).filter((clause) => clause !== at && marks.every((mark) => clauseOf(mark) !== clause || !SIDE[mark.meaning] || aside.has(mark))));
  const heard = (mark: WorldMark): boolean => {
    if (owned.has(mark) || justNamed.has(mark) || aside.has(mark) || elsewhereTold.has(clauseOf(mark))) return false;
    const clause = clauseOf(mark);
    if (clause === at) return !ifs.some((word) => clauseOf(word) === at && word.start >= amount.end && word.start <= mark.start);
    return !conditional.has(clause) && !holdsFigure(clause);
  };
  const said = (meaning: Meaning): WorldMark | null => marks.find((mark) => mark.meaning === meaning && heard(mark)) ?? null;
  const here = (meaning: Meaning): boolean => marks.some((mark) => mark.meaning === meaning && clauseOf(mark) === at && heard(mark));
  const several = (meaning: Meaning): boolean => { const found = marks.filter((mark) => mark.meaning === meaning && !conditional.has(clauseOf(mark))); return found.some((mark) => mark.start >= found[0].end); };

  /* which way */
  const sentence = source.slice(clauses[at].start, clauses[at].end);
  const rest = (mark: WorldMark): string => source.slice(mark.end, mark.end + 16);
  const beside = (mark: WorldMark): WorldMark | undefined => marks.find((other) => (other.meaning === CARD || other.meaning === ACCOUNT) && other.start >= mark.end - 1 && other.start <= mark.end + 28 &&
    /^[\s:]*(?:(?:your|my|the|current|savings?|chequing|checking|salary|bank|main|primary|debit|credit|visa|mastercard|mi|tu|su|mon|votre|sua|seu|ihrem|ihrer|meinem|meiner)\s+){0,3}$/i.test(source.slice(mark.end, other.start)));
  const DIGITS = /^[\s:.-]*(?:[*•●·∗xX#.]+\s?\d{2,}|\d{3,6}(?![\d.,/:-]))/;
  const named = (mark: WorldMark): boolean => !beside(mark) && !DIGITS.test(rest(mark)) && !(mark.end <= amount.start && /^\s*$/.test(source.slice(mark.end, amount.start))) && /^[\s:："'’«“(（「『【]*(?:[ldsLD]['’])?(?:\p{Lu}|\p{Lo}|\p{Script=Georgian})/u.test(rest(mark));
  const whoseName = (mark: WorldMark): string => /^[\s:："'’«“(]*(\p{L}[\p{L}\p{M}.'’-]*(?:\s+\p{Lu}[\p{L}\p{M}.'’-]*){0,2}(?:\s+[\p{Lo}\p{M}]+)?)/u.exec(source.slice(mark.end, mark.end + 60))?.[1] ?? '';
  let debit = 0; let credit = 0; let noted = false;
  const verbs = marks.filter((mark) => (mark.meaning === DEBIT_DONE || mark.meaning === CREDIT_DONE) && clauseOf(mark) === at && heard(mark) && !soft(mark));
  const gap = (mark: WorldMark): number => (mark.end <= amount.start ? amount.start - mark.end : mark.start - amount.end + 4);
  const closest = verbs.length ? verbs.reduce((a, b) => (gap(b) < gap(a) ? b : a)) : null;
  // "Reversed", "refunded": the last word on a payment that is named before it. "Purchase Refund" is a refund.
  const moves1 = marks.filter((mark) => clauseOf(mark) === at && heard(mark) && 'dcnhpatrbsvkuyqlijfX'.includes(mark.meaning));
  // "REVERSAL of R64.00 for a purchase at …", "Devolución hecha … de tu compra en …", "отмена списания 640р": the
  // message opens with the word that gives the money back, and the only thing done was the purchase it names behind it.
  // "CANCELADA compra de $ 124.00 con la tarjeta …": no other word at all, and what was called off is the purchase.
  // "Refund of ¤ for txn debited from A/c …", "Devolución de ¤ de la compra cargada el …": the verb is that of the first payment.
  const firstPaid = (mark: WorldMark): boolean => mark.start >= amount.end && (THE_SUM_THAT.test(source.slice(amount.end, mark.start)) ||
    marks.some((other) => 'pzntb'.includes(other.meaning) && ((other.start >= amount.end && other.end <= mark.start && THAT_WAS.test(source.slice(other.end, mark.start))) ||
      (mark.start > amount.end + 1 && other.start === mark.end + 1 && /^\p{L}+$/u.test(source.slice(mark.start, mark.end))))) ||
    // "Reversal of ¤ debited from your account … has been completed": what is done follows.
    (/^\s$/.test(source.slice(amount.end, mark.start)) && marks.some((other) => (other.meaning === FINISHED || other.meaning === CREDIT_DONE) && clauseOf(other) === at && other.start >= mark.end)));
  const forPurchase = !!moves1.length && (moves1[0].meaning === REFUND || over(moves1[0], REFUND)) && !moves1.some((mark) => mark.start > moves1[0].start && 'fiX'.includes(mark.meaning) && !over(mark, REFUND)) &&
    ((verbs.every((mark) => mark.meaning === CREDIT_DONE || (mark.start >= moves1[0].end && (OF_A_PURCHASE.test(source.slice(mark.start, mark.end)) || (moves1[0].end <= amount.start && firstPaid(mark))))) && verbs.some((mark) => mark.meaning === DEBIT_DONE)) ||
      (!verbs.length && CALLED_OFF.test(source.slice(moves1[0].start, moves1[0].end)) && moves1.some((mark) => 'np'.includes(mark.meaning) && mark.start > moves1[0].start && mark.start <= moves1[0].end + 1)));
  // One side only was reported beside the amount: nouns and other sentences on the other side weigh less ("debited …; NAME credited").
  const plain = closest && !forPurchase && verbs.every((mark) => mark.meaning === closest.meaning) ? SIDE[closest.meaning] : null;
  const undone = forPurchase || marks.some((mark) => mark.meaning === REFUND && heard(mark) && over(mark, CREDIT_DONE));
  const refund = undone || (!!said(REFUND) && plain !== 'debit');
  const paidIn = plain === 'credit' || !!said(CREDIT_NOUN) || !!said(DEPOSIT);
  const counted = new Map<string, number>();
  let plainDebit = false;
  for (const mark of marks) {
    const side = SIDE[mark.meaning];
    if (!side || !heard(mark) || (mark.meaning === CASHBACK && /%\s?$/.test(source.slice(Math.max(0, mark.start - 2), mark.start)))) continue;
    const clause = clauseOf(mark);
    const done = mark.meaning === DEBIT_DONE || mark.meaning === CREDIT_DONE;
    // Cash that was paid in at a machine or an agent is not cash taken out.
    if (mark.meaning === CASH && paidIn && !over(mark, DEBIT_NOUN + DEBIT_DONE)) continue;
    let weight = WEIGHT[mark.meaning] * (clause === at ? 1 : clause < at ? 0.75 : 0.5);
    if (soft(mark)) weight = Math.min(weight, 0.8);
    else if (closest && clause === at && done) weight *= mark.meaning === closest.meaning ? 1.4 : 0.45;
    if (plain && side !== plain && !(done && clause === at)) weight *= 0.4;
    if (refund && side === 'debit' && (undone || !done)) weight *= forPurchase ? 0.05 : 0.2;
    // "*9876 hesabından *1234 hesabınıza 500,00 TL geldi": out of an account, and into the reader's.
    if (side === 'debit' && weight >= 1.5 && !(mark.meaning === OUTGOING && here(INTO_YOURS) && here(ARRIVED))) plainDebit = true;
    const key = `${mark.meaning}:${clause === at}`;
    counted.set(key, Math.max(counted.get(key) ?? 0, weight));
  }
  // Cashback and rewards ride along with a purchase; alone they are money in.
  const rewards = [...counted].filter(([key]) => key[0] === CASHBACK);
  for (const [key, weight] of counted) { if (key[0] === CASHBACK) continue; if (SIDE[key[0]] === 'debit') debit += weight; else credit += weight; }
  if (!debit || (chosen.owner === CASHBACK && debit < 1.5)) for (const [, weight] of rewards) credit += weight;
  // "Incoming transaction": the bare word "transaction" yields to anything that names a side.
  if (credit && debit <= 0.8) debit *= 0.3;
  // "Du hast 50,00 € von Anna Schmidt geschickt bekommen": the reader was sent it.
  const gotSent = GOT_SENT.test(source.slice(clauses[at].start, clauses[at].end));
  const marked = `${source.slice(clauses[at].start, amount.start)}¤${source.slice(amount.end, clauses[at].end)}`;
  const above = context.titleEnd && context.titleEnd <= clauses[at].start ? source.slice(context.ownEnd ?? 0, context.titleEnd) : '';
  // "You refunded £35.00 to Mia Brook", "Je hebt Daan terugbetaald" over the sum: the word for a refund, and the reader is who gave it.
  const handedOver = !gotSent && youGaveBack(`${above.trim()} ${marked}`);
  const youSent = !gotSent && (handedOver || YOU_SENT.test(source.slice(clauses[at].start, clauses[at].end)) || CHEQUE_PAID.test(source.slice(clauses[at].start, clauses[at].end)) || TOOK.test(source.slice(clauses[at].start, clauses[at].end)));
  if (handedOver) { debit = debit + credit + 3; credit = 0; plainDebit = true; why.push('gave-back'); }
  else if (youSent && !plainDebit) { debit += 3; plainDebit = true; why.push('you-sent'); }
  const sentToReader = gotSent || (!youSent && SENT_TO_READER.test(marked));
  if (sentToReader) { debit = 0; credit += 3; plainDebit = false; why.push('to-you'); }
  // "Kahve Dünyası harcamandan 12,40 TL cashback hesabına yattı", "Você ganhou R$ 4,12 de volta na compra em Petz": what a purchase brought back.
  if (here(CASHBACK) && here(INTO_YOURS) && (here(ARRIVED) || here(CREDIT_DONE)) && !verbs.some((mark) => mark.meaning === DEBIT_DONE)) { debit = 0; plainDebit = false; }
  // "Sent to your account" is money in; "debited to your account" is not.
  if (here(INTO_YOURS) && !plainDebit) credit += 3;
  // "Debit: NGN 32,060.08 for …", "Amt: 3,100.00 DR": the ledger's own column.
  // "Saldo restante: CR 6120.35" is the balance's own column.
  const head = SIDE_HEADING.exec(source); const headEnd = head ? head.index + head[0].length : 0;
  // "You paid … with card *1234. Refund.": a word on its own behind the sentence with the sum, as the other words there.
  const headAt = head ? head.index + Math.max(0, head[0].search(/\p{L}/u)) : 0; const headClause = clauses.findIndex((clause) => headAt < clause.end);
  const found = head && own && isLater({ start: headAt, end: headEnd, meaning: REFUND } as WorldMark, headClause < 0 ? clauses.length - 1 : headClause) &&
    (own.side === 'alone' || own.side !== (/^(?:[ckr]|دائن|ا?إ?يداع)/i.test(head[1]) ? 'credit' : 'debit')) ? null : head;
  const heading = /^(?:NL|BE)$/.test(context.country ?? '') && !found ? DUTCH_COLUMN.exec(source.slice(lead)) : found && placed.some((item) => item !== chosen && item.role !== '' && item.figure.start >= headEnd - 1 && item.figure.start - headEnd <= 3) ? null : found;
  // "Tk. 640.00 Deposit Tk. 12,000.00 Balance": here the word for each figure stands behind it.
  const behind = /^\s(Deposit|Withdrawal|Credit|Debit)\s+(?:[\p{Sc}\p{L}]{1,4}\.?\s?)?\d[\d.,]*\s+(?:(?:avl|avail(?:able)?)\.?\s+)?bal(?:ance)?(?!\p{L})/iu.exec(source.slice(amount.end, amount.end + 60));
  // "Received Cr XAF 6.400 Date: …", "Dr بمبلغ AED 75.00": the same column in front of the sum.
  const column = behind ? [behind[0], /^(?:dep|cr)/i.test(behind[1]) ? 'CR' : 'DR'] : /^\s?\(?(DR|CR|Dr|Cr)\b/.exec(source.slice(amount.end, amount.end + 5)) ??
    /(?<![\p{L}\d.])(DR|CR|Dr|Cr)\.?:?\s?(?:بمبلغ\s)?$/u.exec(source.slice(Math.max(0, amount.start - 14), amount.start));
  const ledgerSide = heading?.[1] ?? column?.[1] ?? (ABSA_DEPOSIT.test(source) ? 'CR' : null);
  if (ledgerSide) { if (/^(?:[ckr]|bij|دائن|ا?إ?يداع)/i.test(ledgerSide)) credit += 3; else debit += 3; }
  // In Brazil a bank's "fatura" is the credit card's: "Recebemos R$ 1.432,18 referente à fatura do seu C6 Carbon".
  const putOnIt = [PAID_BY_CARD, NAMED_ON_CARD].some((shape) => shape.test(sentence));
  const asCredit = putOnIt || here(RECEIPT) || here(REFUND) || here(CASHBACK) ? null : CREDIT_PAYMENT.exec(source.slice(0, clauses[at].end));
  const ahead0 = source.slice(0, clauses[at].end);
  const byBank = (name: string): boolean => A_BANKS_SHORT_NAME.test(name) || !!context.bank?.(name);
  const aShop = (name: string): boolean => !!name && !context.bank?.(name) && !NAME_OF_A_CARD.test(name);
  // "at LULU. Card No. XXXX3333": the name ends at the full stop. "DR. SMILE" goes on.
  const toItsStop = (text: string): string => text.replace(/(?<=[\p{L}\d]{3})\.\s[^]*$/u, '');
  const behindSum = asCredit ? NAME_BEHIND_SUM.exec(source.slice(amount.end, clauses[at].end))?.[1] : undefined;
  const inTurkish = asCredit ? [source.slice(asCredit.index + asCredit[0].length, clauses[at].end), source.slice(clauses[at].start, asCredit.index)].map((words) => AT_IN_TURKISH.exec(words)?.[1]).find(Boolean) ?? '' : '';
  // The bill of a card that another bank issued may be told by the heading and the text together, but it has to be this sum's.
  const ofThisSum = (shape: RegExp): boolean => { const told = shape.exec(source); return !!told && told.index < clauses[at].end && told.index + told[0].length > clauses[at].start; };
  // "AED 52.00 paid to CAREEM ENBD Credit Card XXXX3333", "to DMART - ICICI Bank Credit Card": the shop, and the card it was paid with. What an account pays is the card.
  // Elsewhere than in the Gulf two names with nothing between them are those of one card ("to INDIGO HDFC Bank Credit Card"), and what it gets is its bill.
  const itsCard = TO_ITS_CREDIT_CARD.exec(source)?.[1].trim() ?? ''; const itsWords = itsCard.split(/\s+/);
  const shopAhead = itsWords.length > 1 && ofThisSum(TO_ITS_CREDIT_CARD) && !context.bothsCard && !OUT_OF_AN_ACCOUNT.test(ahead0) && [1, 2].some((count) => {
    const shop = itsWords.slice(0, count).join(' '); const behind = itsWords.slice(count).join(' '); const bank = behind.replace(/^[-–—]\s+/, '');
    return !!bank && !NO_BANK_ALONE.test(bank) && byBank(bank) && !byBank(shop) && (bank !== behind || ((context.country === 'AE' || context.country === 'SA') && (A_HIDDEN_SHOP.test(shop) || SHOP_BY_AN_EVERYDAY_WORD.test(shop) || !!context.brand?.(shop))));
  });
  const boughtThere = shopAhead || (!!asCredit && !OUT_OF_AN_ACCOUNT.test(ahead0) && (marks.some((mark) => (mark.meaning === 'm' || mark.meaning === 'o') && clauseOf(mark) === at && mark.start >= asCredit.index + asCredit[0].length && heard(mark) && named(mark) && aShop(toItsStop(whoseName(mark))) && !A_CARD_ITSELF.test(toItsStop(source.slice(mark.end, clauses[at].end)))) ||
    aShop(inTurkish) || GROCER_NAMED_LIKE_A_BANK.test(inTurkish) ||
    (!!behindSum && !!context.brand?.(behindSum) && aShop(behindSum))));
  if (boughtThere) why.push('bought-there');
  const ownCard = putOnIt || boughtThere;
  // "Sua fatura de R$ 120,50 foi paga" names nobody else, and "Thanks for your payment to your Barclaycard" the card by its own name.
  const anothersCard = PAYS_AMEX.test(source) || PAYS_ANOTHERS_CARD.some(ofThisSum) ||
    // "… to North Reward Infinity HDFC Bank Credit Card". In the Gulf so many words before the bank are a shop and its town, paid with that bank's card.
    (ofThisSum(TO_ITS_CREDIT_CARD) && byBank(itsCard) && (itsWords.length <= 4 || (context.country !== 'AE' && context.country !== 'SA')));
  const paysCard = !boughtThere && (([PAYS_CARD, PAYS_ISSUER, ...PAYS_CREDIT].some((shape) => shape.test(sentence)) && !PUT_ON_CARD.test(sentence) && !putOnIt) || PAYS_CREDIT.some((shape) => shape.source.startsWith('^') && (shape.test(source.slice(lead)) || (lead > 0 && shape.test(source)))) || CARDS_BY_ORDER.test(source) ||
    (!here(REFUND) && !here(CASHBACK) && !here(INTO_YOURS) && !PUT_ON_CARD.test(sentence) && !putOnIt && (anothersCard || (!!context.over && ISSUERS_NAME.test(context.over) && ORDERED.test(sentence) && !marks.some((mark) => 'mog'.includes(mark.meaning) && clauseOf(mark) === at && heard(mark) && named(mark))))) ||
    (context.country === 'BR' && NUBANKS_BILL.test(sentence)));
  if (paysCard && anothersCard) why.push('anothers-card');
  const card = paysCard || marks.some((mark) => mark.meaning === CARD || mark.meaning === CARD_PAYMENT) || (context.country === 'BR' && !!said(RECEIPT) && /(?<!\p{L})fatura(?!\p{L})/iu.test(sentence));
  // "We received your deposit" is money in; "we received your payment" is the customer paying.
  const received = said(RECEIPT);
  const paidUs = !received && (putOnIt || RECEIVED_PAYMENT.test(source.slice(Math.max(0, clauses[at].start - 1), clauses[at].end)));
  const receipt = paidUs ? true : received && marks.some((mark) => 'qrsk'.includes(mark.meaning) && mark.start >= received.end && mark.start - received.end <= 24) ? null : received;
  const drawn = marks.some((mark) => mark.meaning === DEBIT_DONE && clauseOf(mark) === at && heard(mark) && !soft(mark));
  if (ownCard) { debit += 6; credit = 0; }
  else if (receipt) { if (!card || drawn) debit += 6; else credit += 6; }
  // Google Wallet prints "-$123.45 was refunded".
  // "ご利用取消 … -23,100円 カードへ返戻処理済み": off what the card owes, and so back to the reader.
  // "10/12 부분취소(-5,000원)": the word for what was called off, and the sum it takes off in brackets behind it.
  const takenOff = amount.sign === -1 && ((here(REFUND) && here(INTO_YOURS) && !here(DEBIT_DONE)) ||
    marks.some((mark) => mark.meaning === REFUND && clauseOf(mark) === at && mark.end <= amount.start + 2 && /^\s?[(（[]\s?[-−–]?\s?$/.test(source.slice(mark.end, amount.from))));
  if (!undone && !takenOff) { if (amount.sign === 1) credit += 6; else if (amount.sign === -1) debit += 6; }
  if (context.wallet && !credit) debit += 3;
  // monobank's own signs in place of a word: "👉💳 0.50₴" came onto the card, "👈💳 2.00₴" left it.
  const drawnSign = context.app ? /(👉\s?💳|🤑)|👈\s?💳/u.exec(source.slice(Math.max(0, amount.start - 24), amount.start)) : null;
  if (drawnSign && !verbs.length) { if (drawnSign[1]) { credit = Math.max(credit, 3); debit = 0; } else { debit = Math.max(debit, 3); credit = 0; } noted = true; why.push('sign'); }
  // "OMR 6.400 was used on your Debit Card … at BLUE DOOR BOOKS … is reversed. The balance is now OMR 120.000": paid, and paid back.
  const putBack = reading.balance && reading.balance.start > amount.end ? BEEN_REVERSED.exec(source.slice(amount.end, reading.balance.start)) : null;
  const reversedAt = putBack ? amount.end + putBack.index : 0;
  if (reversedAt && marks.some((mark) => 'dnpa'.includes(mark.meaning) && mark.start < reversedAt && !over(mark, REFUND)) &&
    !marks.some((mark) => 'chiqs'.includes(mark.meaning) && heard(mark) && !over(mark, REFUND))) { credit += debit + 3; debit = 0; why.push('paid-back'); }
  // "Your transfer of ¤ to NAME failed. The amount has been returned to your account": it had been taken, and the next sentence says that it is there again.
  const failedAt = marks.find((mark) => mark.meaning === FAILED && clauseOf(mark) === at && heard(mark) && mark.start >= amount.end);
  const sumIsBack = !!failedAt && (!!reading.tail || !!reading.balance || !!context.app) && PAYMENT_OR_TRANSFER.test(source.slice(clauses[at].start, failedAt.start)) && SUM_IS_BACK.test(source.slice(failedAt.end));
  const handedBack = sumIsBack || !!reading.balance && (FAILED_AND_BACK.test(source.slice(clauses[at].start, clauses[at].end)) ||
    (GIVES_SUM_BACK.test(source.slice(clauses[at].start, amount.start)) && !here(FUTURE) && !here(PENDING) && !here(REQUEST) && marks.some((mark) => mark.meaning === FAILED && mark.end <= clauses[at].start)));
  // "Отмена покупки: 640,00 ₸ … Доступно …", "تم إلغاء الشراء بمبلغ … على الكارت رقم …", "Stornirano plaćanje karticom u iznosu od …": the alert
  // opens with a purchase that was called off. The shop's bank does that once it was booked, and the money is on the card again.
  const opens1 = context.titleEnd && context.titleEnd < amount.start && !marks.some((mark) => mark.meaning === FAILED && mark.start < context.titleEnd!) ? context.titleEnd : lead;
  const offWord = marks.find((mark) => mark.meaning === FAILED && mark.start - opens1 <= 40 && mark.end <= amount.start && CALLED_OFF.test(source.slice(mark.start, mark.end)) && !REFUSED_INSTEAD.test(source.slice(mark.start, mark.end)));
  const besideOff = offWord ? source.slice(Math.max(opens1, offWord.start - 24), Math.min(amount.start, offWord.end + 24)) : '';
  const revoked = !!offWord && /^[^\p{L}]*(?:[\p{L}\p{M}'’]+[^\p{L}]+){0,3}$/u.test(source.slice(opens1, offWord.start)) && !TO_CALL_OFF.test(source.slice(opens1, offWord.start)) &&
    // "Card payment reverted", "Paiement par carte annulé": the card is named before the word as well.
    (A_PURCHASE.test(besideOff) || (PAYMENT_NAMED.test(besideOff) && (marks.some((mark) => mark.meaning === CARD && mark.start >= opens1 && mark.start <= amount.start) || A_CARDS.test(besideOff)))) &&
    (!!reading.tail || !!reading.balance || clock || day || !!context.app) && verbs.every((mark) => over(mark, FAILED) || mark.end <= offWord.end + 1) &&
    marks.every((mark) => !(FAILED + PENDING + FUTURE + REQUEST + DUE + CODE + CONDITIONAL).includes(mark.meaning) || (mark.meaning === FAILED && CALLED_OFF.test(source.slice(mark.start, mark.end)) && !REFUSED_INSTEAD.test(source.slice(mark.start, mark.end))) || over(mark, FAILED) || (mark.meaning === CONDITIONAL && mark.start > amount.end));
  // "Your £24.90 payment to Northshop was reverted", in the bank's own app: the shop let go of what it had taken.
  const letGoAt = marks.find((mark) => (mark.meaning === FAILED || mark.meaning === REFUND) && clauseOf(mark) === at && heard(mark) && mark.start >= amount.end && LET_GO.test(source.slice(mark.start, mark.end)));
  const letGo = !revoked && !handedBack && !!context.app && !!letGoAt && !CALLED_IT_OFF.test(source.slice(clauses[at].start, letGoAt.end)) && (PAYMENT_NAMED.test(source.slice(clauses[at].start, letGoAt.start)) || A_PURCHASE.test(source.slice(clauses[at].start, letGoAt.start))) && !here(TRANSFER) && !here(CASH) && !here(SENDING) &&
    marks.some((mark) => (mark.meaning === 'm' || mark.meaning === 'o') && clauseOf(mark) === at && mark.end <= letGoAt.start && (mark.start >= amount.end || /^\s*$/u.test(source.slice(amount.end, mark.start)))) && verbs.every((mark) => over(mark, FAILED + REFUND)) &&
    marks.every((mark) => !(FAILED + PENDING + FUTURE + REQUEST + DUE + CODE + CONDITIONAL).includes(mark.meaning) || (mark.meaning === FAILED && CALLED_OFF.test(source.slice(mark.start, mark.end)) && !REFUSED_INSTEAD.test(source.slice(mark.start, mark.end))) || over(mark, FAILED));
  const gaveBack = handedBack || revoked || letGo;
  if (gaveBack) {
    credit += debit + 3; debit = 0; why.push('paid-back');
    reading.reasons = marks.filter((mark) => (mark.meaning === FAILED && (mark.end <= amount.start || sumIsBack || letGo || revoked)) || (sumIsBack && mark.meaning === REFUND && mark.start >= failedAt!.end)).map(({ start, end }) => ({ start, end }));
  }
  // "A charge or hold for $12.40 … was placed on your … (1234) at …": how Capital One tells of every purchase.
  if (CHARGE_OR_HOLD.test(source.slice(clauses[at].start, clauses[at].end))) { debit += 3; plainDebit = true; why.push('you-sent'); noted = true; }
  // "Reverse / To: ***1234; VISA / Amount: 45 SAR / At: …": the heading of a receipt.
  if (REVERSE_HEADING.test(source) && !marks.some((mark) => 'dn'.includes(mark.meaning) && heard(mark))) { credit += debit + 3; debit = 0; why.push('reverse'); }
  // "Novčanik nadopunjen / 50 € s kartice *2283": the app's own purse was filled. "Doładowanie portfela PayPal" fills another's.
  const purse = !!context.app && !TRAVEL_CARD.test(source) && !TELEPHONE.test(source) && marks.some((mark) => mark.meaning === TOPUP && heard(mark) && [...source.slice(Math.max(0, mark.start - 30), mark.end + 30).matchAll(EACH_PURSE)]
    .some((word) => !/^\s+(?!(?:В[иіы]|Ваш\p{L}*|V[áa][sm]|V[áa][šs]\p{L}*|Vi|Ihr\p{L}{0,2}|Uw|Sie)(?!\p{L}))\p{Lu}/u.test(source.slice(Math.max(0, mark.start - 30) + word.index + word[0].length)) || Math.max(0, mark.start - 30) + word.index + word[0].length === context.titleEnd ||
      // "ShopeePay / Isi saldo ShopeePay berhasil": the purse of the app that tells it.
      (!!context.titleEnd && source.slice(Math.max(0, mark.start - 30) + word.index + word[0].length).trimStart().toLowerCase().startsWith(source.slice(0, context.titleEnd).trim().toLowerCase()))));
  // "Realizaste una recarga por $410000 a tu cuenta La billetera": brought there by the reader, and theirs before and after.
  // "Bancolombia: Realizaste una recarga … a tu cuenta Nequi" is told by the bank it left.
  const signer = source.slice(context.titleEnd ?? 0, context.signatureEnd ?? 0).replace(/[:\s]+$/, '').trim().toLowerCase();
  const broughtIn = here(TOPUP) && here(INTO_YOURS) && !said(OUTGOING) && (!signer || source.slice(context.signatureEnd).toLowerCase().includes(signer)) && !TELEPHONE.test(source) && !TRAVEL_CARD.test(source) && verbs.every((mark) => mark.meaning === CREDIT_DONE || MADE.test(source.slice(mark.start, mark.end)));
  // "Top up sebesar Rp50.000 melalui BANK MANDIRI": in the wallet's own app, from a bank. "Top Up e-Wallet … ke GOPAY" fills another's.
  // "Rp2.500 telah dipotong … untuk biaya top up" is what the filling cost.
  const fromBank = !!context.app && here(TOPUP) && chosen.role !== FEE && !here(FEE) && verbs.every((mark) => mark.meaning === CREDIT_DONE || MADE.test(source.slice(mark.start, mark.end))) && !TELEPHONE.test(source) && !TRAVEL_CARD.test(source) && !ANOTHERS_PURSE.test(source) && THROUGH_A_BANK.test(sentence);
  const topped = !namesALine(source.slice(clauses[at].start, clauses[at].end)) && !OPERATOR_FILLED.test(source) && ((purse && !ANOTHERS_PURSE.test(source.slice(clauses[at].start, clauses[at].end))) || broughtIn || fromBank || (!!context.app && !!said(TOPUP) && TOPPED_UP.test(source.slice(clauses[at].start, clauses[at].end))));
  // "Votre carte prepayee UBA a ete rechargee de 20 000 FCFA": the card itself was filled, not somebody's telephone.
  const loaded = !topped && ((CARD_FILLED.test(marked) && !TRAVEL_CARD.test(source) && (!!context.app || !!reading.tail || !!reading.balance)) || marks.some((top) => top.meaning === TOPUP && clauseOf(top) === at && top.end <= amount.start && /^\s*(?:(?:de|with|con|mit|com|met|by|med|cu|for|on|za|na|о|на|за|s|z|di|by)\s+)?$/iu.test(source.slice(top.end, amount.start)) &&
    marks.some((mark) => (mark.meaning === CARD || mark.meaning === ACCOUNT) && clauseOf(mark) === at && mark.end <= top.start && FILLED.test(source.slice(mark.end, top.end)))) && !TRAVEL_CARD.test(source) && (!!context.app || !!reading.tail || !!reading.balance));
  if (topped || loaded) { credit = Math.max(credit, 2.5); debit = 0; why.push('topped-up'); }
  // "Your metro card is loaded with …": the ticket was filled, out of whose pocket the line does not say.
  const ticketFilled = !topped && !loaded && TRAVEL_CARD.test(source) && CARD_FILLED.test(marked);
  // "Transfert du portefeuille vers la banque … réussi / Expéditeur: +228… / Montant: 6 400 FCFA": who sent it has a field of their own, and
  // the only place it went to is a bank or a wallet.
  let fromField = false;
  const by = !credit && debit < 1.5 && !youSent && amount.sign === 0 ? SENDER_FIELD.exec(source.slice(lead)) : null;
  if (by && /\p{L}{2}|\+?\d[\d\s]{7,}/u.test(by[1]) && !/[*•xX]{2,}\s?\d{2,}/.test(by[1]) && !RECEIVER_FIELD.test(source) &&
    marks.every((mark) => mark.meaning !== 'o' || !heard(mark) || !/^\s+\p{Lu}/u.test(source.slice(mark.end, mark.end + 4)) || BANKISH.test(source.slice(mark.end, mark.end + 40)))) { credit = 2.5; debit = 0; fromField = true; why.push('sender'); }
  // "Telefon doładowany: 30 zł … numer 600 *** 214", "Единицы зачислены: 2 000 ₸, Beeline +7 705 …": talk time bought for a number, whatever the word that brought it there.
  // "You have received ETB 25.00 airtime from 09…": talk time came, and no money moved.
  const givenAirtime = !topped && !loaded && !debit && verbs.some((mark) => mark.meaning === CREDIT_DONE && mark.end <= amount.start) && AIRTIME_NEXT.test(source.slice(amount.end, amount.end + 40));
  const airtime = !givenAirtime && !!said(TOPUP) && TO_A_LINE.test(sentence) || !givenAirtime && !topped && !loaded && !here(INTO_YOURS) && !sentToReader && !said(REFUND) && (amount.sign !== 1 || HIDDEN_NUMBER.test(source)) &&
    // "Cash In ৳1,000.00 from 01700…": brought to an agent, whose number it is.
    // "Suplinire cont Card 9..2211 …": the account was filled, though a telephone's number stands in the shop's address.
    marks.some((mark) => mark.meaning === TOPUP && heard(mark) && !marks.some((other) => (other.meaning === DEPOSIT && other.start === mark.start && other.end === mark.end) || (other.meaning === CREDIT_NOUN && other.start <= mark.start && other.end > mark.end))) && TELEPHONE.test(source) && !PURSE.test(source);
  // "모바일티머니 30,000원 충전 완료, 잔액 34,150원": a ticket for the bus, filled from the reader's account.
  const fare = !topped && !loaded && !airtime && !here(INTO_YOURS) && !sentToReader && !said(REFUND) && amount.sign !== 1 && TRAVEL_CARD.test(source) && marks.some((mark) => mark.meaning === TOPUP && clauseOf(mark) === at && heard(mark)) && (here(FINISHED) || here(NEUTRAL_DONE)) && debit >= credit;
  if (fare) { debit = Math.max(debit, 2.5); plainDebit = true; why.push('fare'); }
  // "Recharge of ₹239 for Jio 98000 00000 is successful", "You bought PHP 64.00 of load for 0900…. The balance is now …".
  const around = source.slice(clauses[at].start, clauses[at].end);
  const byNumber = !airtime && !fare && !givenAirtime && !topped && !loaded && !here(INTO_YOURS) && !sentToReader && !said(REFUND) && amount.sign !== 1 && !PURSE.test(around) && !NAMED_PURSE.test(around) && (namesALine(around) || OPERATOR_FILLED.test(source)) &&
    (OPERATOR_FILLED.test(source) || marks.some((mark) => mark.meaning === TOPUP && clauseOf(mark) === at && heard(mark) && !marks.some((other) => (other.meaning === DEPOSIT || other.meaning === CREDIT_NOUN) && other.start <= mark.start && other.end >= mark.end)));
  // "You bought ₱100.00 load for 0917…": the word behind the sum says it is talk time.
  const boughtTime = !airtime && !byNumber && !givenAirtime && !topped && !loaded && debit > credit && AIRTIME_NEXT.test(source.slice(amount.end, amount.end + 40));
  const power = POWER_TOKEN.test(source);
  if (airtime || byNumber || boughtTime) { debit = Math.max(debit, 2.5); credit = 0; plainDebit = true; if (!power) why.push('airtime'); }
  let fromYou = false; let passedOn = false;
  const you = FROM_YOU.exec(source.slice(clauses[at].start, clauses[at].end));
  // "od Pani Anny Kowalskiej", "od pana Nováka": from Ms and Mr, not "from you".
  if (credit > debit && you && amount.sign !== 1 && !(/pan|b[ạa]n$/iu.test(you[0]) && /^\s+\p{Lu}\p{L}/u.test(source.slice(clauses[at].start + you.index + you[0].length)))) { debit = credit; credit = 0; fromYou = true; why.push('from-you'); }
  // "ACME LTD paid your invoice for £450.00" is money in; "Ana ha recibido tu Bizum" and "Emma spent £4.50 at GREGGS" are questions.
  // The title is a line of its own: "Payment sent" over "Emma spent …".
  const anothers = context.wallet ? null : anothersMoney(context.titleEnd && context.titleEnd > clauses[at].start && context.titleEnd < amount.start ? marked.slice(context.titleEnd - clauses[at].start) : marked);
  // "Jane spent 13,54 €. EUR balance: 188,36 €": what is left on the reader's own account, or the digits of a card they hold, make it theirs too.
  // So does "Zahlung erfolgreich", above or below it: the app tells the one who paid.
  const another = anothers === 'spent' && context.app && (reading.balance || reading.tail || PAID_WELL.test(source)) ? null : anothers;
  if (another === 'paid-you' && debit >= credit) { credit = debit + 2; debit = 0; why.push('paid-you'); }
  let guessed = false;
  const yours = YOUR_PAYMENT.exec(source.slice(clauses[at].start, clauses[at].end));
  const yourPayment = !!yours && marks.some((mark) => mark.meaning === NEUTRAL_DONE && clauseOf(mark) === at && heard(mark) && (mark.start >= clauses[at].start + yours.index + yours[0].length || mark.end <= clauses[at].start + yours.index));
  /* a shop, a card and one amount */
  // "Zahlung von PayPal 120,00 EUR auf Konto ***1234": from a name to an account's own digits, and no verb says otherwise.
  // "Transfer of ¤ to account ending 9876 is complete": carried out, and not received; without "your" the digits are another's.
  const sentOut = !verbs.length && here(FINISHED) && here(TRANSFER) && !here(INTO_YOURS) && !here(INCOMING) && TO_OTHER_DIGITS.test(sentence) && TO_NUMBERED.test(sentence) && !marks.some((mark) => mark.meaning === 'g' && clauseOf(mark) === at && heard(mark));
  const intoNumbered = !verbs.length && !sentOut && (TO_NUMBERED.test(source.slice(clauses[at].start, clauses[at].end)) || FROM_NAMED_ACCOUNT.test(source));
  if (intoNumbered && debit > credit && marks.some((mark) => mark.meaning === 'g' && heard(mark) && named(mark)) &&
    marks.every((mark) => SIDE[mark.meaning] !== 'debit' || !heard(mark) || (mark.meaning === DEBIT_NOUN && EITHER_WAY.test(source.slice(mark.start, mark.end))))) { credit += debit + 2; debit *= 0.2; why.push('to-own-account'); }
  // "from ACME LTD credited to MEERA NAIR": what ACME paid came in, and the bank calls the reader by name.
  const bankBehind = (mark: WorldMark): string | null => {
    const name = BANK_THEN_ACCOUNT.exec(source.slice(mark.end, mark.end + 80))?.[1].trim(); const words = name?.split(/\s+/) ?? [];
    return !!name && byBank(name) && !words.some((_, index) => { const led = words.slice(0, index).join(' '); return index > 0 && !byBank(led) && !!context.person?.(led); }) ? name : null;
  };
  const itsBanks = (mark: WorldMark): boolean => bankBehind(mark) !== null;
  const fromWhom = marks.find((mark) => mark.meaning === 'g' && clauseOf(mark) === at && heard(mark) && named(mark) && !AN_ACCOUNT_AHEAD.test(whoseName(mark)) && !itsBanks(mark));
  const fromElsewhere = !!fromWhom;
  const toSomebody = marks.find((mark) => mark.meaning === 'o' && clauseOf(mark) === at && heard(mark) && named(mark) && !AN_ACCOUNT_AHEAD.test(whoseName(mark)) && !itsBanks(mark) && !byBank(whoseName(mark)));
  // "IMPS of ¤ from PNB A/c XX1111 to PRIYA SHAH A/c XX2222 credited": the bank names itself before the account that paid, and somebody else before the other.
  // Where another bank wrote it, or it says "received", that one paid the reader, who is called by name. Nobody can tell where the phone does not say who wrote.
  const payingBank = credit > debit && toSomebody && !here(INTO_YOURS) && !here(INCOMING) && !sentToReader && !/(?<!\p{L})received(?!\p{L})/iu.test(sentence) ? marks.map((mark) => mark.meaning === 'g' && clauseOf(mark) === at && heard(mark) ? bankBehind(mark) : null).find((name) => name) : null;
  const itWrote = payingBank ? YOURS_BUT_NO_BALANCE.test(sentence) || (context.writers?.(payingBank) ?? null) : false;
  if (payingBank && itWrote !== false) { debit = credit; credit = 0; passedOn = true; why.push('passed-on'); }
  // "¤ transferred to ADAM NOUR A/C XXX1111 from HANA YUSUF": the bank prints the digits of the reader's account, and somebody else paid.
  // Never cash from a machine or a purchase: in "من ماكينة الصراف الآلي باستخدام بطاقتك المنتهية بـ 7788" the machine is no payer.
  const whoPaid = fromWhom ? whoseName(fromWhom) : ''; const style = howWritten(whoPaid); const alike = style !== null && !!toSomebody && style === howWritten(whoseName(toSomebody));
  // One word alone is an account's as easily as a person's ("from Frank", "from Multiplier"): it takes a first name in the capitals the other name has too.
  const somebodyPaid = style !== null && !LEFT_BEHIND.test(whoPaid) && (/\S\s+\S/u.test(whoPaid) ? !!context.person?.(whoPaid) || (alike && !AN_ACCOUNTS_NAME.test(whoPaid)) :
    alike && style === 'capitals' && !!context.person?.(whoPaid));
  const payersWords = fromWhom ? source.slice(fromWhom.end, toSomebody && toSomebody.start >= fromWhom.end ? toSomebody.start : fromWhom.end + 90) : '';
  // "¤ transferred from HANA YUSUF to ADAM NOUR A/C XXX1111": the one who paid is named first, and either may be the reader.
  let eitherSide = false;
  if ((debit > credit || (!debit && !credit)) && fromWhom && toSomebody && !fromYou && !passedOn && !here(INTO_YOURS) && !here(CASH) && !here(PURCHASE) && NAME_THEN_DIGITS.test(source.slice(toSomebody.end, toSomebody.end + 90)) && !NAME_THEN_DIGITS.test(payersWords) && somebodyPaid &&
    !byBank(whoPaid) && !A_CHANNEL.test(whoPaid) && marks.some((mark) => (mark.meaning === TRANSFER || mark.meaning === SENDING || (mark.meaning === OUTGOING && !marks.some((own) => (own.meaning === CARD || own.meaning === ACCOUNT) && own.start < mark.end && own.end > mark.start))) && clauseOf(mark) === at && heard(mark))) { why.push('own-digits'); if (fromWhom.start < toSomebody.start) eitherSide = true; else { credit = debit + 2; debit = 0; } }
  // "Your e-Transfer of $80.00 to PAUL MARTIN was deposited": it reached the one it was sent to.
  if (credit > debit && closest?.meaning === CREDIT_DONE && closest.start >= amount.start && !here(INTO_YOURS) && marks.some((mark) => (mark.meaning === TRANSFER || mark.meaning === SENDING) && clauseOf(mark) === at && mark.end <= closest.start && !over(mark, INCOMING)) &&
    marks.some((mark) => mark.meaning === 'o' && clauseOf(mark) === at && mark.end <= closest.start && named(mark) && !/^[\s\d\p{Sc}]*$/u.test(source.slice(mark.end, closest.start)) &&
      !(fromElsewhere && NAME_THEN_DIGITS.test(source.slice(mark.end, mark.end + 90))))) { debit = credit; credit = 0; passedOn = true; why.push('passed-on'); }
  // "NEFT money transfer … for Rs 2,300.00 has been credited to MEERA NAIR on 12-10-2026": the same, with the name behind the word.
  const creditedTo = credit > debit && !here(INTO_YOURS) && !sentToReader && !reading.balance ? CREDITED_TO.exec(sentence)?.[1] : undefined;
  const creditedPerson = creditedTo && context.person?.(creditedTo) && !context.bank?.(creditedTo) ? creditedTo : undefined;
  if (creditedPerson && !fromElsewhere && credit > debit && marks.some((mark) => (mark.meaning === TRANSFER || mark.meaning === SENDING) && clauseOf(mark) === at && mark.end <= clauses[at].start + sentence.indexOf(creditedPerson) && !over(mark, INCOMING))) { debit = credit; credit = 0; passedOn = true; why.push('passed-on'); }
  // "Your salary has been paid into your account. Your transfer of GBP 25.00 to PAUL MARTIN was paid": that money came in is told of another
  // payment. "Your e-Transfer of CAD 80.00 to PAUL MARTIN was … credited into your account": the sentence itself tells both.
  const goesOut = marks.some((mark) => (mark.meaning === TRANSFER || mark.meaning === SENDING) && clauseOf(mark) === at && !over(mark, INCOMING) &&
    marks.some((other) => other.meaning === 'o' && clauseOf(other) === at && other.start >= mark.end && !(other.start >= amount.start && other.end <= amount.end) && named(other)));
  const twoStories = credit > debit && goesOut && !sentToReader && !fromField && !gaveBack && (here(INTO_YOURS) ? closest?.meaning === CREDIT_DONE && !here(REFUND) : ![CREDIT_DONE, CREDIT_NOUN, INCOMING, DEPOSIT, REFUND, SALARY, INTO_YOURS].some(here));
  // "PHP 10,000.00 was credited to MARIVIC ANDRADA's account at Metrobank", "… has been credited to their account": the reader's transfer, at its other end.
  if (credit > debit && !here(INTO_YOURS) && !sentToReader && (PAYEES_ACCOUNT.test(source.slice(amount.end, clauses[at].end)) || TO_BENEFICIARY.test(sentence) || THEIRS.test(sentence) || (!here(INCOMING) && TO_ARABIC_BENEFICIARY.test(sentence)))) { debit = credit; credit = 0; passedOn = true; why.push('passed-on'); }
  // "Ana ha recibido tu Bizum": the reader's own money, at its other end. The app may have told of the sending before (`worldReachedPayee`).
  // "Overføringen din er fremme" over "Ingrid Moen har mottatt 600 kr": beside another word for the reader's transfer the same without "your".
  // So does "Elektroprivreda BiH je primila 67,30 KM" under "QR uplata": the title names the reader's payment, and nothing that came in.
  const heading2 = context.titleEnd && context.titleEnd <= amount.start ? context.titleEnd : 0;
  const theyGot = !another && !context.wallet && !topped && !loaded && marks.some((mark) => ([TRANSFER, SENDING, ARRIVED].includes(mark.meaning) || (heading2 > 0 && mark.end <= heading2 && 'zZnpbdKyv'.includes(mark.meaning))) &&
      (clauseOf(mark) !== at || (heading2 > 0 && mark.end <= heading2)) && !over(mark, INCOMING)) && !marks.some((mark) => heading2 > 0 && mark.end <= heading2 && 'chiqsrkw'.includes(mark.meaning) && !/^(?:uplat|уплат)\p{L}{1,2}$/iu.test(source.slice(mark.start, mark.end))) &&
    theyGotIt(context.titleEnd && context.titleEnd > clauses[at].start && context.titleEnd < amount.start ? marked.slice(context.titleEnd - clauses[at].start) : marked);
  const reachedThem = another === 'reached' || theyGot;
  if (reachedThem) { debit = Math.max(debit, credit) + 2; credit = 0; passedOn = true; why.push('reached'); }
  // "Paid into your account ending 4821 and debited from your account": one account, both ways (world-alert-event.ts knows the reader's own moves).
  if (!forPurchase && here(INTO_YOURS) && verbs.some((mark) => mark.meaning === CREDIT_DONE) && verbs.some((mark) => mark.meaning === DEBIT_DONE && marks.some((other) => other.meaning === 'g' && other.start >= mark.end && other.start - mark.end <= 2 && beside(other)))) why.push('both-ways');
  // "£35.00 refunded to Mia Brook", "Terugbetaling aan Daan" over the sum: given to somebody with a name, and whether the reader gave it is open.
  // "Refunded to Visa 1234", "to your PhonePe wallet" and "to PayPal" is the reader's own.
  const wordOfRefund = marks.filter((mark) => heard(mark) && (mark.meaning === REFUND || (mark.meaning === CREDIT_DONE && (isUndone(source.slice(mark.start, mark.end)) || LOAN_PAID_BACK.test(source.slice(mark.start, mark.end))))));
  // The first line of a text that came without a heading of its own.
  const firstLine = context.titleEnd || at === 0 ? '' : /^[^\n\p{Nd}\p{Sc}]{4,48}\n/u.exec(source)?.[0] ?? '';
  const givenTo = credit > debit && !handedOver && !sentToReader && !reachedThem && !here(INTO_YOURS) && wordOfRefund.length > 0 && (gaveSomebody(`${(above || firstLine).trim()} ${marked}`) || marks.some((mark) => mark.meaning === 'o' && (clauseOf(mark) === at || (heading2 > 0 && mark.end <= heading2)) &&
    !OWN_WALLET.test(source.slice(mark.end, mark.end + 60)) && !(mark.start >= amount.start && mark.end <= amount.end) &&
    (/^\s*[\w.+-]+@[\w-]+\.\p{L}/u.test(source.slice(mark.end, mark.end + 60)) || (named(mark) && (/^\p{Lu}/u.test(whoseName(mark)) || !!context.person?.(whoseName(mark))))) &&
    // "Pagamento con carta stornato" over "Il tuo pagamento di ¤ a Northshop è stato stornato": Northshop had been paid, and what is undone is told again behind it.
    wordOfRefund.some((word) => (word.end <= mark.start || (heading2 > 0 && word.end <= heading2)) && !marks.some((other) => 'pzntbv'.includes(other.meaning) && !over(other, REFUND) && other.start >= word.end && other.end <= mark.start &&
      !(heading2 > 0 && word.end <= heading2 && other.start >= heading2 && !wordOfRefund.some((again) => clauseOf(again) === at && again.start >= mark.end))))));
  // "Your loan repayment of ¤ has been received", "Nous avons bien reçu votre mensualité de prêt de ¤", "Внесено платіж … за вашим кредитом": the lender has what the
  // reader paid. "Your loan of ¤ has been deposited to your account" names no payment, and the reader's own account.
  // "Карта погашена: ¤. Платеж по графику рассрочки": a card was repaid. "Montant net du crédit : ¤" is what came in, and in "Входящ превод ¤ …
  // Основание: връщане на заем" somebody else pays back.
  const repaid = !gaveBack && !reachedThem && !here(INTO_YOURS) && !here(REFUND) && !here(INCOMING) && amount.sign !== 1 && marks.some((mark) => mark.meaning === LOAN && clauseOf(mark) === at && heard(mark) && !over(mark, CREDIT_DONE) &&
    !(here(CARD_PAYMENT) && /[.!?]\s+\p{Lu}/u.test(source.slice(amount.end - 1, mark.start))) &&
    (REPAYMENT.test(source.slice(mark.start, mark.end)) || TO_A_LOAN.test(source.slice(Math.max(0, mark.start - 48), mark.start)) || marks.some((other) => other.meaning === 'o' && other.start <= mark.start && other.end >= mark.end && other.end - other.start > mark.end - mark.start) ||
      marks.some((other) => (NEUTRAL + NEUTRAL_DONE + RECEIPT + CARD_PAYMENT + DEBIT_NOUN).includes(other.meaning) && clauseOf(other) === at && heard(other) && PAYMENT_NAMED.test(source.slice(other.start, other.end)))));
  // "Prêt auto ¦ 310,00 € remboursés", "Lening ¦ € 185,00 terugbetaald": the heading names the loan, and what was paid back is an instalment.
  // …and in "Rimborso prestito ¦ ¤ addebitati sul conto" the word for a refund is the word for paying back, which the debit tells.
  const ofALoan = (mark: WorldMark): boolean => mark.meaning === LOAN && heard(mark);
  const loanPaid = !repaid && !gaveBack && !reachedThem && !here(INTO_YOURS) && !here(INCOMING) && amount.sign !== 1 &&
    ((heading2 > 0 && marks.some((mark) => ofALoan(mark) && mark.end <= heading2) && LOAN_PAID_BACK.test(source.slice(clauses[at].start, clauses[at].end))) ||
      (wordOfRefund.length > 0 && marks.some((mark) => ofALoan(mark) && (clauseOf(mark) === at || (heading2 > 0 && mark.end <= heading2))) && verbs.some((mark) => mark.meaning === DEBIT_DONE) && !verbs.some((mark) => mark.meaning === CREDIT_DONE && !wordOfRefund.includes(mark)))) &&
    !marks.some((mark) => heading2 > 0 && mark.end <= heading2 && 'chiqswXPHQ'.includes(mark.meaning) && !over(mark, LOAN) && !wordOfRefund.includes(mark));
  if (repaid || loanPaid) { debit = Math.max(debit, credit + 3); credit = 0; plainDebit = true; why.push('repaid'); }
  const shops = marks.filter((mark) => mark.meaning === 'm' && heard(mark) && named(mark));
  const tail = reading.tail !== null;
  // "Ihre Karte wurde bei REWE für 45,60 € verwendet": a card that was used has paid.
  // "O seu cartão VISA 4821 foi usado em BOOKING.COM. Valor: 54.320,00 AOA": the sum stands behind its own label, in a sentence of its own.
  const labelledSum = at > 0 && /^[^\p{L}\d]*(?:\p{L}+\s?){1,2}[:=]\s*$/u.test(source.slice(clauses[at].start, amount.start)) && !holdsFigure(at - 1);
  const usedAt = here(USED) ? at : labelledSum && marks.some((mark) => mark.meaning === USED && clauseOf(mark) === at - 1) ? at - 1 : -1;
  const cardUsed = usedAt >= 0 && marks.some((mark) => mark.meaning === CARD && clauseOf(mark) === usedAt) && (tail || shops.length > 0 || !!context.app || !!context.wallet) && !marks.some((mark) => 'LA'.includes(mark.meaning) && (clauseOf(mark) === at || clauseOf(mark) === usedAt));
  if (cardUsed && !plainDebit) { debit += 3; plainDebit = true; why.push('card-used'); }
  // "Votre salaire de 45,60 € est arrivé", "Hesabınıza … 456,00 TL geldi": money that came. Bills and parcels arrive too.
  // "Paratë arritën te marrësi" over "Vlora Berisha, 350,00 €": at the one it was sent to.
  const atItsEnd = marks.some((mark) => mark.meaning === ARRIVED && (clauseOf(mark) === at || (heading2 > 0 && mark.end <= heading2)) && heard(mark) && (AT_ITS_END.test(source.slice(mark.start, mark.end)) || AT_ITS_END.test(/^(?:\s+[\p{L}\p{M}]+){1,2}/u.exec(source.slice(mark.end))?.[0] ?? '')));
  const arrived = (here(ARRIVED) || marks.some((mark) => mark.meaning === ARRIVED && heading2 > 0 && mark.end <= heading2 && heard(mark))) && !theyGot && !plainDebit && (atItsEnd || [...'sithqrw'].some((meaning) => here(meaning))) && ![BILL, DUE, PURCHASE].some((meaning) => here(meaning));
  if (arrived) {
    // "Your transfer to PAUL MARTIN has arrived": it reached the one it was sent to. So did "… har nått Omar Haddad" and "Siirto-maksu … on perillä".
    const there = atItsEnd || marks.some((mark) => mark.meaning === ARRIVED && (clauseOf(mark) === at || (heading2 > 0 && mark.end <= heading2)) && heard(mark) && ((REACHED.test(source.slice(mark.start, mark.end)) && /^\s+\p{Lu}[\p{L}\p{M}]/u.test(source.slice(mark.end)))));
    if (!here(INTO_YOURS) && (there || marks.some((mark) => mark.meaning === 'o' && clauseOf(mark) === at && named(mark)))) { debit += 3; passedOn = true; } else credit += 3;
    why.push('arrived');
  }
  // "fra", "от" and "från" are "from 45 kr" only right before the amount: "Refusjon fra KIWI" names the shop.
  // …and Polish "do" is "up to" only there.
  const fromOnly = (mark: WorldMark): boolean => mark.meaning === THRESHOLD && over(mark, 'geo') && !placed.some(({ figure }) => figure.start >= mark.end && figure.start - mark.end <= 2);
  // "£3.20 at Pret. You've spent £12.34 today": the day's total beside it is not a second payment.
  // …nor is the same payment in the shop's money: "187,00 PLN, в пересчёте 164,30 BYN".
  const single = usable.filter((item) => item === chosen || (item.figure !== reading.foreign && !'BALkS'.includes(item.role || '-') && !sums.has(item.clause))).length === 1;
  // "Bunga tabungan / Rp3.214 bunga bulan ini sudah ditambahkan ke saldo Anda": interest is paid once a month, so "this month" adds nothing up.
  const monthsInterest = single && !!here(CASHBACK) && MONTHS_INTEREST.test(source) && (marks.some((mark) => mark.meaning === CREDIT_DONE && clauseOf(mark) === at && heard(mark)) || !!here(INTO_YOURS));
  const blocked = marks.some((mark) => 'DSPOFQXHWTY'.includes(mark.meaning) && !fromOnly(mark) && !(mark.meaning === SUMMARY && monthsInterest));
  // "$24.80 at Freson Bros": the message opens with the amount and the shop. So does a line of a card's own list,
  // "318.60UAH Продукти: АТБ, Дніпро / 5*27 18:41 / Бал. 4127.35UAH": what kind of shop, its name, the time and what is left.
  const left = reading.balance && marks.find((mark) => 'BA'.includes(mark.meaning) && mark.start >= amount.end && mark.end <= reading.balance!.start + 1);
  // "480.00UAH Аптека 5*12 14:22 Бал. 2310.45UAH", "215.00₴ Сільпо Баланс 3 210.55₴": a name and nothing else up to the card, the time or the balance.
  const nameOnly = !!left && !marks.some((mark) => mark.start >= amount.end && mark.end <= left.start && mark.meaning !== CARD) &&
    /^\s\p{Lu}[\p{L}\p{M}\d'’&.-]*(?:\s[\p{Lu}\d][\p{L}\p{M}\d'’&.-]*){0,4}(?:\s\d\*\d{2}|\s[*•·]+\s?\d{4})?(?:\s\d{1,2}:\d{2})?\s*$/u.test(source.slice(amount.end, left.start));
  const listed = !!reading.balance && reading.balance.start > amount.end && !marks.some((mark) => mark.meaning === TRANSFER && heard(mark)) &&
    (((clock || day) && SHOP_KIND.test(source.slice(amount.end, amount.end + 70))) || ((clock || day || !!context.app) && nameOnly));
  const spentSoFar = lead > 0 && [...sums].some((clause) => clause !== at && SPENT.test(source.slice(clauses[clause].start, clauses[clause].end)));
  // "You've spent £67.64 on your card today. £16.13 at Ecovacs": only the day's total stands before it.
  const first = clauses.every((clause, index) => index >= at || clause.end <= lead || sums.has(index) || !/[\p{L}\d]/u.test(source.slice(clause.start, clause.end))) &&
    !/[\p{L}\d]/u.test(source.slice(Math.max(clauses[at].start, lead), amount.start));
  // "£250.00 from Jane Doe", "250,00 € von ACME GmbH": the word for "at a shop" that is the word for "from" as well tells no side.
  const opens = first && (listed || spentSoFar || shops.some((mark) => mark.start >= amount.end && mark.start <= amount.end + 2 &&
    !marks.some((other) => other.meaning === 'g' && other.start === mark.start)));
  const anchoredBy = tail || clock || day || !!reading.balance;
  // "Konfirmasi pembayaran" over the shop and the sum: the reader may still have to say yes.
  const toConfirm = !!context.app && !!context.titleEnd && context.titleEnd <= amount.start && marks.some((mark) => mark.end <= context.titleEnd! && 'npyhrvbzaqstujf'.includes(mark.meaning)) &&
    CONFIRMATION.test(source.slice(context.ownEnd ?? 0, context.titleEnd));
  // "Reklamation eröffnet", "Dagsgräns ändrad", "Gauta pretenzija" over a sum and a card: words in small letters that stand in no list, and nothing
  // anywhere that names a payment. No shop is written so. "Kreditangebot" is a word of the bank's however it is written.
  const strangeHeading = ((): boolean => {
    const end = context.titleEnd ?? 0; const from = context.ownEnd ?? 0;
    if (!context.app || context.wallet || !end || end > amount.start || marks.some((mark) => 'dcZKYGVnhpartsbvkuylijqzx'.includes(mark.meaning))) return false;
    const title = source.slice(from, end);
    if (context.brand?.(title.trim()) || tradesOf(title).length) return false;
    const words = [...leftOver(source, from, end, marks, placed).matchAll(/\p{L}[\p{L}\p{M}'’-]*/gu)].map((word) => word[0]).filter((word) => word.length >= 4 && !/^[qQ]+$/.test(word) && !small(word) && readNoticeTitle(word) !== '' && !context.brand?.(word));
    return words.some((word) => HEADING_ENDS.test(word)) || (/^\P{L}*\p{Lu}/u.test(title) && words.some((word) => /^\p{Ll}/u.test(word)));
  })();
  // "Budget überschritten" over "Lebensmittel 12,40 €", "Kikumbusho cha malipo" over a sum and a card: about something other than a payment made,
  // whatever stands below, until a verb there says that it was.
  const aboutNoPayment = ((): boolean => {
    const end = context.titleEnd ?? 0; const title = source.slice(context.ownEnd ?? 0, end);
    return !!context.app && !!end && end <= amount.start && tellsNoPayment(title) && !context.brand?.(title.trim()) && tradesOf(title).every((trade) => /^(?:other|utilities|telecom|rent)$/.test(trade)) && !marks.some((mark) => mark.start >= end && 'dcZKY'.includes(mark.meaning));
  })();
  // "Card activity" over "Payment $100.00": as likely what was paid off the card as a purchase with it, and no shop is named.
  const billOfCard = card && CARD_BILL_NEWS.test(source);
  let shape = false;
  // "Płatność kartą 450,00 zł w ZARA. Możesz ją rozłożyć na raty": the line is plain without the offer behind it.
  // …and without what the bank gives back for it: "Kartenzahlung über 4,20 €. Du hast 0,04 € Saveback erhalten".
  const rewarded = (index: number): boolean => placed.some((item) => item.clause === index && item.role === CASHBACK) && placed.every((item) => item.clause !== index || item.role === CASHBACK);
  const offer = clauses.find((clause, index) => index > at && (SPLIT_OFFER.test(source.slice(clause.start, clause.end)) || rewarded(index)));
  const plainLine = !!context.app && single && !blocked && !sums.size && isPlainLine(source, Math.max(lead, context.signatureEnd ?? 0), offer?.start ?? source.length, marks, placed, small);
  const headed = !marks.some((mark) => 'BAL'.includes(mark.meaning) && mark.start < amount.start);
  if (!credit && debit < 1.5 && opens && !blocked && single && headed && !toConfirm) { shape = true; debit = 2; }
  const businessNamed = (from: number): boolean => [...leftOver(source, Math.max(from, context.signatureEnd ?? 0), offer?.start ?? source.length, marks, placed).matchAll(/\p{Lu}[\p{L}\p{M}\d'’&.-]*(?:\s(?:\p{Lu}|\d)[\p{L}\p{M}\d'’&.-]*)*/gu)]
    .some((name) => !!context.brand?.(name[0]) || tradesOf(name[0]).length > 0);
  // "Paiement de 25,00 € de Jeanne Dupont", "Pagamento di 25,00 € da Marco Rossi": the word for a payment, the word for "from" and a
  // name that is no known shop. As often as not that is who paid the reader.
  // "You paid SARAH NGATA $45.00 from Everyday" names the reader's own pot there.
  const paidOut = marks.some((mark) => (mark.meaning === DEBIT_DONE || mark.meaning === 'o') && clauseOf(mark) === at && mark.end <= amount.start && heard(mark));
  const payer = !credit && debit > 0 && debit < 1 && !shape && !card && !tail && !paidOut && marks.some((mark) => mark.meaning === NEUTRAL && mark.end <= amount.start && heard(mark))
    ? marks.find((mark) => mark.meaning === 'g' && mark.start >= amount.end && mark.start <= amount.end + 2 && heard(mark) && named(mark)) : undefined;
  const payerName = payer ? /^\s*([^\d\n,.;:|(]{2,48})/u.exec(source.slice(payer.end))?.[1].trim() : undefined;
  if (payerName && shops.every((mark) => marks.some((other) => other.meaning === 'g' && other.start === mark.start)) && !context.brand?.(payerName) && !tradesOf(payerName).length) {
    credit = 2; debit = 0; guessed = true; why.push('from-name');
  }
  // "£450.00 from Aisha Rahman" over "OCT RENT": the whole title of a bank app's notice, and a person's name. Without a title of its own the
  // sum and any name in capitals are the whole message: "$35.00 from NORTH BRIDGE LLC", "20,00 € von Mila Brandt 🍕".
  const giver = context.app && !debit && !credit && first ? /^\s+\p{L}{1,4}\s+([^\d\n,.;:|(]{3,48}?)\s*(?:[\n:]|$)/u.exec(source.slice(amount.end, context.titleEnd && context.titleEnd > amount.end ? context.titleEnd : undefined)) : null;
  // "Flights" over "£35 from London" is an offer of the bank's travel desk: under a title of its own the name has two words at least.
  const fromPerson = !!giver && (!(context.titleEnd && context.titleEnd < amount.start && /[\p{L}\d]/u.test(source.slice(0, context.titleEnd))) || /\S\s+\S/u.test(giver[1].trim())) && marks.some((mark) => mark.meaning === 'g' && mark.start >= amount.end && mark.start <= amount.end + 2) &&
    isBareGiver(giver[1]) && !marks.some((mark) => mark.start > amount.end + 2 && mark.end <= amount.end + giver[0].length && 'NCBALXHFPDQRUu'.includes(mark.meaning)) &&
    (!!context.person?.(giver[1]) || !/[\p{L}\d]/u.test(source.slice(context.lead ?? 0, amount.start)));
  if (fromPerson) { credit = 3; noted = true; why.push('from-person'); }
  const record = !debit && !credit && !blocked && single && headed && !!(reading.balance || clock || day) ? recordOf(source, amount, reading.tail, Math.max(lead, context.titleEnd ?? 0)) : null;
  if (record) {
    // "C2C / 5,000.00 AMD / XXXX***1234 / FROM: …" says from whom; a record without a word for money in is of money spent.
    if (record === 'in') credit = 2; else debit = 2;
    why.push('record');
  }
  if (!debit && !credit) {
    // Nothing says which way. "To MARIA" and "from my card" is money out, "from MARIA" and "to account *1234" money in.
    const from = marks.filter((mark) => mark.meaning === 'g' && heard(mark)); const to = marks.filter((mark) => mark.meaning === 'o' && heard(mark));
    const fromMine = !FROM_NAMED_ACCOUNT.test(source) && (from.some((mark) => beside(mark) || DIGITS.test(rest(mark))) || FROM_CARD.test(source.slice(clauses[at].start, clauses[at].end)) || (reading.tail?.kind !== 'account' && !here(RECEIPT) && WITH_CARD.test(source.slice(clauses[at].start, clauses[at].end))));
    const fromName = from.find(named);
    // "Transfer of $50.00 to account ending 9876", "Перевод 1 000 ₽ на карту *9876": somebody else's as often as the reader's, unless "your" or a payer says so.
    const toMine = intoNumbered || to.some((mark) => { const word = beside(mark); return (DIGITS.test(rest(mark)) || (!!word && DIGITS.test(rest(word)))) && (!!fromName || (!!word && YOURS.test(source.slice(mark.end, word.end)))); });
    // "Prijenos na Ana Horvat": after a transfer "na" is "to"; after a purchase it is "at".
    const toName = to.some((mark) => named(mark) || BEHIND_NAME.test(source.slice(0, mark.end))) || (marks.some((mark) => mark.meaning === TRANSFER && heard(mark)) && shops.some((mark) => /^(?:na|на)$/iu.test(source.slice(mark.start, mark.end))));
    const transfer = marks.some((mark) => mark.meaning === TRANSFER && heard(mark));
    // "Your InstaPay transfer of PHP 500.00 to 0917…": whoever has that number got it. The digits that end an account are the reader's as often.
    const toNumber = transfer && !fromName && !here(INTO_YOURS) && to.some((mark) => /^\s{1,2}\+?\d(?:[\s()-]{0,2}\d){8,12}(?![\d*•]|[.,]\d)/u.test(source.slice(mark.end)));
    const moves = transfer || marks.some((mark) => (mark.meaning === NEUTRAL || mark.meaning === NEUTRAL_DONE) && heard(mark));
    debit += 1; guessed = true;
    // "perevod … so scheta *2211 na schet *3322. Komissiya 0.00": the fee is told to the one who pays.
    const paysFee = marks.some((mark) => mark.meaning === FEE && mark.start >= amount.end && !conditional.has(clauseOf(mark)));
    if (moves && (paysFee || !(fromMine && toMine && !toName))) {
      if (fromMine || toName || toNumber || sentOut) { debit += 1; guessed = false; }
      else if (toMine) { credit += 2; debit = 0; guessed = false; }
      // "Your payment of $25.00 for Nike went through", "Tu pago de $250 fue exitoso": what the reader paid.
      else if (yourPayment) { debit += 1; guessed = false; }
      // "You have successfully recharged 100.0 LE to the balance of 010…": airtime for a number.
      else if (RECHARGED_A_LINE.test(sentence)) { debit += 1; guessed = false; }
      // "Para gönderildi: 456,00 TL Ayşe Yılmaz": the sender's own app; money that came would say "hesabınıza".
      else if (context.app && !fromName && !here(INTO_YOURS) && marks.some((mark) => mark.meaning === SENDING && over(mark, NEUTRAL_DONE) && clauseOf(mark) === at && heard(mark))) { debit += 1; guessed = false; }
      // "Перевод 500 ₽ Ивану И.", "Перевод. Счет RUB. 500 RUB. Иван И.": money that came is "поступление", "пополнение" or "от …".
      else if (!fromName && !here(INTO_YOURS) && !here(CREDIT_NOUN) && marks.some((mark) => mark.meaning === SENDING && /^(?:перевод|perevod)$/iu.test(source.slice(mark.start, mark.end)) &&
        (clauseOf(mark) === at || !/[\p{L}\d]/u.test(source.slice(lead, mark.start))) && heard(mark))) { debit += 1; guessed = false; }
      // "Платеж. Счет RUB. 370 RUB. Связь. Баланс 947.69 RUB", "Операция выполнена. Платеж Yota. Сумма 110.00 руб.": the same word again.
      else if (!fromName && !here(INTO_YOURS) && !marks.some((mark) => (CREDIT_NOUN + CREDIT_DONE + RECEIPT + INCOMING).includes(mark.meaning) && heard(mark)) && marks.some((mark) => mark.meaning === NEUTRAL && /^(?:плат[её]ж|плат[іи]ж|оплата)$/iu.test(source.slice(mark.start, mark.end)) && heard(mark)) &&
        (!!reading.balance || marks.some((mark) => mark.meaning === NEUTRAL_DONE && heard(mark)))) { debit += 1; guessed = false; }
      // "de", "von" and "di" are "of" as often as "from", and a card alert's "from" is the shop: then it is a question.
      else if (!transfer && shops.length && (anchoredBy || marks.some((mark) => mark.meaning === NEUTRAL_DONE && heard(mark)))) { debit += 1; guessed = false; }
      // "Payment: Lidl, £12.40", "Lidl ödemesi: 249,00 TL": a payment, a shop and the sum, and nothing else in the bank's own notice. A
      // person's name there may be who paid.
      else if (plainLine && !fromName && !here(INTO_YOURS) && !here(CREDIT_NOUN) && marks.some((mark) => mark.meaning === NEUTRAL && clauseOf(mark) === at && heard(mark) && PAYMENT_NAMED.test(source.slice(mark.start, mark.end))) &&
        businessNamed(lead)) { debit += 1; guessed = false; }
      // "Betaling godkjent: 45,60 kr REMA 1000", "Zahlung erfolgreich": told of what the reader pays, never of what comes in.
      // "Payment of $1,286.58 posted … for credit card 1950" pays the card's bill: by text it takes a shop or a purchase word.
      else if (!fromName && (context.app || (tail && (shops.length > 0 || here(PURCHASE)))) && !PAYS_CARD.test(sentence) && (here(APPROVED) || here(FINISHED)) &&
        // "Plaćanje odobreno" is one phrase with the noun in it; a word that only lets something through names no payment.
        marks.some((mark) => (NEUTRAL + DEBIT_NOUN + PURCHASE).includes(mark.meaning) && !marks.some((other) => (APPROVED + FINISHED).includes(other.meaning) && other.start === mark.start && other.end === mark.end) && clauseOf(mark) === at && heard(mark))) { debit += 1; guessed = false; }
      else if (fromName && (transfer || !card)) { credit += 2; debit = 0; guessed = /^(?:de|di|da|do|du|des|del|della|von|van|av|af)$/i.test(source.slice(fromName.start, fromName.end)); }
    }
    // One amount, one card, no other word: a card line. A payment word needs the shop beside it.
    // "Tarjeta 3169 RD$1,437.00 LA SIRENA 12/10/2026 09:58 AM Aprobada": a card, one amount, the minute, "approved". A shop may be called POPULAR DISCOUNTS.
    const letThrough = guessed && reading.tail?.kind === 'card' && clock && day && single && headed && here(APPROVED) && !transfer && !fromName && !PAYS_CARD.test(sentence) &&
      !marks.some((mark) => 'DSOFQXHWTY'.includes(mark.meaning) || (mark.meaning === PROMO && /\p{Ll}/u.test(source.slice(mark.start, mark.end))));
    // "QAZAQ OIL 29, 12 000,00 KZT, Apple Pay, карта *6604. Одобрено": the only word is that it was let through.
    const onlyLet = !transfer && marks.every((mark) => (mark.meaning !== NEUTRAL && mark.meaning !== NEUTRAL_DONE) || !heard(mark) || over(mark, APPROVED));
    // "OPERATION CARTE 35.000 XAF NORTHSHOP 02/04/26 14:09 CARTE 4821": the card's digits with the day and the minute say as much as what is left.
    shape = letThrough || (guessed && !blocked && single && headed && !toConfirm && !ticketFilled && !billOfCard && ((card && (tail || (shops.length > 0 && (clock || day))) && (!moves || (onlyLet && tail) || (!transfer && (shops.length > 0 || (tail && (!!reading.balance || (clock && day))))))) || opens || (plainLine && !transfer && !fromName && (card || shops.length > 0) && !(context.titleEnd && NO_BANK_CARD.test(source.slice(0, context.titleEnd))))));
    if (shape) { debit = 2; credit = 0; why.push('line'); }
  }
  if (ticketFilled && debit < 2) debit = 0;
  const most = Math.max(debit, credit);
  reading.direction = most >= 0.5 && Math.min(debit, credit) <= most * 0.45 ? (debit > credit ? 'debit' : 'credit') : 'unknown';
  why.push(`side:${debit.toFixed(1)}/${credit.toFixed(1)}`);

  /* what kind */
  // "… paiement de 43930 XAF a ELECTRA a ete effectue …, Commission: - FCFA": an empty field says nothing of the payment.
  const fees = marks.filter((mark) => mark.meaning === FEE && !NO_FEE.test(source.slice(mark.end)) && !FEE_WITHIN.test(source.slice(0, mark.start)));
  const ofFee = (nearby: boolean): boolean => fees.some((mark) => heard(mark) && (!nearby || clauseOf(mark) === at));
  // "AED 250.00 was debited … Your cashback was credited.": a later sentence about money going the other way names another kind.
  // "Rs.299 paid to JIO … Get 5% back when you make a credit card bill payment": so does what is on offer.
  const offered = (mark: WorldMark): boolean => mark.meaning === CARD_PAYMENT && isLater(mark, clauseOf(mark)) && ON_OFFER.test(source.slice(clauses[clauseOf(mark)].start, mark.start));
  const saidAlike = (meaning: Meaning): boolean => marks.some((mark) => mark.meaning === meaning && heard(mark) && !offered(mark) && !(SIDE[meaning] && reading.direction !== 'unknown' && SIDE[meaning] !== reading.direction && isLater(mark, clauseOf(mark))));
  reading.family = (repaid || loanPaid) && !here(CARD) ? 'loan' : paysCard ? 'card-payment' : FAMILIES.find(([meaning]) => meaning === FEE ? ofFee(true) && here(FEE) : here(meaning))?.[1] ?? FAMILIES.find(([meaning]) => meaning === FEE ? ofFee(false) && said(FEE) : saidAlike(meaning))?.[1] ?? (shape ? 'purchase' : 'unknown');
  // "You've paid back £32.00" alone may as well be a loan; with somebody's name in it, it is money sent to them.
  if (handedOver && (reading.family === 'refund' || (reading.family === 'unknown' && !marks.some((mark) => mark.meaning === DUE) && namesSomebody(`${above.trim()} ${marked}`)))) reading.family = 'transfer';
  // "payroll: ¤ WPS credit posted to A/C": the word some banks use for a refund is here the plain word for money that came.
  const plainCredit = (mark: WorldMark): boolean => !isUndone(source.slice(mark.start, mark.end)) && marks.some((other) => other.meaning === CREDIT_DONE && other.start === mark.start && other.end === mark.end);
  if (reading.family === 'refund' && here(SALARY) && marks.every((mark) => mark.meaning !== REFUND || !heard(mark) || plainCredit(mark))) reading.family = 'salary';
  if (airtime || byNumber || boughtTime) reading.family = power ? 'utility' : 'topup';
  if (record && reading.family === 'unknown') reading.family = record === 'card' && !/(?<![\p{L}\d])(?:c2c|p2p|card2card|a2a|a2c)(?![\p{L}\d])/iu.test(source) ? 'purchase' : 'transfer';
  // "Monthly fees payment of ¤ to SUNRISE ACADEMY": what a named somebody asks for is bought there.
  // "debited from HDFC Bank XX2211 … Info: AMB CHRG": the bank that keeps the reader's account was not paid.
  const ownBank = (mark: WorldMark): boolean => !!reading.tail && mark.end < reading.tail.start && /^\s[\p{L}\p{M}&.'’ -]{1,40}[*xX•.·-]*$/u.test(source.slice(mark.end, reading.tail.start)) &&
    !marks.some((other) => other.start >= mark.end && other.start < reading.tail!.start && !'mgoe'.includes(other.meaning));
  const feeItself = (mark: WorldMark): boolean => ownBank(mark) || fees.some((fee) => fee.start >= mark.end && fee.start - mark.end <= 24 && BANKS_CHARGE.test(source.slice(fee.start, fee.end)) && /^[\s:：\p{Lu}\d./-]*$/u.test(source.slice(mark.end, fee.start)));
  // "Gastaste ¤ en NORTHSHOP desde tu Nómina *1234", "Ai cheltuit ¤ la NORTHSHOP din contul de salariu": the account wages come to paid at a shop.
  if (reading.family === 'salary' && reading.direction === 'debit' && here(PURCHASE) && shops.length) reading.family = 'purchase';
  if (reading.family === 'fee' && reading.direction === 'debit' && marks.some((mark) => (mark.meaning === 'o' || mark.meaning === 'm') && heard(mark) && named(mark) && !feeItself(mark) && !fees.some((fee) => fee.start <= mark.start && fee.end >= mark.end))) reading.family = 'purchase';
  // "Rs.15.00 Debited … [CHRGS-SMS]": in the bank's own shorthand, wherever it stands.
  if (reading.family === 'unknown' && reading.direction === 'debit' && fees.some((fee) => BANKS_CHARGE.test(source.slice(fee.start, fee.end)))) reading.family = 'fee';
  if (chosen.role === FEE) reading.family = 'fee';
  // "IRIS Online Payments: Η μεταφορά 90,00€ προς …", "KES 640.00 sent to … Cost KES 12.00": beside a word for
  // sending money, "payment" and "transaction" name no purchase.
  if (reading.family === 'purchase' && reading.direction === 'debit' && marks.some((mark) => mark.meaning === SENDING && clauseOf(mark) === at && heard(mark)) &&
    !marks.some((mark) => mark.meaning === PURCHASE && heard(mark) && !over(mark, FEE) && !ANY_PAYMENT.test(source.slice(mark.start, mark.end)))) reading.family = 'transfer';
  // "din contul ...8862 in contul ...4406": from one account's digits to another's.
  const numbered = (meaning: Meaning): boolean => marks.some((mark) => { if (mark.meaning !== meaning || !heard(mark)) return false; const word = beside(mark); return DIGITS.test(rest(mark)) || (!!word && DIGITS.test(rest(word))); });
  if (reading.family === 'unknown' && (fromYou || passedOn || (numbered('g') && numbered('o')))) reading.family = 'transfer';
  if (fromPerson && reading.family === 'unknown') reading.family = 'transfer';
  // "Kifurushi cha AZAM TV kimehuishwa": the bundle that was renewed is the television's, and no talk time.
  if (reading.family === 'topup' && reading.direction === 'debit' && !airtime && marks.some((mark) => mark.meaning === SUBSCRIPTION && heard(mark) && RENEWED.test(source.slice(mark.start, mark.end)))) reading.family = 'recurring-payment';
  // "QR kod arkaly Çörek Öýi satyjysynyň hasabyna 26 manat geçirildi": money to a seller buys something.
  if (reading.family === 'transfer' && reading.direction === 'debit' && !passedOn && SELLER.test(sentence)) reading.family = 'purchase';
  // "Ivi жазылуусу узартылды ¦ Айлык акысы 299 сом … чыгарылды": the word for "monthly" also means wages, and nobody pays out his own.
  if (reading.direction === 'debit' && !airtime && (reading.family === 'salary' || reading.family === 'unknown' || reading.family === 'transfer') && marks.some((mark) => mark.meaning === SUBSCRIPTION && mark.end <= (context.titleEnd ?? 0)) && RENEWED.test(source.slice(0, context.titleEnd))) reading.family = 'recurring-payment';
  if (sentToReader && (reading.family === 'unknown' || reading.family === 'purchase' || reading.family === 'utility')) reading.family = 'transfer';
  // "Your regular payment was received: 99 TL was taken from your card" is the subscription, not the card's bill.
  if (ownCard) reading.family = 'purchase';
  else if (receipt && !(card && drawn)) reading.family = repaid && !here(CARD) ? 'loan' : card ? 'card-payment' : 'utility';
  // "Pago recibido / Ha recibido un pago de Bs. 64,00 del celular 0900***0000": who received it is the reader, and no bank.
  else if (reading.family === 'card-payment' && !paysCard && !marks.some((mark) => mark.meaning === CARD) && reading.direction === 'credit' && (YOU_GOT_A_PAYMENT.test(sentence) || here(INTO_YOURS))) reading.family = 'transfer';
  // "ECG has received your payment of GHS 200.00 for meter 010***7731": a bill, though a bank thanks for the card's in the same words.
  else if (reading.family === 'card-payment' && ((!card && METERED.test(sentence)) || METER_NUMBER.test(sentence))) reading.family = 'utility';
  reading.receipt = !!receipt && !card;
  if (reading.direction === 'credit' && (reading.family === 'unknown' || reading.family === 'purchase') && (gaveBack || REVERSE_HEADING.test(source) || (reading.family === 'purchase' && (!!behind || said(REFUND))))) reading.family = 'refund';
  // "זיכוי ¦ Blue Door Books ₪24.90": Hebrew has one word for a credit and for what a shop gives back.
  if (reading.direction === 'credit' && (reading.family === 'unknown' || reading.family === 'transfer') && !here(ACCOUNT) && !here(INTO_YOURS) && marks.some((mark) => mark.meaning === CREDIT_NOUN && clauseOf(mark) === at && /^זיכוי$/u.test(source.slice(mark.start, mark.end))) && businessNamed(context.ownEnd ?? 0)) reading.family = 'refund';
  // "Received from A/C ***472 Fee: 0.00": the fee beside money in is not what it was.
  if ((reading.family === 'cash-withdrawal' || (reading.family === 'fee' && chosen.role !== FEE)) && reading.direction === 'credit') reading.family = 'transfer';
  // "Payroll deposit of $1,875.00 to JOHN SMITH", "Wages R2,450.00 paid into acc *2291": the one who pays wages reads the same words.
  // What is left on the account is told to its owner only.
  const wages = reading.family === 'salary' || (reading.family === 'transfer' && reading.direction !== 'debit' && !!said(SALARY));
  // "الى:MARIA CRUZ", "an Marta Berg", "Elif Kaya hesabına": somebody with a name gets them. "to ANIL KUMAR a/c XX1234" may be the reader.
  const behindBoth = wages ? marks.map((mark) => (mark.meaning === 'o' && heard(mark) ? BEHIND_BOTH_NAMES.exec(source.slice(0, mark.end))?.[1] : undefined)).find((name) => !!name && !KIND_OF_ACCOUNT.test(name)) : undefined;
  const toEarner = wages && !here(INTO_YOURS) && !sentToReader && (!!behindBoth || marks.some((mark) => mark.meaning === 'o' && heard(mark) && named(mark) && !NAME_THEN_DIGITS.test(source.slice(mark.end, mark.end + 90))));
  const earner = toEarner && !reading.balance;
  // …and "gönderildi", "sent", "Перевод … Марте Б." are what the one who paid them reads.
  const sentThem = (earner && marks.some((mark) => (mark.meaning === SENDING || mark.meaning === OUTGOING) && clauseOf(mark) === at && heard(mark) && (over(mark, NEUTRAL_DONE) || over(mark, DEBIT_DONE)))) ||
    (wages && !here(INTO_YOURS) && !here(INCOMING) && here(TRANSFER) && TO_AN_INITIAL.test(source.slice(amount.end)));
  const ahead = source.slice(0, clauses[at].end);
  const wagesCame = [CREDIT_DONE, INCOMING, DEPOSIT].some((meaning) => !!said(meaning as Meaning)) || (numbered('o') && !numbered('g')) || ADDED_IN_ARABIC.test(ahead);
  const paysWages = wages && !here(INTO_YOURS) && ((reading.family === 'salary' && (PAYS_WAGES.test(sentence) || OUT_OF_YOUR_ACCOUNT.test(sentence))) || TO_STAFF.test(ahead) || (STAFF_WAGES.test(ahead) && !wagesCame) || sentThem ||
    (numbered('g') && !numbered('o') && (toEarner || (reading.family === 'salary' && marks.some((mark) => mark.meaning === DEBIT_DONE && clauseOf(mark) === at && heard(mark))))));
  if (paysWages) { reading.direction = 'debit'; reading.family = 'transfer'; why.push('pays-wages'); }
  // The money left that account: no wages came, whatever another grammar takes the word for.
  else if (reading.direction === 'debit' && FROM_THE_WAGES_ACCOUNT.test(ahead)) why.push('pays-wages');
  // "Maaş ödemeniz yapıldı", "تم تحويل راتبك": your salary, told in one phrase, is not what an employer reads.
  else if (reading.family === 'salary' && reading.direction === 'credit' && !here(INTO_YOURS) && !reading.balance &&
    ((closest && over(closest, NEUTRAL) && !(closest.meaning === CREDIT_DONE && (over(closest, SALARY) || over(closest, CREDIT_NOUN)))) || (!reading.tail && marks.some((mark) => mark.meaning === 'o' && heard(mark) && named(mark))) || earner)) { reading.direction = 'unknown'; if (earner) why.push('earner'); }
  const inArabic = reading.direction === 'credit' && !here(INTO_YOURS) && !reading.balance ? ARABIC_HOLDER.exec(sentence)?.[1] : undefined;
  // "في حساب هبة علي": a father's name behind the first one tells a person as well.
  const byName = inArabic && (context.person?.(inArabic) || inArabic.split(/\s+/).slice(1).some((word) => context.person?.(word))) ? inArabic : undefined;
  // "στον λογαριασμό" is "into your account" where nobody is named behind it.
  const yoursBut = (told: RegExpExecArray): boolean => marks.some((mark) => mark.meaning === INTO_YOURS && clauseOf(mark) === at && heard(mark) &&
    (mark.end <= clauses[at].start + told.index || mark.start >= clauses[at].start + told.index + told[0].length));
  const placed1 = reading.direction === 'credit' && !reading.balance ? [SOMEBODYS_ACCOUNT, HOLDERS_ACCOUNT, IN_THE_GENITIVE].map((shape) => shape.exec(sentence)).find((told) => told && !yoursBut(told)) : null;
  const holder = placed1 ? placed1[1] ?? placed1[2] : reading.direction === 'credit' && !here(INTO_YOURS) && !reading.balance ? byName ?? creditedPerson : undefined;
  if ((holder && !KIND_OF_ACCOUNT.test(holder)) || (payingBank && itWrote === null) || eitherSide) { reading.direction = 'unknown'; why.push('somebodys-account'); }
  // "AED 500.00 has been credited to your credit card ending 2443", nobody named and no word of a refund: it pays off what the card owes.
  if (reading.direction === 'credit' && (reading.family === 'unknown' || reading.family === 'transfer') && CREDIT_CARD.test(sentence) && !shops.length &&
    !marks.some((mark) => mark.meaning === 'g' && heard(mark) && named(mark))) reading.family = 'card-payment';
  // "Card debt repaid 2600": seen from the card it is money in, from the account money out, and the words do not say.
  if (reading.family === 'card-payment' && guessed) reading.direction = 'unknown';
  // "Mouvement sur ton compte 1234 : 12,40 €", "Операция на счёте 1234: 249 ₽": something moved on the account, and nothing says which way. Nor
  // does a person's name behind the sum: it may be the one who sent it.
  if (reading.direction === 'debit' && !shape && !noted && !credit && debit <= 2 && amount.sign === 0 && !card && reading.tail?.kind !== 'card' && !here(PURCHASE) && marks.some((mark) => mark.meaning === ACCOUNT && clauseOf(mark) === at) &&
    marks.every((mark) => clauseOf(mark) !== at || !heard(mark) || !('ji'.includes(mark.meaning) || SIDE[mark.meaning] || ('go'.includes(mark.meaning) && named(mark))) || namesAMovement(source.slice(mark.start, mark.end))) &&
    marks.some((mark) => clauseOf(mark) === at && (NEUTRAL + DEBIT_NOUN).includes(mark.meaning) && namesAMovement(source.slice(mark.start, mark.end)))) {
    // "Nouvelle", "Neuer" in front of the word for a movement name nobody.
    const from = Math.max(clauses[at].start, lead); const past = Math.max(from, ...marks.filter((mark) => clauseOf(mark) === at && mark.end <= amount.start && heard(mark)).map((mark) => mark.end));
    const others = [...leftOver(source, from, clauses[at].end, marks, placed).matchAll(/\p{L}[\p{L}\p{M}'’.&-]*/gu)]
      .filter((word) => !small(word[0]) && (from + word.index >= past ? !/^\p{Ll}/u.test(word[0]) : /^\p{Lu}{3}/u.test(word[0]))).map((word) => word[0]).join(' ');
    if (!others || (/\s/.test(others) && !!context.person?.(others) && !context.brand?.(others))) { reading.direction = 'unknown'; why.push('moved'); }
  }

  /* whether it happened */
  // The bank's own app: "5,600원 결제 / 컴포즈커피 역삼점 | 토스뱅크 체크카드", one amount, a payment word beside it, a shop and a card.
  // …and a line that holds nothing but the name of the movement, the money, the shop: "Prélèvement de 45,60 € par EDF", "Wpływ na konto: 100,00 PLN od …".
  // "Пополнение: 64 000 ₸" over "С чужой карты": the line of the money says what it is, the one below where it came from.
  const lineFrom = Math.max(source.lastIndexOf('\n', amount.start) + 1, lead, context.titleEnd ?? 0, context.signatureEnd ?? 0, context.ownEnd ?? 0); const lineEnd = source.indexOf('\n', amount.end);
  const ownLine = !!context.app && single && !blocked && !sums.size && lineEnd > 0 && lineFrom < amount.start && !/[\p{L}\d]/u.test(source.slice(amount.end, lineEnd)) &&
    /^\s*\p{L}[\p{L}\p{M} '’-]{2,40}\s?[:：]?\s*$/u.test(source.slice(lineFrom, amount.start)) && isPlainLine(source, lineFrom, lineEnd, marks, placed, small);
  // "Kortköp" over "NORTHSHOP" and "124,00 kr" in a line of its own: where nothing else is told, every word is about the one sum.
  const inLine = (meaning: Meaning): boolean => here(meaning) || (plainLine && !!said(meaning));
  // "Blue Door Books subscription: £12.40": whoever the reader is subscribed to was paid. A bill may still be open, and a price is told by the month.
  const subscribed = plainLine && !toConfirm && !!said(SUBSCRIPTION) && !BY_THE_MONTH.test(source) &&
    // …named in the line or above it: "Blue Door Books" over "Subscription £12.40". Every word of a heading begins with a capital there.
    [...leftOver(source, Math.max(context.ownEnd ?? 0, context.signatureEnd ?? 0), offer?.start ?? source.length, marks, placed).matchAll(/[\p{L}\p{M}][\p{L}\p{M}'’&.-]*/gu)]
      .some((word, at, all) => /^(?:\p{Lu}[\p{L}\p{M}]|\p{Lo}[\p{Lo}\p{M}]|\p{Script=Georgian}{2})/u.test(word[0]) && (!small(word[0]) || (!ALSO_A_WORD.test(word[0]) && !!context.brand?.(word[0]))) && !all.some((other) => /^(?!\p{Script=Georgian})\p{Ll}/u.test(other[0]) && !small(other[0])));
  // "Your late fee was cut by $12.40": made smaller, and not taken.
  const lessened = chosen.role === FEE && LESSENED.test(sentence);
  const appLine = !!context.app && single && !blocked && headed && !toConfirm && !lessened && !billOfCard && ((card && (here(PURCHASE) || here(DEBIT_NOUN))) || subscribed ||
    ((plainLine || ownLine) && ([...'phsqra'].some((meaning) => inLine(meaning)) || inLine(DEBIT_NOUN) || (chosen.role === FEE && !WITHOUT.test(sentence)) || ((inLine(BILL) || inLine(SUBSCRIPTION)) && DIRECT_DEBIT.test(plainLine ? source : sentence)) ||
      // "Zahlung an Migros: CHF 12.50": to a name, or from one.
      (!guessed && reading.direction !== 'unknown' && (inLine(NEUTRAL) || inLine(TRANSFER))))));
  // "Bancolombia: Compra por $45.900 en FALABELLA diferida a 6 cuotas": the bank signs one plain purchase at a shop.
  const bankSays = single && !blocked && !guessed && shops.length > 0 && (here(PURCHASE) || here(DEBIT_NOUN)) && !!context.signed?.();
  // "Gasto internacional de US$ 42,00 em BLUE DOOR BOOKS, convertido para R$ 236,15": what a shop abroad took, already in the reader's own money.
  // "Spesa all'estero: CHF 36.00 pari a 38,20 EUR, LIBRERIA CERESIO", "Nosto Otto-automaatista: 60 €, Kuopion tori": the shop or the place
  // behind a comma, without a word before it. `nameTail` is where it begins.
  const behindName = (from: number): number => { const name = NAME_BEHIND_COMMA.exec(source.slice(from, clauses[at].end)); return name ? from + name[1].length : 0; };
  const nameTail = Math.max(behindName(amount.end), reading.foreign ? behindName(reading.foreign.end) : 0);
  // "רכישה בחו\"ל: PRIMARK ROMA, 148.20 EUR, סכום החיוב 563.20 ₪": the shop behind the heading, before both sums.
  // "海外でのお取引：CAFE BRUMEVAL PARIS EUR 26.50（円換算額4,312円）", "해외사용 USD 15.60(21,480원) SHAKE SHACK MAPLEWICK 12/07".
  const nameBehind = !!reading.foreign && (nameTail > 0 || /：\s?(?=\p{Lu})[^：\n¥￥]{3,40}?\s$/u.test(source.slice(clauses[at].start, Math.min(amount.start, reading.foreign.start))) ||
    // "(PHP 812.50), FAMILYMART YUNQIAO.", "ekivale ba $18.25, CIRCLE K", "(128,400 ကျပ်နှင့် ညီမျှ) LOTUS'S".
    /^(?:[^\p{Lu}\p{Ll}\d\n.,)）]{0,16}[)）]|\s?,)\s?,?\s?(?=\p{Lu}[\p{L}\d&'’.*-])[\p{Lu}\d&'’.* -]{3,40}/u.test(source.slice(Math.max(amount.end, reading.foreign.end), clauses[at].end)) || /[:：]\s+(?=\p{Lu}[\p{L}\d])[^:：\n]{2,40}[,;|]\s*$/u.test(source.slice(clauses[at].start, Math.min(amount.start, reading.foreign.start))));
  const converted = !guessed && !blocked && !!reading.foreign && (shops.length > 0 || nameBehind) && (here(PURCHASE) || here(DEBIT_NOUN));
  // "Crédito em conta: R$ 2.300,00, remetente CONDOMINIO SOLAR": money in, and who sent it.
  const paidInBy = single && !blocked && reading.direction === 'credit' && here(CREDIT_NOUN) && marks.some((mark) => mark.meaning === 'g' && heard(mark) && named(mark));
  // "Coffee Lab" over "GEL 4.10 with Blue Card": a phone's wallet shows the shop, and opens with the only sum once the phone was held to the till.
  const tapped = !!context.wallet && single && !blocked && !credit && !!context.titleEnd && context.titleEnd <= amount.start && !/[\p{L}\d]/u.test(source.slice(context.titleEnd, amount.start));
  // "My Visa Card" over "NORTHSHOP CAD 12.40": the same wallet with the card above, and the shop in front of the sum.
  const tappedBelow = !!context.wallet && single && !blocked && !credit && !!context.titleEnd && context.titleEnd < amount.start && marks.some((mark) => mark.meaning === CARD && mark.end <= context.titleEnd!) &&
    !NO_BANK_CARD.test(source.slice(0, context.titleEnd)) && !/[\p{L}\d]/u.test(source.slice(amount.end)) && /^[^\n.!?:;]{2,60}$/u.test(source.slice(context.titleEnd, amount.start).trim()) &&
    !marks.some((mark) => mark.start >= context.titleEnd! && 'dchirsktfauLBASDPFHXQOWJ'.includes(mark.meaning));
  const anchored = tail || clock || day || !!reading.balance || amount.sign !== 0 || appLine || bankSays || converted || paidInBy || tapped || tappedBelow || !!record;
  // "Card xx2809: USD 39.00 at BOOKING.COM. Avl limit …": no verb, but the shape of a booked card line.
  const bare = guessed && !marks.some((mark) => 'DSPOFQT'.includes(mark.meaning) || ('BAL'.includes(mark.meaning) && mark.start < amount.start)) && placed.some((item) => item.role !== '' && 'BAL'.includes(item.role));
  const ledgerLine = shape || (bare && tail && marks.some((mark) => mark.meaning === 'm' && heard(mark)));
  const reports = (mark: WorldMark): boolean => mark.meaning === DEBIT_DONE || mark.meaning === CREDIT_DONE || mark.meaning === NEUTRAL_DONE || mark.meaning === RECEIPT;
  const done = !!ledgerSide || noted || gaveBack || youSent || sentToReader || reachedThem || topped || loaded || cardUsed || arrived || marks.some((mark) => reports(mark) && heard(mark) && !(forPurchase && mark.meaning === DEBIT_DONE && firstPaid(mark)));
  const firm = !!column || noted || gaveBack || youSent || sentToReader || reachedThem || topped || loaded || cardUsed || arrived || marks.some((mark) => reports(mark) && clauseOf(mark) === at && heard(mark));
  // "You approved a payment of £24.90 to Northshop. It will be taken on 20 Oct.": somebody said yes to it, and another sentence tells when it is made. A
  // purchase in a shop is another matter: "Compra de R$ 24,90 aprovada em LOJA NORTE. O valor será cobrado na próxima fatura".
  const agreedOnly = firm && reading.direction !== 'credit' && !column && !noted && !gaveBack && !youSent && !sentToReader && !reachedThem && !topped && !loaded && !cardUsed && !arrived &&
    // "आपने … को ₹249 के भुगतान को मंज़ूरी दी": a language without a word in front of the payee, and no shop where it was paid.
    (marks.some((mark) => mark.meaning === 'o' && clauseOf(mark) === at && heard(mark)) || (!marks.some((mark) => mark.meaning === PURCHASE && clauseOf(mark) === at && heard(mark) && !PAYMENT_ALONE.test(source.slice(mark.start, mark.end))) && !reading.tail &&
      !marks.some((mark) => mark.meaning === 'm' && clauseOf(mark) === at && heard(mark) && !over(mark, 'g') && !/^(?:[àa]s?|aos?)$/iu.test(source.slice(mark.start, mark.end))))) &&
    marks.every((mark) => !reports(mark) || clauseOf(mark) !== at || !heard(mark) || over(mark, APPROVED) || (mark.meaning === NEUTRAL_DONE && [OWN_NOUN, PAYMENT_ALONE].some((noun) => noun.test(source.slice(mark.start, mark.end))))) &&
    // "Платёж … принят. Списано с карты. Следующий платёж …": another sentence says that the money has left.
    !marks.some((mark) => mark.meaning === DEBIT_DONE && heard(mark) && !over(mark, FUTURE));
  // "Rate your purchase of $45.00 at Nike", "Facture EDF de 45,60 €": a payment is named, and nothing says it was made.
  // A balance, the card's digits, a day, a time or a reference make it the bank's own record, whatever other words it uses.
  const cited = marks.some((mark) => mark.meaning === REFERENCE && /^[\s:.#-]{0,4}(?=[A-Z\d-]*\d)[A-Z\d-]{6,}/.test(source.slice(mark.end, mark.end + 24)));
  const loose = !done && amount.sign === 0 && !anchoredBy && !cited;
  // "Your payment of $12.50 to Jane Doe expired": whose payment it is was said, not that it was made.
  const onlyNamed = done && !ledgerSide && !noted && !gaveBack && !youSent && !sentToReader && !reachedThem && !topped && !cardUsed && !arrived &&
    marks.every((mark) => !reports(mark) || !heard(mark) || (mark.meaning === NEUTRAL_DONE && OWN_NOUN.test(source.slice(mark.start, mark.end))));
  // The card's digits, a day or what is left do not say that the payment was made: "We've stopped a payment of £45.60 … from your account *1234",
  // "Direct Debit £45.60 VODAFONE returned on 12/10. Account ending 1234", "Malipo … yameshindikana. Salio lako ni TSh 12,000".
  const unproven = (!done || onlyNamed) && amount.sign === 0 && !context.wallet;
  // The card, the time and what is left, all three, are the bank's own record of it: "VISA6168 13.12.17 14:18 выдача 5000р ATM 861320 Баланс: 97682.45р".
  // …and so is the card, the shop and what is left: "Вкусный обед в DODO PIZZA 1 034 ₽ — В запасе: 1 121,07 ₽ Счёт карты МИР •• 1238".
  // Any two of them will do: "Pag. carta MASTERCARD ***2211 di 12,40 EUR del 11-10-26 …", "Balance: GHS 120.00. Transaction Id: 00000123456".
  const recorded = [tail, clock || day, !!reading.balance, cited].filter(Boolean).length > 1;
  const strange = unproven && !recorded ? strangeWord(source, Math.max(clauses[at].start, lead, context.ownEnd ?? 0, context.signatureEnd ?? 0), nameTail || clauses[at].end, marks, placed, small) : null;
  // "Your payment of ¤ at AMAZON on card XX1234 was flibbered on 12-10-26": however much of a record it is, what was done with the payment is
  // told in a word nobody explained.
  const deed = !unproven || !recorded ? null : [...source.slice(amount.end, clauses[at].end).matchAll(HELPING)].map((told) => ({ word: told[1], start: amount.end + told.index + told[0].length - told[1].length }))
    .find(({ word, start }) => !small(word) && !marks.some((mark) => mark.start < start + word.length && mark.end > start))?.word ?? null;
  // "Paiement de 45,60 € chez FNAC. Il sera débité sous 2 jours": the purchase is told; when the account pays comes behind it.
  // "Compra de 24,90 € en ZARA. Se cobrará en tu próxima liquidación", in whatever language: a sentence of its own, without a sum or a condition. A plain
  // payment, which may be a bill, needs the card beside it, or no day behind it.
  const laterOnes = marks.filter((mark) => mark.meaning === FUTURE && heard(mark));
  const whenPaid = (mark: WorldMark): boolean => { const own = clauses[clauseOf(mark)]; return clauseOf(mark) !== at && mark.start > amount.end && !holdsFigure(clauseOf(mark)) && !conditional.has(clauseOf(mark)) &&
    (here(PURCHASE) || !!reading.tail || !daysIn(asciiDigits(source.slice(own.start, own.end))).length) &&
    !marks.some((other) => clauseOf(other) === clauseOf(mark) && 'XHOQPrcI'.includes(other.meaning) && !over(other, FUTURE)); };
  const bought = !guessed && reading.direction === 'debit' && (here(PURCHASE) || here(DEBIT_NOUN) || here(NEUTRAL)) && marks.some((mark) => mark.meaning === 'm' && clauseOf(mark) === at && heard(mark) && !over(mark, 'og')) &&
    !([BILL, SUBSCRIPTION, LOAN, TRANSFER, DUE, TOPUP] as Meaning[]).some((meaning) => here(meaning));
  const settles = !firm && (SETTLES_LATER.test(source.slice(amount.end)) || (bought && laterOnes.length > 0 && laterOnes.every(whenPaid)));
  const owedYet = loose && reading.family === 'utility' && !DIRECT_DEBIT.test(sentence) && !here(DEBIT_NOUN);
  // …but "Compra … con tu tarjeta *8855 en 3 cuotas" was bought today with that card.
  const later = loose && PAID_LATER.test(sentence);
  // "$20.00 added to your transit card": a phone's wallet tells of taps and of money a shop gave back, never of income. Only
  // India's Google Pay also carries money between people: "Ramesh Kumar paid you ₹250.00".
  // "… bei REWE belastet. Die Buchung wurde wieder aufgehoben", "Köpet ångrat" over "Du betalade 456,00 kr": another sentence, or the title,
  // tells of the payment in a word nobody explained. What it says of the balance, a fee, a code or an offer is another matter.
  const tells = (from: number, to: number): string | null => {
    const text = source.slice(from, to); const within = marks.filter((mark) => mark.start < to && mark.end > from);
    if (/[?？؟]\s*$/.test(text) || ANOTHER_MATTER.test(text) || placed.some(({ figure }) => figure.unit !== null && figure.start < to && figure.end > from)) return null;
    if (within.some((mark) => 'IABLOPDSQRTEJFfk'.includes(mark.meaning))) return null;
    // It has to open with the payment ("Die Buchung wurde …"), not with what the reader may do ("Split it into 4 payments").
    const first = Math.min(...within.filter((mark) => 'zpntdhcVZ'.includes(mark.meaning)).map((mark) => mark.start));
    const before = first === Infinity ? null : source.slice(from, first).match(/[\p{L}\p{M}'’]+/gu) ?? [];
    if (!before || before.length > 2 || !before.every((word) => small(word))) return null;
    return strangeWord(source, from, to, marks, placed, small);
  };
  const title = context.titleEnd && context.titleEnd < amount.start && context.titleEnd > (context.lead ?? 0) ? tells(0, context.titleEnd) : null;
  const afterword = context.wallet || !done ? null : title ?? clauses.slice(at + 1, at + 3).map((clause) => (saysItWentThrough(source.slice(clause.start, clause.end)) ? null : tells(clause.start, clause.end))).find((word) => word !== null) ?? null;
  const filled = !!context.wallet && reading.direction === 'credit' && reading.family !== 'refund' && reading.family !== 'cashback' && !/(?<!\p{L})(?:paid|sent)\s+you(?!\p{L})/iu.test(source);
  if (strange || deed || afterword || owedYet || later || filled || (settles && !bought)) { reading.unread = true; why.push(strange || deed ? `word:${strange || deed}` : afterword ? `after:${afterword}` : later ? 'later' : filled ? 'filled' : settles ? 'settles' : 'bill'); }
  if ((toConfirm && !done) || strangeHeading || aboutNoPayment) { reading.unread = true; why.push(aboutNoPayment ? 'no-payment' : 'odd-heading'); }
  const noun = chosen.role === FEE || !!context.wallet || !!record || amount.sign !== 0 || [...'nhpartsbuvkyijqz'].some((meaning) => said(meaning));
  // "เงินเข้า 2,500 บาท", "Outgoing transfer", "£5.72 refund from Waitrose": money in and money out say it themselves.
  // "Zinsgutschrift auf Ihrem Tagesgeldkonto: 12,84 EUR", "Behebung am Bankomat Linz Hbf: € 200,--": what it is and where it took place.
  const atMachine = marks.filter((mark) => mark.meaning === CASH && clauseOf(mark) === at && heard(mark)).length > 1 && reading.direction === 'debit';
  const inCash = marks.some((mark) => mark.meaning === DEPOSIT && clauseOf(mark) === at && heard(mark) && (CASH_WORD.test(sentence) || here(CASH)));
  // "Korttransaktion 745,30 SEK, OKQ8 SVEDALA": the shop behind a comma.
  // "2,00 EUR kuupaketi teenustasu, detsember", "Direktna obremenitev SDD: Telekom Slovenije, 42,90 EUR, račun za november": the month it was taken for.
  const ofTheMonth = single && headed && !blocked && !here(LOAN) && (chosen.role === FEE || here(DEBIT_NOUN) || here(SUBSCRIPTION) || here(CASHBACK)) && !PER_MONTH.test(sentence) && [...sentence.matchAll(/(?<![\p{L}\d])\p{L}{3,}(?![\p{L}\d])/gu)].some((word) => namesDay(word[0]));
  // "Гүйлгээний шимтгэл: 200₮", "საკომისიო გადარიცხვაზე: 0.90 GEL": nothing but the fee and its sum, the whole message.
  const bareFee = single && headed && !blocked && !lessened && (chosen.role === FEE || (here(FEE) && here(DEBIT_NOUN))) && !here(LOAN) && !here(CREDIT_NOUN) && !here(REFUND) && !PER_MONTH.test(sentence) && clauses.length <= 2 && (source.match(/[\p{L}\p{M}'’-]+/gu) ?? []).length <= 11;
  if (bareFee) reading.family = 'fee';
  const strong = ofTheMonth || bareFee || airtime || !!said(INCOMING) || !!said(OUTGOING) || (!!said(REFUND) && !/[\p{L}\d]/u.test(source.slice(0, amount.start))) ||
    // "Refund of AED 250.00 to your card." names nothing that shows it was made: no purchase, card number, day or balance.
    (!blocked && (atMachine || inCash || (here(INTO_YOURS) && marks.some((mark) => mark.meaning === CREDIT_NOUN && clauseOf(mark) === at && heard(mark) && (!!context.app || !over(mark, REFUND)))) || (single && headed && nameTail > 0 && (here(PURCHASE) || here(DEBIT_NOUN)) && !here(BILL) && !here(LOAN) && !here(SUBSCRIPTION))));
  const digits = source.replace(/\d{1,4}[/.:-]\d{1,2}(?:[/.:-]\d{1,4})?/g, (match) => ' '.repeat(match.length));
  const codes = [...digits.matchAll(/(?<![\d.,*•xX#])\d{4,8}(?![\d]|[.,]\d)/g)].filter((match) => !placed.some(({ figure }) => figure.unit !== null && figure.from <= match.index! && figure.to > match.index!));
  // "You spent ¤ at NORTHSHOP with card ending 1354. Use code 424679 to get 10% off your next order.": a shop's code beneath a payment.
  const bargain = (codes.length || marks.some((mark) => mark.meaning === CODE)) && (firm || (noun && anchored)) ? shopsCode(source.slice(amount.end)) : null;
  const inBargain = (position: number): boolean => !!bargain && position >= amount.end + bargain.start && position < amount.end + bargain.end;
  // "… 249,00 TL harcama yapıldı. Onay kodu 123456", "رمز الموافقة: 123456" beneath a purchase: the payment's own number.
  const ofPayment = marks.some((mark) => mark.meaning === CODE) && (firm || (noun && anchored)) && !TO_BE_TYPED.test(source) ? [...source.matchAll(NUMBER_OF_APPROVAL), ...(firm ? source.matchAll(NUMBER_OF_PAYMENT) : [])].filter((told) => told.index >= amount.end) : [];
  const isItsNumber = (position: number): boolean => ofPayment.some((told) => position >= told.index && position < told.index + told[0].length);
  const codeMarks = marks.filter((mark) => mark.meaning === CODE && !inBargain(mark.start) && !isItsNumber(mark.start));
  const codeNear = codeMarks.some((mark) => codes.some((match) => !inBargain(match.index!) && Math.min(Math.abs(match.index! - mark.end), Math.abs(mark.start - match.index! - match[0].length)) <= 24));
  // A footer that says never to share codes does not undo "debited … balance …".
  // "Purchase 531.70, card *7728, Kod:181879. Available 22,780.27": what is left on the account is only known after the payment, so the code approved it.
  const settled = tail && !!reading.balance && reading.balance.start > amount.end && marks.some((mark) => 'dcnphatr'.includes(mark.meaning) && heard(mark));
  const isCode = !settled && (codeNear || codes.some((match) => !inBargain(match.index!) && isHandedOver(source, match.index!, match[0].length, Math.max(lead, context.signatureEnd ?? 0, context.ownEnd ?? 0), marks)) ||
    (codeMarks.length > 1 && several(CODE) && !(firm && anchored)) || (codeMarks.some(heard) && !done));
  // "Your failed transaction was reversed, balance …" is money that came back.
  // So is "MIR-1234 09:15 Отмена покупки 120р … Баланс: 3 500р": the word that undoes the purchase is the word for the refund.
  const calledOff = tail && !!reading.balance && reading.direction === 'credit' && marks.every((mark) => mark.meaning !== FAILED || !heard(mark) || over(mark, REFUND));
  // "NORTHSHOP ¦ 24,90 € teruggestort", "¤ reversed", told by the bank's own app and nothing else in the whole message: no payment, transfer or
  // direct debit that a bank could have refused. What was taken is there again.
  // "Refund ¦ ¤ reversed" is a refund that was taken back, and a cheque that comes back was not honoured.
  const undoing = marks.filter((mark) => clauseOf(mark) === at && heard(mark) && (mark.meaning === REFUND || (mark.meaning === CREDIT_DONE && (isUndone(source.slice(mark.start, mark.end)) || CAME_AGAIN.test(source.slice(mark.start, mark.end)))) ||
    (mark.meaning === FAILED && here(INTO_YOURS) && CAME_AGAIN.test(source.slice(mark.start, mark.end))))).sort((a, b) => b.end - b.start - a.end + a.start)[0];
  const onlyCameBack = !!context.app && !context.wallet && reading.direction === 'credit' && (reading.family === 'refund' || reading.family === 'unknown' || reading.family === 'transfer') && single && headed && !!undoing && !A_CHEQUE.test(source) &&
    marks.every((mark) => !heard(mark) || (mark.start < undoing.end && mark.end > undoing.start ? clauseOf(mark) === at && mark.meaning !== TRANSFER : 'CNRJmegowx'.includes(mark.meaning) && !(mark.meaning === 'o' && named(mark))));
  if (onlyCameBack && !fromPerson) reading.family = 'refund';
  const returned = gaveBack || calledOff || onlyCameBack || (!!said(REFUND) && !!said(CREDIT_DONE) && !!reading.balance && reading.direction === 'credit');
  // "Card 1234 spent JPY2,490 …, the amount billed follows your statement" is a purchase; "your statement of 2,490" is not.
  // "Your loan repayment of K230 is due on …" names an instalment still to pay.
  // "You got P64 cashback …" over a paragraph that advertises more of it: what stands further down undoes nothing.
  // An offer under a purchase that shows its own card is a sentence about something else: "Purchase of ¤ with card ending 1234 at NOON.COM. Get 20% off your next purchase."
  const showsCard = !!reading.tail && (firm || noun) && reading.tail.start >= clauses[at].start && reading.tail.end <= clauses[at].end;
  const adverts = new Set(marks.filter((mark) => mark.meaning === PROMO && !conditional.has(clauseOf(mark)) && !(showsCard && clauseOf(mark) > at) && !(firm && mark.start > amount.end && source.slice(amount.end, mark.start).includes('\n'))).map((mark) => mark.start)).size;
  // "Compra por $450.00 en Zara a 3 meses sin intereses con tu tarjeta *1234": the terms of a purchase, told with its card.
  const onTerms = (mark: WorldMark): boolean => /(?<![\d.,])\d{1,2}(?:\s\p{L}+|\s?[x×](?:\s\p{L}+){0,2})\s$/iu.test(source.slice(Math.max(0, mark.start - 24), mark.start));
  // "Payment overdue" over the card and the sum: the heading is about both.
  const dueHere = marks.some((mark) => mark.meaning === DUE && mark.end <= (context.titleEnd ?? 0) && amount.start >= context.titleEnd! && heard(mark) && !over(mark, BILL)) || marks.some((mark) => mark.meaning === DUE && clauseOf(mark) === at && heard(mark) && !(mark.start > amount.end &&
    marks.some((other) => 'ndpa'.includes(other.meaning) && !(other.meaning === DEBIT_NOUN && over(other, LOAN)) && other.end <= amount.start + 1 && clauseOf(other) === at)));
  const until = !done && UNTIL.test(source.slice(clauses[at].start, clauses[at].end));
  /* told, but not as something that happened to this person: a question, a payment taken back, a refusing word where a name should stand */
  // "… fecha 12/10/2026 09:03 AM. No la reconoce?": the question is another sentence, though "AM." ends none.
  // "… Bal INR 4567.89 Not u?Fwd this SMS to": the line for somebody who did not pay, not a question about the payment.
  const asked = wonders(source, amount) || asksToApprove(source.slice(0, amount.start)) || (!done && tapsToApprove(source.slice(amount.end))) || (!!context.titleEnd && context.titleEnd <= amount.start && namesSuspicion(source.slice(context.ownEnd ?? 0, context.titleEnd)) && !context.brand?.(source.slice(context.ownEnd ?? 0, context.titleEnd).trim())) || (!done && ordersToPay(source.slice(Math.max(0, lead), amount.start), source.slice(amount.end))) || (!!context.titleEnd && amount.start > context.titleEnd && asksToApprove(source.slice(context.titleEnd, amount.start).trimStart())) || isSuspected(source.slice(amount.end)) || /[?؟？]\s*$/u.test(sentence) && !saysNot(sentence.trimEnd().slice(-24)) && !LINK_ENDS.test(sentence.trimEnd()) && !ifs.some((word) => clauseOf(word) === at && word.start >= amount.end) && !/(?:(?:\d|\b[AP]\.?M|\p{L}{4,}|\))\.\s+|\d{4}\.)[\p{Lu}¿]/u.test(source.slice(amount.end, clauses[at].end));
  const checking = !context.wallet && asksWhetherYou(source, amount);
  // "If you received ¤ from someone you don't know, tell us", "If you did not make the payment of ¤ …" (world-alert-doubt.ts)
  const inACase = context.wallet ? null : supposes(source, amount, context.country, !!tail || clock || day || !!reading.balance);
  // "SOMEONE made a ¤ transaction with …"; "Payment of ¤ received towards your FASTag card": money put on a card that is paid with later.
  const unowned = !context.wallet && ((reading.direction !== 'credit' && madeBySomeone(marked)) || (reading.family === 'card-payment' && FILLED_FIRST.test(source) && !TO_A_CREDIT_CARD.test(sentence)));
  const back = marks.find((mark) => mark.meaning === REFUND && heard(mark) && TAKEN_BACK.test(source.slice(mark.start, mark.end)) && !/^for\s/iu.test(source.slice(mark.start, mark.end)) && !/(?<!\p{L})for\s+(?:an?|the|your)\s+$/iu.test(source.slice(0, mark.start)) &&
    // "Terugbetaling retour 10103847": the money for goods that went back to the shop.
    !(/^retour$/iu.test(source.slice(mark.start, mark.end)) && marks.some((other) => other.meaning === REFUND && other.end < mark.start && !/\S/.test(source.slice(other.end, mark.start)))));
  const cameIn = (mark: WorldMark): boolean => ('chiqsku'.includes(mark.meaning) && !over(mark, REFUND)) || (mark.meaning === REFUND && !over(mark, CREDIT_DONE) && !TAKEN_BACK.test(source.slice(mark.start, mark.end)));
  const fromTheir = (before: number): boolean => marks.some((mark) => mark.meaning === 'g' && mark.end <= before && named(mark) && !/[.!?\n]/.test(source.slice(mark.end, before)) && /^[^\p{L}\p{M}]*\p{L}[\p{L}\p{M}.'’-]*(?:\s+\p{L}[\p{L}\p{M}.'’-]*){0,3}\s+$/u.test(source.slice(mark.end, before)));
  const takenBack = !handedOver && !here(INTO_YOURS) && takesBack(`${above.trim()} ${marked}`) || (reading.direction === 'credit' && (creditCalledOff(source.slice(clauses[at].end - 1)) || (!wordOfRefund.length && wasCalledOff(source.slice(clauses[at].end - 1))))) || !!back && !handedOver && (marks.some((mark) => cameIn(mark) && mark.end <= back.start && /^\s*$/.test(source.slice(mark.end, back.start))) ||
    // "£12.40 from Ana reversed", "Transfer from Ana reversed" over the sum: it had come from somebody.
    (fromTheir(back.start) && !marks.some((mark) => 'dnpabfv'.includes(mark.meaning) && mark.end <= back.start && heard(mark))) ||
    // "Salary credit 7,500.00 to your account has been reversed": nothing else in the sentence, and not "returned to your account".
    (clauseOf(back) === at && back.start >= amount.end && marks.some((mark) => cameIn(mark) && (clauseOf(mark) === at || mark.end <= heading2) && mark.end <= amount.start) &&
      // "The refund of ¤ was returned to your card": the word that it came back reaches into the words for whose card it is.
      !marks.some((mark) => clauseOf(mark) === at && ('dnpabfv'.includes(mark.meaning) || (mark.meaning === INTO_YOURS && mark.start >= back.start)))));
  // "Gehalt ¦ 2.450,00 € zurückgebucht", "工资 冲正": wages that went back to the one who paid them.
  const wagesBack = !back && reading.direction === 'credit' && marks.some((mark) => mark.meaning === SALARY && heard(mark) && !over(mark, REFUND)) && !here(INTO_YOURS) &&
    marks.some((mark) => clauseOf(mark) === at && heard(mark) && !over(mark, SALARY) && ((mark.meaning === REFUND && !plainCredit(mark)) || (mark.meaning === CREDIT_DONE && isUndone(source.slice(mark.start, mark.end))))) &&
    !marks.some((mark) => mark.meaning === CREDIT_DONE && clauseOf(mark) === at && heard(mark) && !over(mark, REFUND) && !isUndone(source.slice(mark.start, mark.end)));
  // "Compra aprovada … no ARMAZEM DO PORTO devolvida": let through and sent back in one breath.
  const undecided = !!back && clauseOf(back) === at && back.start > amount.end && marks.some((mark) => mark.meaning === DEBIT_DONE && clauseOf(mark) === at && mark.start < amount.end && !over(mark, REFUND) && LET_THROUGH.test(source.slice(mark.start, mark.end)));
  // "Your account was debited 890.00. If it was not you, call 07 00 00 …": no card, shop, day or balance to know it by, only a number to ring.
  const alarm = !tail && !clock && !day && !reading.balance && !shops.length && !context.app && !context.wallet && ifs.some((word) => /(?:\+?\d[\s().–-]{0,2}){7,15}/.test(source.slice(word.start)));
  // …and an amount that is only near. Beside a figure in another currency it is the usual word for the converted one.
  // So it is in "Purchased approx KD 6.400 in UNITED STATES on your card": bought abroad, told in the card's own money.
  // "約 NT$240 元" beside the card's digits, the day and the minute is what the bank booked, whatever its caution.
  // On UAE and Saudi ledgers a printed balance does not make it certain.
  const nearly = (!reading.balance || home === 'AED' || home === 'SAR') && !(tail && clock && day) && !usable.some((item) => item !== chosen && currencyOf(item) !== currencyOf(chosen)) && !ABROAD.test(source.slice(amount.end)) && (NEAR_BEHIND.test(source.slice(amount.end)) || NEAR_AHEAD.test(source.slice(clauses[at].start, amount.start)));
  // "The transaction did not push through", "Transakcja nie doszła do skutku", "wasn't accepted for $45.60".
  const denied = saysNotDone(source, amount, (meanings, from, to) => marks.some((mark) => meanings.includes(mark.meaning) && mark.start >= from && mark.start < to),
    (place) => marks.some((mark) => mark.meaning === FAILED && mark.start <= place && mark.end > place));
  // "Your prescription is ready. You paid $12.50 last time."
  const earlier = LAST_TIME.test(sentence);
  // "PAYMENT GBP 45.60 TO VODAFONE RETURNED ACCOUNT 1234", "Recibo de ENDESA 45,60 € devuelto".
  // Where nothing else says that money came in, it is as likely a debit the bank refused as one it paid back.
  // "IPN Transfer dated 05/10 with EGP 900.00 returned with Ref# …": a transfer that comes back was the reader's own.
  // "средства су враћена на картицу": the word for money given back, and in the same breath the card it went to.
  const ontoCard = marks.some((mark) => mark.meaning === CREDIT_DONE && clauseOf(mark) === at && over(mark, REFUND) && mark.start >= amount.end && marks.some((other) => (other.meaning === CARD || other.meaning === ACCOUNT) && other.start > mark.end && /^\s+\p{L}{1,4}\s+(?:\p{L}+\s+)?$/u.test(source.slice(mark.end, other.start))));
  const alsoCame = reading.direction === 'credit' && (gaveBack || here(INTO_YOURS) || ontoCard || (!!reading.tail && reading.tail.start > amount.end && BACK_TO_CARD.test(source.slice(amount.end, reading.tail.end))) || here(PURCHASE) || !!reading.balance || (here(TRANSFER) && !!said(REFERENCE) && /(?<!\p{L})returned(?!\p{L})/iu.test(sentence)) || marks.some((mark) => 'chi'.includes(mark.meaning) && clauseOf(mark) === at && heard(mark) && !over(mark, REFUND) && !isUndone(source.slice(mark.start, mark.end))));
  // "Kupnja stornirana", "Сторнирана трансакција", "MATAS har annulleret dit køb": called off, and never "declined" or "failed".
  const calledOffPayment = (mark: WorldMark): boolean => CALLED_OFF.test(source.slice(mark.start, mark.end)) && (PAYMENT_NAMED.test(source.slice(Math.max(0, mark.start - 24), mark.end + 24)) ||
    // …and with the shop's whole name in between: "Kompra iha Kmanek Supermercado Dalan Ai-funan kansela tiha".
    PAYMENT_NAMED.test(source.slice(Math.max(clauses[clauseOf(mark)]?.start ?? 0, mark.start - 72), mark.start)) ||
    marks.some((other) => 'pnztbvaZ'.includes(other.meaning) && (other.start >= mark.end ? other.start - mark.end <= 10 : mark.start - other.end <= 10)));
  const calledOffOrder = reading.direction === 'credit' && verbs.some((mark) => mark.meaning === CREDIT_DONE && !isUndone(source.slice(mark.start, mark.end))) &&
    marks.some((mark) => mark.meaning === FAILED && !over(mark, REFUND + CREDIT_DONE) && (SOLD.test(source.slice(Math.max(0, mark.start - 26), mark.end + 26)) || calledOffPayment(mark)));
  const cameHome = RETURNED_UNPAID.test(marked) || !alsoCame && !onlyCameBack && !calledOffOrder && !handedOver && cameBack(source, amount, (from, to) => marks.some((mark) => 'CNJR'.includes(mark.meaning) && mark.start < to && mark.end > from));
  // "… ha sido aprobada y 5.000 € han sido abonados en tu cuenta", "Your claim is settled: £120.00 has been paid to your account": the money is
  // in the account, whatever was applied for, granted or complained about before it.
  const inAccount = marks.some((mark) => (mark.meaning === INTO_YOURS || (mark.meaning === ACCOUNT && YOURS.test(source.slice(Math.max(amount.end, mark.start - 9), mark.end)))) && clauseOf(mark) === at && mark.end > amount.end && heard(mark)) &&
    marks.some((mark) => mark.meaning === CREDIT_DONE && clauseOf(mark) === at && heard(mark) && (mark.start >= amount.end || amount.start - mark.end <= 3));
  // "Dauerauftrag … wurde erfasst", "Your dispute of $45.60 at …": about a payment, and none itself.
  const paperwork = !context.wallet && !inAccount && isPaperwork(marked, marks.filter((mark) => mark.meaning === DEBIT_DONE && clauseOf(mark) === at && heard(mark)).map((mark) => source.slice(mark.start, mark.end)));
  // "You spent ¤ at Tesco and ¤ at Pret": every figure of the sentence that has a currency.
  const figures = placed.map(({ figure }) => figure).filter((figure) => figure === amount || (figure.unit !== null && figure.start >= clauses[at].start && figure.end <= clauses[at].end)).sort((a, b) => b.start - a.start);
  const everySum = figures.reduce((text, figure) => `${text.slice(0, figure.start)}¤${text.slice(figure.end)}`, source.slice(0, clauses[at].end)).slice(clauses[at].start);
  const twice = twoPayments(everySum) || wasUpdated(everySum);
  // "[Payment returned] £45.60 paid to Netflix", "[Transfer Reversed] You have sent …": the title takes back what the text tells.
  const titled = context.titleEnd && context.titleEnd < amount.start ? context.titleEnd : 0;
  // "[Te han devuelto dinero] DECATHLON ha devuelto …": told twice, and the text itself says that the money came in.
  const recalled = !!titled && !context.wallet && another !== 'paid-you' &&
    !marks.some((mark) => (mark.meaning === REFUND || mark.meaning === CREDIT_DONE) && clauseOf(mark) === at && mark.start >= titled && heard(mark)) && (titleUndoes(source.slice(0, titled)) || marks.some((mark) => mark.meaning === REFUND && mark.end <= titled)) &&
    // "[Rückbuchung] Café Laterne -24,99 €": the text has no verb, and still reads as money spent.
    (reading.direction === 'debit' || marks.some((mark) => mark.meaning === DEBIT_DONE && clauseOf(mark) === at && mark.start >= titled && heard(mark) && !over(mark, REFUND) && !isUndone(source.slice(mark.start, mark.end))));
  const righted = wasPutRight(source, amount, reading.direction === 'credit', (meanings, from, to) => marks.some((mark) => meanings.includes(mark.meaning) && mark.start >= from && mark.start < to));
  // "تم خصم مبلغ … من بطاقتك … لدى BLUE HARBOR. تم استرداد المبلغ إلى حسابك": taken from the card, given back to an account that is not named.
  const givenBack = tellsSpending ? marks.find((mark) => mark.meaning === REFUND && nextSentence(mark) && heard(mark)) : undefined;
  const backWhere = (meaning: Meaning): boolean => marks.some((mark) => mark.meaning === meaning && clauseOf(mark) === clauseOf(givenBack!) && mark.start > givenBack!.end);
  const elsewhereBack = !!givenBack && marks.some((mark) => mark.meaning === CARD && clauseOf(mark) === at && mark.start < givenBack.start) && backWhere(ACCOUNT) && !backWhere(CARD);
  const refundNamed = !why.includes('paid-back') && [...justNamed].some((mark) => clauseOf(mark) === at || (!conditional.has(clauseOf(mark)) && !holdsFigure(clauseOf(mark))));
  // "The amount was credited.", "Der Betrag wurde gutgeschrieben.": a finished word may speak of this very sum; of wages, points and rewards it does not.
  // "Salary." behind a payment that no word calls spent: a field of a record as well as a sentence.
  const turned = !!own && own.side !== 'alone' && [...aside].some((mark) => !conditional.has(clauseOf(mark)) && !holdsFigure(clauseOf(mark)) &&
    (((mark.meaning === DEBIT_DONE || mark.meaning === CREDIT_DONE) && !soft(mark) && !marks.some((other) => clauseOf(other) === clauseOf(mark) && 'ksFHPQ'.includes(other.meaning))) ||
      (wordsOf(source.slice(clauses[clauseOf(mark)].start, clauses[clauseOf(mark)].end)) < 3 && !marks.some((other) => SIDE[other.meaning] === own.side && heard(other) && !soft(other) && !isLater(other, clauseOf(other))))));
  // "R500.00 eWallet sent to you. Dial *120*…# to withdraw. Expires 15 Oct": nobody has it yet, and the account's digits or what is on it would show who has.
  const toFetch = reading.direction === 'credit' && !tail && !reading.balance && waitsToBeFetched(source);
  // "Refund of ¤ for your original transaction that was debited from your account": the verb is the first payment's.
  const refundOut = givenTo || (reading.family === 'refund' && reading.direction === 'debit');
  // "You got 200MB for ¤", "¤ went back to the sender": bought with talk time that was paid for before; whose money came back is not said.
  const bundle = soldABundle(marked) && reading.direction === 'credit'; const toSender = backToSender(marked) && !here(INTO_YOURS);
  const doubted = toFetch || refundOut || turned || twice || recalled || righted || refundNamed || elsewhereBack || another === 'spent' || asked || checking || inACase === 'asked' || unowned || takenBack || wagesBack || undecided || alarm || nearly || twoStories || denied || earlier || cameHome || paperwork || bundle || toSender || !!said(DOUBTED);
  if (takenBack || wagesBack) reading.direction = 'debit'; else if (billOfCard || undecided || twoStories || recalled || givenTo || bundle || toSender || RETURNED_UNPAID.test(marked)) reading.direction = 'unknown';
  // "You spent £342.00 this month with card ending 1234": a sum of payments, though the card is named. A shop or a clock makes it one.
  const told = source.slice(clauses[at].start, clauses[at].end);
  // "You spent £12.40 at April Cosmetics": the month belongs to the shop's name.
  const month = SPENT.test(told) ? monthAlone(told) : null;
  const inItsName = !!month && /^\p{Lu}/u.test(told.slice(month.start)) && shops.some((mark) => clauseOf(mark) === at && !/^(?:in|im|en|em)$/iu.test(source.slice(mark.start, mark.end)) && /^\s?$/u.test(source.slice(mark.end, clauses[at].start + month.start)));
  // "S$8.42 cashback from your September spend has been credited": what a month earned came in at once.
  const earned = reading.direction === 'credit' && (!!here(CASHBACK) || FOR_WHAT_WAS_SPENT.test(source.slice(amount.end))) && marks.some((mark) => mark.meaning === CREDIT_DONE && clauseOf(mark) === at && heard(mark));
  // "… in September on your card": the month behind "in" is no place.
  // "… on Axis Bank Card XX1234 so far this quarter": nor is the card one.
  const places = shops.filter((mark) => !(month && /^\s?$/u.test(source.slice(mark.end, clauses[at].start + month.start))) && aShop(whoseName(mark))).length;
  // "You spent ¤ at Costa, AED 640 so far this month", "… , total this month AED 640": the month belongs to the other sum. "… , up from AED 520" and "… AED 120 more
  // than last month" compare: then the first sum is a total as well.
  const nextSum = places ? Math.min(clauses[at].end, ...figures.filter((figure) => figure.start >= amount.end).map((figure) => figure.start)) : clauses[at].end;
  const between = source.slice(amount.end, nextSum); const against = nextSum < clauses[at].end && COMPARED_WITH.test(between);
  // A running total holds the payment before it, so it cannot be the smaller one: "You spent ¤ at Costa, this month up by AED 120.00" compares.
  // "…, and AED 7.50 earned so far this month": what a month earned, saved or has left is no comparison, and the payment stands by itself.
  const besideIt = places > 0 && BESIDE_THE_PAYMENT.test(source.slice(amount.end, clauses[at].end));
  const sumBehind = figures.find((figure) => figure.start === nextSum); const holdsIt = besideIt || !sumBehind?.value || !amount.value || sumBehind.value.currency !== amount.value.currency || BigInt(sumBehind.value.minorUnits) >= BigInt(amount.value.minorUnits);
  const comma = (nextSum < clauses[at].end || besideIt) && !against && holdsIt ? /[,،;](?!\d)(?:[^,،;]|[,،;](?=\d))*$/u.exec(between)?.index ?? -1 : -1;
  const ofIt = source.slice(clauses[at].start, comma >= 0 ? amount.end + comma : nextSum);
  const behindIt = (mark: WorldMark): boolean => besideIt && comma >= 0 && clauseOf(mark) === at && mark.start >= amount.end + comma;
  const tally = !monthsInterest && (!reading.tail && SEVERAL.test(told)) || !clock && !monthsInterest && ((!shops.length && marks.some((mark) => mark.meaning === SUMMARY && clauseOf(mark) === at && heard(mark) && !behindIt(mark)) &&
    marks.some((mark) => mark.meaning === DEBIT_DONE && clauseOf(mark) === at && heard(mark) && over(mark, PURCHASE))) ||
    // "You've spent $45.00 at Nike this month" adds one shop's payments up.
    (!earned && (!shops.length || !anchoredBy) && (THIS_PERIOD.test(ofIt) || PAST_PERIOD.test(told) || against) && SPENT.test(told)) ||
    // "You spent AED 12,400.00 in September", "9月のご利用額は¤でした"
    (!earned && SPENT.test(told) && (!anchoredBy || !places) && !!month && !inItsName));
  // "You've spent ¤ on transport", "You spend ¤ on average …", "In September you paid …", "You've put aside ¤ this week", "You've spent ¤ today" (world-tallies.ts).
  const today = marks.some((mark) => mark.meaning === TODAY && clauseOf(mark) === at && heard(mark));
  const addedUp = tellsAnAverage(marked) || (!clock && !earned && !monthsInterest && ((SPENT.test(told) && (!places || !anchoredBy) && countsOverATime(besideIt && comma >= 0 ? `${source.slice(clauses[at].start, amount.start)}¤${between.slice(0, comma)}` : marked) && !(places && holdsIt && !besideIt && /[,،]/.test(source.slice(amount.end, clauses[at].end)))) || (SPENT.test(told) && (spentOnAKind(besideIt && comma >= 0 ? `¤${between.slice(0, comma)}` : marked) || outOfASum(everySum) || (today && !shops.length && !tail && !reading.balance))) ||
    (!tail && (addsUpAPeriod(marked) || headedAsASum(marked))) || (youCounted(marked) && (THIS_PERIOD.test(told) || PAST_PERIOD.test(told)))));
  const usedUp = countsOfALimit(source.slice(0, amount.start), source.slice(amount.end));
  const compared = (!tail && !clock && !day && comparesPayments(source.slice(amount.end))) || usedUp === 'budget' || (usedUp === 'limit' && !tail && !shops.length);
  if (tally || compared || addedUp) why.push('tally');
  if (doubted) why.push(toFetch ? 'to-fetch' : bundle ? 'bundle' : toSender ? 'to-sender' : refundOut ? 'refund-out' : turned ? 'two-sides' : twice ? 'two-payments' : recalled ? 'recalled' : righted ? 'put-right' : refundNamed || elsewhereBack ? 'refund-beside' : another === 'spent' ? 'another-spent' : denied ? 'denied' : earlier ? 'earlier' : cameHome ? 'came-back' : paperwork ? 'paperwork' : asked || checking || inACase === 'asked' || unowned ? 'asked' : takenBack || wagesBack ? 'taken-back' : undecided ? 'undecided' : alarm ? 'alarm' : nearly ? 'nearly' : twoStories ? 'two-stories' : 'doubted');
  // The amount, or the account it is said of, stands in a sentence that opens with "Example".
  const opening = (position: number): number => Math.max(0, ...[...source.slice(0, position).matchAll(/[.!?]\s|\n/g)].map((end) => end.index! + end[0].length));
  const example = [amount.start, reading.tail?.start].some((position) => position !== undefined && EXAMPLE.test(source.slice(opening(position), position)));
  // "Your card was charged 24.86 … Your planned deposit has not been credited yet": what failed is money going the other way.
  const elsewhere = (mark: WorldMark): boolean => {
    const clause = clauseOf(mark);
    // "You paid £45.60 at Tesco. Rewards are not processed yet."
    if (mark.undoes && firm && clause !== at) return true;
    const about = marks.filter((other) => clauseOf(other) === clause && 'dcnhpaqsrktzZyj'.includes(other.meaning) && !(other.start < mark.end && other.end > mark.start));
    return firm && clause !== at && about.length > 0 && about.every((other) => !!SIDE[other.meaning] && SIDE[other.meaning] !== reading.direction);
  };
  /** "KES 1,200.00 is back in your account after a cancelled trip": what was called off is the reason for the money that came back. */
  const whyItCameBack = (mark: WorldMark): boolean => reading.direction === 'credit' && !over(mark, CREDIT_DONE) && (!over(mark, REFUND) || CALLED_OFF.test(source.slice(mark.start, mark.end))) &&
    // "Geannuleerd door AS ADVENTURE: 74,95 EUR opnieuw beschikbaar op uw kredietkaart": called off, and the money is back on the reader's card.
    (SOLD.test(source.slice(Math.max(0, mark.start - 26), mark.end + 26)) || (here(INTO_YOURS) && isUndone(source.slice(mark.start, mark.end))) || calledOffPayment(mark)) &&
    marks.some((other) => ((other.meaning === CREDIT_DONE && heard(other)) ||
      // "reembolsu $67.80 prosesa ona": the refund, and beside it that it is done.
      ((other.meaning === FINISHED || other.meaning === 'Z') && clauseOf(other) === at && !!here(REFUND) && heard(other))) && !(other.start < mark.end && other.end > mark.start) && (!isUndone(source.slice(other.start, other.end)) || INTO_DIGITS.test(source.slice(other.end))));
  const reasons = marks.filter((mark) => mark.meaning === FAILED && whyItCameBack(mark));
  // "Kjøpet hos RUTER er annullert, kr 79,00 er tilbakeført til *9941": the word that it came back is no refusal beside the reason for it.
  const cameBackFor = (mark: WorldMark): boolean => reasons.length > 0 && over(mark, REFUND) && over(mark, CREDIT_DONE);
  // "بعد إلغاء الطلبية": the order goes with the word that it was called off, for "طلب" alone asks for something.
  if (reasons.length) reading.reasons = reasons.map(({ start, end }) => { const sold = SOLD.exec(source.slice(end, end + 26)); return { start, end: sold && /^[\s\p{P}]{0,2}$/u.test(source.slice(end, end + sold.index)) ? end + sold.index + sold[0].length : end }; });
  /** "Оплата 64р за подписку … Следующий платёж 14.10.26. Баланс 1 200р": the next one is another payment. */
  const nextOne = (mark: WorldMark): boolean => clauseOf(mark) !== at && tail && !!reading.balance && NEXT_ONE.test(source.slice(mark.start, mark.end));
  const theOneBefore = (mark: WorldMark): boolean => { const own = clauses[clauseOf(mark)]; return clauseOf(mark) !== at && mark.start > amount.end && !holdsFigure(clauseOf(mark)) && THE_ONE_BEFORE.test(source.slice(own.start, own.end)); };
  /** "La vostra carta è stata utilizzata al NEGOZIO e vi verrà addebitato un importo di € 60": the card has paid, and the bill follows. */
  const billedFor = (mark: WorldMark): boolean => cardUsed && /addebit|charg|debit|bill|belast|pr[ée]lev|cargar|cobr|abgebucht|obci[ąa]ż|pobran|strh|terhel|спис|стягн|veloitet|trukket|dras/iu.test(source.slice(mark.start, mark.end + 24));
  /** "It's on its way" over "Your transfer of … was sent": it has left the account. */
  const travels = (mark: WorldMark): boolean => firm && reading.direction === 'debit' && here(SENDING) && ON_ITS_WAY.test(source.slice(mark.start, mark.end));
  /** "Refund of ¤ has been credited to your card ending 1234. Your new card is on its way.": news of another kind behind a payment that names the reader's own card. */
  const otherNews = (mark: WorldMark): boolean => {
    const clause = clauses[clauseOf(mark)];
    return clauseOf(mark) > at && firm && !!tail && OTHER_NEWS.test(source.slice(mark.start, mark.end)) && !/\p{Sc}|\d{3}/u.test(source.slice(clause.start, clause.end));
  };
  /** A finished word for money out, or for either way: "принят", "aprovado", "списано". */
  const toldDone = (mark: WorldMark): boolean => (mark.meaning === DEBIT_DONE || mark.meaning === NEUTRAL_DONE || mark.meaning === RECEIPT) && heard(mark);
  // "Compra aprovada no cartão final 2290 … inválida": refused and told as done in one breath, which only the reader can settle.
  // "Tu préstamo de 5.000 € ha sido aprobado", "대출 5,000,000원이 승인되었습니다", "Kart limitiniz … onaylandı": granted, and nothing paid out.
  const lent = marks.some((mark) => (mark.meaning === LOAN || mark.meaning === LIMIT) && clauseOf(mark) === at && heard(mark));
  const granted = lent && !inAccount && amount.sign === 0 && !reading.tail && !reading.balance && here(APPROVED) &&
    !marks.some((mark) => (NEUTRAL + DEBIT_NOUN + BILL + SUBSCRIPTION).includes(mark.meaning) && clauseOf(mark) === at && !over(mark, LOAN + LIMIT + APPROVED));
  // "Convert your spend of Rs.12,345 at CROMA on card XX1234 into EMI" opens with the order: the card is that of the earlier purchase.
  const split = amount.sign === 0 ? SPLIT_OFFER.exec(sentence) : null;
  const inParts = !!split && ((!anchoredBy && !cited) || (!done && !/[\p{L}\d]/u.test(sentence.slice(0, split.index))));
  // "Sam sent you an invoice for £45.00", "heeft je een Tikkie gestuurd van € 12,50": what came is the paper, not the money.
  const brought = marks.filter((mark) => clauseOf(mark) === at && heard(mark) && (mark.meaning === CREDIT_DONE || mark.meaning === SENDING));
  const besides = (meanings: string, before: number): boolean => marks.some((mark) => meanings.includes(mark.meaning) && clauseOf(mark) === at && mark.end <= before && !brought.some((other) => other.start < mark.end && other.end > mark.start));
  const papers = !(topped || cardUsed || !brought.length || besides('dZY', source.length));
  // "Your payment order of ¤ was received" is paper too. "Odeslali jsme trvalý příkaz ¤ na účet …" sent the money itself.
  const paper = !papers ? -1 : Math.max(requestAt(marked), reading.direction === 'debit' ? -1 : orderAt(marked));
  // …and "Sam betaalde je Tikkie" that the request was paid.
  const askedFor = paper >= 0 && !inAccount && another !== 'paid-you' && !brought.some((mark) => mark.meaning === CREDIT_DONE && mark.start < clauses[at].start + paper && mark.end > clauses[at].start + paper) && !besides('ztpqhsr', clauses[at].start + paper);
  // "Sam paid your request for £12.40", "Received ₹500 from RAVI for your payment request", "Tu solicitud … ha sido aprobada y 5.000 € han sido
  // abonados en tu cuenta": what was asked for has come.
  const answered = reading.direction === 'credit' && (inAccount || another === 'paid-you' || (firm && marks.every((mark) => mark.meaning !== REQUEST || !heard(mark) || (mark.start > amount.end && FOR_MY_REQUEST.test(source.slice(amount.end, mark.end))))));
  // "Your application was approved and …", "Kredi başvurunuz onaylandı ve … hesabınıza yatırıldı": words that offer a loan elsewhere.
  const applied = (mark: WorldMark): boolean => inAccount && (marks.some((other) => other.meaning === APPROVED && other.start < mark.end && other.end > mark.start) || APPLIED_FOR.test(source.slice(mark.start, mark.end)));
  // "£3 back on your next order over £15", "3 € de vuelta en Librería del Puerto con tu tarjeta", "You won ₹21. Scratch the card to see it": what may be had (world-tallies.ts).
  const whole = `${above.trim()} ${everySum}`.trim(); const shown = tail || day || clock || !!reading.balance;
  // "AED 20 cashback on your next AED 100 spend": the only word for spending is one of the terms.
  const spentAhead = reading.direction === 'debit' && firm && (youSent || marks.some((mark) => mark.meaning === DEBIT_DONE && clauseOf(mark) === at && heard(mark) && mark.start < amount.end));
  // Where the card, the day or the balance shows the payment itself, an offer printed under it is a sentence of its own: "… at NOON.COM. خصم 20% على مشترياتك القادمة".
  const mayHave = !inAccount && !said(INTO_YOURS) && ((tellsTerms(shown ? `${above.trim()} ${marked}`.trim() : whole) && !(firm && shown) && !spentAhead) || (!shown && !firm && mayBeHad(marked) && (reading.direction === 'credit' || BACK_AGAIN.test(marked))) ||
    (!shown && reading.direction !== 'debit' && here(CASHBACK) && tellsTerms(source.slice(clauses[at].end))));
  if (granted || example) { reading.status = 'promo'; why.push('aside'); }
  else if (inACase === 'supposed') { reading.status = 'informational'; why.push('notice', 'aside'); }
  else if (marks.some((mark) => mark.meaning === FAILED && heard(mark) && !elsewhere(mark) && !theOneBefore(mark) && !whyItCameBack(mark) && !cameBackFor(mark)) && !returned) {
    reading.status = 'failed';
    // …but not "couldn't be completed", where the refusing word stands at the finished one.
    if (marks.some((mark) => (toldDone(mark) || (mark.meaning === CREDIT_DONE && heard(mark))) && clauseOf(mark) === at && !marks.some((other) => other.meaning === FAILED && other.start < mark.end + 4 && other.end > mark.start - 12))) why.push('also-done');
  }
  else if (isCode) reading.status = 'code';
  else if (!clock && reachedAGoal(whole)) { reading.status = 'informational'; why.push('notice', 'aside'); }
  else if (mustBePaid(marked)) { reading.status = 'due'; why.push('must-pay'); }
  else if (goesOverTheLimit(marked)) { reading.status = 'informational'; why.push('notice', 'aside'); }
  else if (awaitsClearing(marked) || (!inAccount && notBackYet(whole))) reading.status = 'pending';
  else if (mayBeSplit(marked) || leftToSpend(marked) || couldHave(marked) || mayHave) { reading.status = 'promo'; why.push('aside'); }
  else if (!done && OFFERED.test(source.slice(Math.max(clauses[at].start, lead), amount.start))) reading.status = 'promo';
  else if (loose && (OFFERED_AFTER.test(source.slice(amount.end)) || PRICE_TALK.test(source) || ON_US.test(source))) reading.status = 'promo';
  // …unless the card, the day, the time or the balance makes it the alert itself, with the offer added.
  else if (inParts) { reading.status = 'promo'; why.push('aside'); }
  else if (amount.sign === 0 && !anchoredBy && !cited && ASKS_OPINION.test(source.slice(Math.max(clauses[at].start, lead)))) { reading.status = 'informational'; why.push('notice', 'aside'); }
  else if (!verbs.some((mark) => mark.meaning === DEBIT_DONE) && ORDER_SENT.test(sentence)) { reading.status = 'informational'; why.push('notice', 'aside'); }
  else if ((said(REQUEST) && !answered) || askedFor || CHARGED_YOU.test(source.slice(lead))) { reading.status = 'request'; if (askedFor) why.push('paper'); }
  else if (givenAirtime || (lessened && !done && reading.direction !== 'credit')) { reading.status = 'informational'; why.push('notice', 'aside'); }
  else if (marks.some((mark) => mark.meaning === NOTICE && heard(mark) && !otherNews(mark)) || NOT_THEIRS.test(source)) { reading.status = 'informational'; if (here(NOTICE)) why.push('notice'); }
  else if (!context.wallet && (tellsWhen(source.slice(clauses[at].start, amount.start), context.country) || ONLY_THEN.test(source.slice(amount.end, clauses[at].end)))) { reading.status = 'future'; why.push('as-soon-as'); }
  else if (!settles && ((firm && !agreedOnly ? marks.some((mark) => mark.meaning === FUTURE && clauseOf(mark) === at && heard(mark) && !billedFor(mark)) : marks.some((mark) => mark.meaning === FUTURE && heard(mark) && !nextOne(mark))) || WILL_BE.test(marked))) {
    reading.status = 'future'; if (agreedOnly) why.push('agreed');
    // "Платеж 18 450 ₸ принят, спасибо! Списано с Kaspi Gold. Следующий платеж 12 ноября": what is still to come is another payment.
    if (!here(FUTURE) && marks.some(toldDone)) why.push('also-done');
  }
  else if (isYetToBeDone(source.slice(clauses[at].start, amount.start), source.slice(amount.end, clauses[at].end)) ||
    marks.some((mark) => mark.meaning === PENDING && heard(mark) && !travels(mark) && !(clauseOf(mark) !== at && ((mark.undoes && firm && !agreedOnly) || standsForAll(source, mark))))) { reading.status = 'pending'; if (agreedOnly) why.push('agreed'); }
  else if ((until || dueHere || (said(DUE) && !anchored && !noun)) && !done) reading.status = 'due';
  else if ((marks.some((mark) => mark.meaning === PROMO && clauseOf(mark) === at && heard(mark) && !applied(mark) && !behindIt(mark)) || adverts > 1) && !(reading.balance || (firm && tail) || ((firm || tail) && !marks.some((mark) => mark.meaning === PROMO && !onTerms(mark))))) {
    reading.status = 'promo';
    if (marks.some((mark) => toldDone(mark) && clauseOf(mark) === at)) why.push('also-done');
  }
  // "누적이용금액 1,200,000원" beneath a purchase: what the card was used for so far has a sum of its own, and the payment stands above it.
  else if ((marks.some((mark) => { const led = placed.find((item) => item.figure.start >= mark.end); return mark.meaning === SUMMARY && heard(mark) && !behindIt(mark) && !(led && led !== chosen && led.role === SUMMARY); }) && !tail && !reading.balance && !monthsInterest) || tally || compared || addedUp) reading.status = 'informational';
  // "Payment of $1,286.58 posted on 09/14 for credit card 1950": the bill was paid, whichever side tells of it.
  else if (!doubted && !reading.unread && reading.principal && (((done || (noun && (anchored || strong || onlyCameBack))) && (reading.family === 'card-payment' || (!guessed && reading.direction !== 'unknown'))) || ledgerLine)) reading.status = 'posted';
  // "Netflix सब्सक्रिप्शन अब ₹249.00 प्रति माह है": what a month costs, and no payment.
  else if (!done && !tail && !reading.balance && here(SUBSCRIPTION) && A_MONTH.test(sentence)) { reading.status = 'informational'; why.push('notice'); }
  // "10월 결제대금 598,258원, 결제일 10/25": the card's bill with its day, and no word that it was paid.
  else if (!done && reading.family === 'card-payment' && marks.some((mark) => mark.meaning === DUE)) reading.status = 'due';
  else if (noun || done || (bare && (tail || clock))) reading.status = 'likely';
  else if (marks.some((mark) => mark.meaning === DUE)) reading.status = 'due';
  else reading.status = 'unknown';
  // "Kompra kanselá: Cg 32.50 di VAN DEN TWEEL a bolbe riba bo karchi", "DECATHLON ti ha rimborsato 49,90 € sulla carta *6340": a
  // shop gave it back. "Marco ti ha rimborsato 20 €" is a friend's.
  if (reading.direction === 'credit' && !fromPerson && (reading.family === 'unknown' || reading.family === 'transfer' || reading.family === 'purchase') &&
    (calledOffOrder || reasons.length > 0 || GOODS_BACK.test(sentence) || ((here(CARD) || shops.length > 0 || A_SHOP.test(sentence) || !!context.brand?.(source.slice(clauses[at].start, amount.start).trim().split(/\s+/).slice(0, 2).join(' ')) || !!context.brand?.(source.slice(clauses[at].start, amount.start).trim().split(/\s+/)[0])) &&
      marks.some((mark) => mark.meaning === CREDIT_DONE && clauseOf(mark) === at && heard(mark) && GIVEN_BACK.test(source.slice(mark.start, mark.end)))))) reading.family = 'refund';
  return reading;
};
