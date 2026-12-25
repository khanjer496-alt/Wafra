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
import { WORLD_COUNTRIES, WORLD_WORDS } from '@/lib/world-alert-data.generated';
import { namesDay } from '@/lib/world-days';
import { asciiDigits, foldText, foldWithMap } from '@/lib/world-fold';
import { saysItWentThrough, withoutGeneralNotes } from '@/lib/stated-outcome';
import { anothersMoney, asksToApprove, asksWhetherYou, cameBack, GOT_SENT, isPaperwork, isUndone, LAST_TIME, PAST_PERIOD, requestAt, saysNot, saysNotDone, titleUndoes, twoPayments, wasPutRight, WILL_BE, withoutAdvice } from '@/lib/world-alert-doubt';
import { scanWorldMoney, type WorldFigure, type WorldMoneyValue } from '@/lib/world-money';

/** What a vocabulary phrase means; the letters are the generated file's. */
type Meaning = string;
const DEBIT_DONE = 'd', CREDIT_DONE = 'c', DEBIT_NOUN = 'n', CREDIT_NOUN = 'h', NEUTRAL = 'z', NEUTRAL_DONE = 'Z', INTO_YOURS = 'w', RECEIPT = 'Y',
  PURCHASE = 'p', TRANSFER = 't', CASH = 'a', FEE = 'f', REFUND = 'r', SALARY = 's', BILL = 'b', TOPUP = 'u', SUBSCRIPTION = 'v', CASHBACK = 'k',
  LOAN = 'l', CARD_PAYMENT = 'y', INCOMING = 'i', OUTGOING = 'j', DEPOSIT = 'q', FAILED = 'X', PENDING = 'H', FUTURE = 'F', REQUEST = 'Q', CODE = 'O',
  PROMO = 'P', DUE = 'D', BALANCE = 'B', AVAILABLE = 'A', LIMIT = 'L', CARD = 'C', ACCOUNT = 'N', REFERENCE = 'R', SUMMARY = 'S', CONDITIONAL = 'I', THRESHOLD = 'T', TODAY = 'J', TAIL_BEFORE = 'E', NOTICE = 'W', SENDING = 'V', APPROVED = 'G', FINISHED = 'K', USED = 'M', ARRIVED = 'x',
  /** A refusing word inside what looks like a shop's name: "EMPORIO ESTORNO", "at CITY STORE DECLINED". */ DOUBTED = 'U';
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

interface Hit { from: number; to: number; langs: number[]; meanings: string[]; loose: number }
export interface WorldMark { start: number; end: number; from: number; to: number; meaning: Meaning; loose: number; /** "not", "will be" beside a finished word */ undoes?: true }

const wordStarts = (text: string, glued: (index: number) => boolean): number[] => {
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (!letter(ch)) { if (ch === '+' || ch === '-' || ch === '@' || ch === '#' || ch === '%') out.push(i); continue; }
    if (UNSPACED.test(ch)) { out.push(i); continue; }
    if (letter(text[i - 1]) && !UNSPACED.test(text[i - 1]) && !glued(i)) continue;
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

const findHits = (text: string, glued: (index: number) => boolean): Hit[] => {
  const words = vocabulary();
  const hits: Hit[] = [];
  for (const from of wordStarts(text, glued)) {
    const buckets = [words.get(text.slice(from, from + 2)), letter(text[from + 1]) ? undefined : words.get(text[from])];
    for (const bucket of buckets) {
      if (!bucket) continue;
      for (const entry of bucket) {
        if (!text.startsWith(entry.text, from)) continue;
        const to = from + entry.text.length;
        const last = text[to - 1];
        let tail = 0;
        if (letter(last) && !UNSPACED.test(last)) while (tail <= 6 && letter(text[to + tail]) && !UNSPACED.test(text[to + tail])) tail += 1;
        if (tail === 0) { hits.push({ from, to, langs: entry.langs, meanings: entry.meanings, loose: 0 }); continue; }
        if (entry.last < 4) { if (entry.last < 3 || !(last >= '\u0590' && last <= '\u06ff')) continue; }
        const langs: number[] = []; const meanings: string[] = [];
        const ending = text.slice(to, to + tail);
        entry.langs.forEach((lang, i) => { if (ENDINGS[lang].test(ending)) { langs.push(lang); meanings.push(entry.meanings[i]); } });
        if (langs.length) hits.push({ from, to, langs, meanings, loose: tail });
      }
    }
  }
  return hits;
};

/** The languages this message is written in: the best match, and any other nearly as good (two scripts, or mixed English). */
const spokenLanguages = (hits: readonly Hit[], country: string | null): Set<number> => {
  const score = new Array<number>(LANGS.length).fill(0);
  for (const hit of hits) hit.langs.forEach((lang, i) => { if (![...hit.meanings[i]].every((meaning) => SMALL.includes(meaning))) score[lang] += hit.to - hit.from; });
  // A country's own languages settle what a short alert could be in two (Dutch or Afrikaans, Croatian or Serbian).
  const local = new Set(((country && WORLD_COUNTRIES[country]?.split('~')[5]?.split('|')) || []).map((lang) => LANG.get(lang)));
  for (const lang of local) if (lang !== undefined) score[lang] *= 1.6;
  const best = Math.max(...score);
  // "$12.34 at Coles", "12,34 € bei REWE": nothing but a small word, which belongs to the country's own language.
  if (!best) return new Set([...local].filter((lang): lang is number => lang !== undefined));
  const english = LANG.get('en')!;
  return new Set(score.map((value, lang) => ({ value, lang })).filter(({ value, lang }) => value > 0 && value >= best * (lang === english ? 0.3 : !local.size || local.has(lang) ? 0.62 : 0.9)).map(({ lang }) => lang));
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
/** A word that means a payment only with what follows its figure: "وخصم 114 من محفظتك" takes money, "وخصم 20 على مشترياتك" is a discount. */
const AROUND_FIGURE: readonly (readonly [Meaning, RegExp])[] = [
  [CREDIT_DONE, /(?<=จาก[a-z]{2,6}\s?\/?\s?[x*]{0,4}-?\d{3,12}\s?)เข้า(?=\s?(?:บ\/ช|บช\.?|บัญชี)?\s?[x*]{1,4}-?\d{3,6}(?!\d))/gu],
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
const marksIn = (source: string, folded: string, at: readonly number[], country: string | null): WorldMark[] => {
  const text = oneAlphabet(folded.replace(LINK, (match) => ' '.repeat(match.length)));
  const upper = (index: number): boolean => /\p{Lu}/u.test(source[at[index]] ?? '');
  // "4:30 PMWithdraw Ksh4,000": a capital that starts a new word inside a run of letters.
  const hits = findHits(text, (index) => upper(index) && /\p{Ll}/u.test(source[at[index + 1]] ?? '') && upper(index - 1) && upper(index - 2));
  if (!hits.length) return [];
  const spoken = spokenLanguages(hits, country);
  const marks: WorldMark[] = [];
  const seen = new Set<string>();
  const english = LANG.get('en')!;
  for (const hit of hits) hit.langs.forEach((lang, i) => {
    // "Bal:", "Card", "Avl" stand in alerts of every language.
    const borrowed = !spoken.has(lang) && lang === english && !hit.loose && hit.to - hit.from >= 3;
    // A one-time code told in another script beside a Latin card line: "VISA ••4588 … 認証番号：123456".
    const foreignCode = !spoken.has(lang) && !hit.loose && hit.meanings[i].includes(CODE) && hit.to - hit.from >= 3 && text[hit.from] > '\u036f';
    if (!spoken.has(lang) && !borrowed && !foreignCode) return;
    if (!foreignCode && [...hit.meanings[i]].some((said) => FINISHES.includes(said))) {
      const undone = undoneBy(text, lang, hit.from, hit.to, /[KG]/.test(hit.meanings[i]));
      const key = undone && `${undone.from}:${undone.to}:${undone.meaning}`;
      if (undone && key && !seen.has(key)) { seen.add(key); marks.push({ start: at[undone.from], end: at[undone.to - 1] + 1, from: undone.from, to: undone.to, meaning: undone.meaning, loose: 0, undoes: true }); }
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
  return marks.filter((mark) => !(mark.loose && marks.some((other) => !other.loose && other.from === mark.from && other.to > mark.to))).filter((mark) => !marks.some((other) => other.from <= mark.from && other.to >= mark.to && other.to - other.from > mark.to - mark.from &&
    // "Merci d'avoir utilisé votre carte": here "avoir" is no credit note.
    other.meaning !== mark.meaning && ((GOVERNS.has(other.meaning) && !SMALL.includes(mark.meaning)) || (other.meaning === USED && mark.meaning === REFUND) || (SAYS_SIDE.has(other.meaning) && (SAYS_SIDE.has(mark.meaning) || mark.meaning === PENDING || mark.meaning === DUE || mark.meaning === PROMO || mark.meaning === PURCHASE || mark.meaning === LIMIT || mark.meaning === THRESHOLD || mark.meaning === BALANCE || (mark.meaning === CASHBACK && other.meaning === DEBIT_NOUN))) || (other.meaning === REFUND && mark.meaning === PURCHASE) || (other.meaning === PURCHASE && mark.meaning === PENDING))))
    .sort((a, b) => a.from - b.from || b.to - a.to);
};

/** What stands after "To:" or "at" in a name's place: "To: BARQ SAFE AND DEPOSIT CLIENT MONEY" reports no deposit. */
const IN_NAMES = 'dcnhijqkrsYXHFQPDWMx';
/** …but a word that undoes a payment is never taken for part of a name; one that only delays it, unless it ends the name. */
const UNDOING = 'Xr'; const DELAYING = 'HFQ';
/** Free text somebody typed: only what kind of payment it was may be read from it. */
const REMARKS = /(?<!\p{L})(?:desc(?:ription)?|narration|narrative|details|remarks?|memo|merchant|beneficiary|payee|note|reason|purpose|message|particulars|الوصف|البيان|ملاحظة|ملاحظات|الغرض|المستفيد|التاجر|описание|назначение|сообщение|concepto|descripci[oó]n|motivo?|libell[ée]|motif|verwendungszweck|descri[çc][ãa]o|causale|a[çc][ıi]klama|keterangan|berita|עבור|הערה|αιτιολογία|tytu[łl]em|zpráva(?: pro příjemce)?|zprava(?: prijemci)?|správa pre príjemcu|közlemény|omschrijving|mededeling|meddelande|melding|besked|viesti|призначення|коментар)\s?:/giu;
/** "ZARA'dan 3 taksitle … alışveriş yaptınız": how a purchase is paid off, no loan. "3. taksit" is a loan's third instalment. */
const withoutPlans = (source: string, found: WorldMark[]): WorldMark[] => {
  // "A $35.00 overdraft fee": what is charged for going over, and no limit.
  const marks = found.filter((mark) => !(mark.meaning === LIMIT && /^\s+(?:\p{L}+\s+){0,3}(?:fee|charge|interest)(?!\p{L})/iu.test(source.slice(mark.end, mark.end + 48))));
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
  String.raw`(?:[^.!?\n]|[.](?=\S))*(?<!\p{L})(?:posted|applied|charged|processed|booked)(?:\s+to)?\s*$`, 'iu');
/** "Ny betalning: 456,00 kr hos WILLYS" is paid at a shop, though the word is also a transfer; "Ayşe Yılmaz hesabına" is another person's account, "hesabına" alone the reader's. */
const withNeighbours = (source: string, marks: WorldMark[]): WorldMark[] => {
  const atShop = marks.some((mark) => mark.meaning === 'm' && /^hos$/i.test(source.slice(mark.start, mark.end)) && /^\s+[\p{Lu}\d]/u.test(source.slice(mark.end, mark.end + 3)));
  // Bónus is the big supermarket of Iceland and the Faroes; no language writes its "bonus" with that accent.
  return marks.filter((mark) => !/^bónus$/iu.test(source.slice(mark.start, mark.end))).map((mark) => {
    const word = source.slice(mark.start, mark.end);
    if (atShop && mark.meaning === TRANSFER && /betaln?ing/iu.test(word)) return { ...mark, meaning: PURCHASE };
    // "Reintegro de 100,00 EUR en cajero": cash taken out. Everywhere else a "reintegro" is money given back.
    if (mark.meaning === CREDIT_NOUN && /^reintegro/iu.test(word) && marks.some((other) => other.meaning === CASH && other.start >= mark.end && other.start - mark.end <= 60)) return { ...mark, meaning: DEBIT_NOUN };
    if (mark.meaning === INTO_YOURS && WRITTEN_TO.test(source.slice(0, mark.start))) return { ...mark, meaning: 'o' };
    if (mark.meaning === CREDIT_DONE && WRITTEN_TO.test(source.slice(0, mark.end))) return { ...mark, meaning: NEUTRAL_DONE };
    // "Cobrança de R$ 45,60 de CARREFOUR paga com seu cartão": a charge that was paid asks for nothing.
    if (mark.meaning === REQUEST && /^cobran[çc]a$/iu.test(word) && /^[^.!?\n]*(?:\d[.,]\d[^.!?\n]*)*(?<!\p{L})(?:pag[ao]|quitada)(?!\p{L})(?!\s+(?:agora|até|em|no))/iu.test(source.slice(mark.end))) return { ...mark, meaning: BILL };
    return mark.meaning === INTO_YOURS && /^hesab[ıi]na$/iu.test(word) && /\p{Lu}[\p{L}.'’-]+\s+\p{Lu}[\p{L}.'’-]+\s+$/u.test(source.slice(0, mark.start)) && !/ban[kc]\p{L}*\s+$/iu.test(source.slice(0, mark.start)) ? { ...mark, meaning: 'o' } : mark;
  });
};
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
const outsideNames = (source: string, marks: readonly WorldMark[]): WorldMark[] => {
  const labels = marks.filter((mark) => /^\s?:/.test(source.slice(mark.end, mark.end + 2)));
  const mixed = (source.match(/\p{Ll}|\p{Lo}/gu) ?? []).length >= 8;
  const zones: [from: number, to: number, cue: Meaning][] = [];
  const shopRuns: [number, number][] = [];
  for (const mark of marks) {
    if (!'mgo'.includes(mark.meaning)) continue;
    if (labels.includes(mark)) {
      const line = source.indexOf('\n', mark.end);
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
  const lineEnd = (from: number): number => { const line = source.indexOf('\n', from); return line < 0 ? source.length : line; };
  const typed = [...source.matchAll(REMARKS)].map((match): [number, number] => { const from = match.index! + match[0].length; const sentence = /[.!?]\s+(?=\p{Lu})/u.exec(source.slice(from)); return [from, Math.min(lineEnd(from), labels.find((other) => other.start >= from)?.start ?? source.length, sentence ? from + sentence.index : source.length)]; });
  // "at EL CORTE INGLES", "presso DA MARIO", "at TOTAL SANDTON": a small word or a label with more of the name behind it.
  const led = (mark: WorldMark): boolean => /^[mgoeSJf]$/.test(mark.meaning) && mark.meaning !== 'C' && source.slice(mark.start, mark.end) === source.slice(mark.start, mark.end).toUpperCase() &&
    /^[ \u00a0]\p{Lu}{2}/u.test(source.slice(mark.end, mark.end + 3)) && !marks.some((other) => 'CNBALRab'.includes(other.meaning) && other.start === mark.end + 1) && shopRuns.some(([from, to]) => mark.start >= from && mark.end <= to);
  return marks.filter((mark) => !led(mark) && !((IN_NAMES + 'LBA').replace(/[rs]/g, '').includes(mark.meaning) && typed.some(([from, to]) => mark.start >= from && mark.end <= to))).flatMap((mark) => {
    // "Online Purchase … At: RELOAD CAFE", "with THE TRANSFER STATION": a word of the shop's name moves no money between accounts.
    if ([TRANSFER, TOPUP, SENDING, NEUTRAL].includes(mark.meaning)) {
      const name = zones.find(([from, to, cue]) => cue !== 'g' && mark.start >= from && mark.start < to);
      return name && (/\p{L}/u.test(source.slice(name[0], mark.start)) || marks.some((other) => 'pn'.includes(other.meaning) && !zones.some(([from, to]) => other.start >= from && other.start < to))) ? [] : [mark];
    }
    // "with CARE CREDIT on Oct 11": the words "credit on" begin in the name and end behind it. "on 10/10/2026. POS purchase": no name.
    const zone = (IN_NAMES + BILL).includes(mark.meaning) ? zones.find(([from, to]) =>
      mark.start >= from && (mark.end <= to || (mark.start < to && /\p{L}/u.test(source.slice(from, mark.start))))) : undefined;
    if (!zone) return [mark];
    // "Purchase Refund Amount: 7.89 SAR At: REFUND STORE": the alert has said it itself.
    if (mark.meaning === REFUND && marks.some((other) => other.meaning === REFUND && !zones.some(([from, to]) => other.start >= from && other.end <= to))) return [];
    return UNDOING.includes(mark.meaning) || (DELAYING.includes(mark.meaning) && !/[\p{L}\d]/u.test(source.slice(mark.end, zone[1]))) ? [{ ...mark, meaning: DOUBTED }] : [];
  });
};

/* ── clauses ────────────────────────────────────────────────────────────── */

const SHORTENED = /^(?:approx|incl|excl|avail|trans|trxn|purch|appro?x|curr|avlbl|equiv)$/;
/** What a new sentence of an alert opens with: "at ROMEO S. So far this month", "à LA CAVE B. Solde". */
const NEXT_SENTENCE = /^\. (?:so|your|you|not|if|call|avl|avail|available|bal|balance|thank|thanks|sms|for|reply|visit|don'?t|wasn'?t|question|questions|contact|si|saldo|disponible|disponibil|disponivel|nicht|falls|solde|sold|kontostand|se|nao|caso|ihr|votre|su|tu|seu|zostatok|zustatek|baki|sisa|jika|kalan)(?![\p{L}\d])/u;
const clausesOf = (text: string, capital: (index: number) => boolean, endsFigure: (index: number) => boolean): { from: number; to: number }[] => {
  const out: { from: number; to: number }[] = [];
  let from = 0;
  const close = (to: number) => { if (text.slice(from, to).trim()) out.push({ from, to }); from = to; };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\n' || ch === ';' || ch === '|' || ch === '!' || ch === '?' || ch === '؟' || ch === '？' || ch === '！' || ch === '।' || ch === '።' || ch === '။' || ch === '。' || ch === '•') { close(i + 1); continue; }
    if (ch !== '.') continue;
    const next = text[i + 1] ?? ' ';
    if (next !== ' ' && next !== '\n') continue;
    // Thai ends no sentence with a dot: "1,200.00บ. โอนจาก …" is one.
    if (/\p{Script=Thai}/u.test(text[i - 1] ?? '')) continue;
    // "Household wrap ... is successfully": trailing dots inside a sentence.
    if (text[i - 1] === '.' && letter(text[i + 2]) && !capital(i + 2)) continue;
    const word = /([\p{L}\p{M}]*)$/u.exec(text.slice(Math.max(0, i - 20), i))![1];
    // "Rs. 500", "nr. 12", "avl. bal" are one clause; "50 Kč. Zůstatek" is two.
    const abbreviated = word.length > 0 && (word.length <= 4 || SHORTENED.test(word)) && !endsFigure(i) && !UNSPACED.test(word) && !(word.length > 2 && capital(i + 2) && !SHORTENED.test(word)) &&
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
  /** Whether a name is a business the app knows in this country (brand-categories.ts). */
  brand?: (name: string) => boolean;
}

/** The last digits of the card or account an alert names: "*1234", "XX1234", "ending in 1234", "card 1234". */
const MASKED = /(?:[*•●·∗＊#…⁎]|(?<![\p{L}])[xX]{1,}|\.{2,})[\s-]{0,2}(\d{3,6}|(?<=[*•●xX]{3}\s?)\d{7,12})(?!\d|[.,]\d)|(?<!\d)\d{2,6}[*•●xX]{2,}(\d{2,5})(?!\d)/u;
/** "VISA4821 10:15 Покупка", "МИР5493", "ECMC0021", "счёт7306": the card's kind and its digits in one word. */
const SCHEME_DIGITS = /(?<![\p{L}\d])(?:visa|mir|мир|ecmc|mastercard|maestro|electron|сч[её]т|карта)[-*]?(\d{4})()(?!\d|[.,]\d)/iu;
/** "삼성7790승인취소", "KB국민카드(1234)승인", "[현대카드] 1234 승인": Korean card names stand against their digits. */
const KOREAN_CARD = /(?:삼성|신한|현대|롯데|하나|우리|국민|KB|농협|NH|비씨|BC|씨티|카카오|토스|케이|기업|IBK|수협|광주|전북|제주|신협|우체국)(?:카드|체크|신용|뱅크){0,2}\s?[)\]]?\s?[([]?(\d{4})()[)\]]?(?=\s?(?:체크|신용)?(?:승인|취소|사용|결제|출금))/u;
/** "จากBBLA/x118204เข้าx735190": from an account at a named bank into one that needs no bank's name, the reader's. */
const THAI_INTO = /(?<=จาก[A-Za-z]{2,6}\s?\/?\s?[xX*]{0,4}-?\d{3,12}\s?)เข้า\s?(?:บ\/ช|บช\.?|บัญชี)?\s?[xX*]{1,4}-?(\d{3,6})(?!\d)/u;
const readTail = (source: string, marks: readonly WorldMark[]): { digits: string; start: number; end: number; kind: 'card' | 'account' } | null => {
  const near = (from: number, to: number): 'card' | 'account' => {
    const words = marks.filter((mark) => (mark.meaning === CARD || mark.meaning === ACCOUNT) && mark.start < to + 24 && mark.end > from - 48);
    const best = words.reduce<WorldMark | null>((a, b) => { const d = (mark: WorldMark) => (mark.end <= from ? from - mark.end : mark.start >= to ? mark.start - to + 12 : 0); return !a || d(b) < d(a) ? b : a; }, null);
    return best?.meaning === ACCOUNT ? 'account' : 'card';
  };
  // "*165*S*5000 RWF": a menu's code and then the money, no masked card.
  const text = asciiDigits(source).replace(/(?<![\d*])\*\d{3}\*\p{Lu}\*/gu, (code) => ' '.repeat(code.length));
  const into = THAI_INTO.exec(text);
  if (into) { const start = into.index + into[0].length - into[1].length; return { digits: into[1].slice(-4), start, end: start + into[1].length, kind: 'account' }; }
  const masked = MASKED.exec(text) ?? SCHEME_DIGITS.exec(text) ?? KOREAN_CARD.exec(text);
  if (masked) { const digits = masked[1] ?? masked[2]; const start = masked.index + masked[0].length - digits.length; return { digits: digits.slice(-4), start, end: start + digits.length, kind: near(start, start + digits.length) }; }
  for (const mark of marks) {
    // "From: 8001", "من:2222": the accounts of a labelled alert.
    const labelled = 'go'.includes(mark.meaning) && /^\s?:/.test(source.slice(mark.end, mark.end + 2));
    if (mark.meaning !== TAIL_BEFORE && mark.meaning !== CARD && mark.meaning !== ACCOUNT && !labelled) continue;
    const after = (mark.meaning === TAIL_BEFORE ? /^[\s:.()#-]{0,3}(?:[\p{L}\u0640]{1,4}[\s:.]{1,2})?(\d{3,5})(?![\d]|[.,:/]\d)/u : /^[\s:.()#-]{0,4}(\d{3,4})(?![\d]|[.,:/]\d)/).exec(text.slice(mark.end, mark.end + 14));
    if (after) { const start = mark.end + after[0].length - after[1].length; return { digits: after[1].slice(-4), start, end: start + after[1].length, kind: labelled ? 'account' : near(start, start + after[1].length) }; }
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
/** A line or label that is only "Credit", "DR", "Txn: Debit", or opens the amount: "Debit INR 109.00". */
const SIDE_HEADING = /(?:^|[\n|;]|[.!:]\s)\s*(?:(?:txn|tran|trans|transaction|alert)\s*(?:type)?\s*[:\-]?\s*|type\s*[:\-]\s*|tipo\s*[:\-]\s*)?(credit|debit|cr|dr|credited|debited|cr[eé]dito|d[eé]bito|cr[eé]dit|d[eé]bit|kredit|debet|reverse|reversal|refund|return|خصم|إيداع|ايداع|سحب|مدين|دائن)\s*(?:alert|transaction|advice|am(?:oun)?t|account(?=\s*\n))?\s*[!.]?\s*(?=[\n|:;]|$|(?:[a-z]{1,3}\.?|₹|₦|€|£|\$)?\s?\d[\d,]*[.,]\d\d)/iu;
/** "Cheque deposits in A/C are subject to clearing", under an alert about something else: true of every cheque, not of this money. */
const CHEQUES = /\b(?:(?:cheque|check|chq)\s+deposits|deposits\s+(?:by|of)\s+cheques?|cheques|chqs)\b[^.\n]{0,40}$/i;
const standsForAll = (source: string, mark: WorldMark): boolean => {
  const lead = CHEQUES.exec(source.slice(Math.max(0, mark.start - 70), mark.start));
  return !!lead && !/\b(?:cheques?|checks?|chqs?|clg|cts)\b/i.test(source.slice(0, mark.start - lead[0].length));
};
/** Any full or two-part day, in digits or with a month name. */
const DAY = /(?<!\d)(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}[./-]\d{1,2}[./-]\d{1,2}|\d{1,2}(?:st|nd|rd|th|\.)?[\s-]\p{L}{3,10}\.?,?[\s-](?:20)?\d{2}|\p{L}{3,10}\.?\s\d{1,2},?\s20\d{2})(?!\d)/u;
/** "до 20.01.2018", "by 5 October": a day still to come. */
const UNTIL = /(?<!\p{L})(?:до|by|before|until|bis(?: zum)?|avant le|jusqu'au|hasta el|antes del?|até|entro il|do|tot|senast|inden)\s(?:the\s)?\d{1,2}(?:st|nd|rd|th)?(?:[./-]\d{1,2}(?!\d)|\s\p{L}{3,9})/iu;
const same = (a: WorldMoneyValue, b: WorldMoneyValue): boolean => a.currency === b.currency && a.minorUnits === b.minorUnits;

/** "Your payment of 612.38 … was received": the customer paid, with the amount standing inside the phrase. */
const RECEIVED_PAYMENT = /\bpayment\b[^\n]{0,60}?\breceived\s+(?:towards?|for|against|on)\s+(?:your|ur|the)\b|\b(?:your|the)?\s?(?:[\w-]+ )?payment\b[^\n]{0,90}?\b(?:was|has been|have been|is) (?:successfully )?(?:received|posted|applied|credited(?! to))\b(?! (?:to|in|into) your (?:account|a\/c|wallet))|\bpaiement\b[^\n]{0,90}?a (?:bien )?[ée]t[ée] re[çc]u|\bpago\b[^\n]{0,90}?(?:fue|ha sido) recibido|\bpagamento\b[^\n]{0,90}?(?:foi|è stato) (?:recebido|ricevuto)|\bzahlung\b[^\n]{0,90}?(?:ist|wurde) (?:bei uns )?(?:eingegangen|erhalten)/iu;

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
const AMOUNT_LABEL = /(?<!\p{L})(?:amount|amt|monto|importe|valor|montant|betrag|importo|tutar|jumlah|kwota|bedrag|belopp|bel[øo][bp]|сумма|сума|(?:ال)?مبلغ|金额|金額|금액)\s?[:：]\s?$/iu;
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
    if (charge && nearest && nearest.meaning !== FEE && !/^\s*[:=]/.test(source.slice(charge.end))) return placed(FEE, FEE, charge);
    // "Total repayment of ₦52,650.00 is due on 09 Nov": still to be paid, whatever noun stands before it.
    const owed = marks.find((mark) => mark.meaning === DUE && mark.start >= figure.end && mark.start < clauses[clause].end && /^\s?$/.test(source.slice(figure.end, mark.start)));
    if (owed && nearest && !'dcZ'.includes(nearest.meaning)) return placed(DUE, DUE, owed);
    // "… e ricevuto 0,45 € di Cashback", "0.45 in rewards".
    const bonus = marks.find((mark) => mark.meaning === CASHBACK && mark.start >= figure.end && /^\s?(?:(?:di|de|of|als|as|in|van|af|av|w|en)\s)?$/iu.test(source.slice(figure.end, mark.start)));
    if (bonus) return placed(CASHBACK, CASHBACK, bonus);
    if (nearest) {
      const at = left.filter((mark) => mark.end === nearest.end);
      const side = at.find((mark) => (SIDES + LIMIT).includes(mark.meaning));
      const move = at.find((mark) => MOVES.includes(mark.meaning));
      const verb = marks.find((mark) => mark.start >= figure.end && mark.start <= figure.end + 2 && (mark.meaning === DEBIT_DONE || mark.meaning === CREDIT_DONE));
      if (side && 'BA'.includes(side.meaning)) {
        // "Balance ₹1,000 has been added", "SD TK 0071… -1,250,000VND": the movement stands beside the word, not under it.
        // …but "The balance on your a/c ~4415 was EUR 214.66CR" is the balance's own column.
        if (verb && !/[:=]/.test(source.slice(side.end, figure.start)) && !/^(?:cr|dr)$/i.test(source.slice(verb.start, verb.end))) return placed('m', verb.meaning);
        // …unless no other balance is printed: "Neuer Saldo zu Konto xxx253: -48,14" is an overdrawn account.
        if (figure.sign !== 0 && /\d/.test(source.slice(side.end, figure.start)) && next && marks.some((mark) => 'BA'.includes(mark.meaning) && mark.start >= figure.end)) return placed('m', figure.sign < 0 ? OUTGOING : INCOMING);
      }
      if (side && !(move && (side.meaning === FEE || side.meaning === REFERENCE))) return placed(side.meaning, side.meaning, side);
      // "Fee charged: 0.90", "TAX deducted 1.20": the verb belongs to the fee.
      if (move && 'dZz'.includes(move.meaning) && left.some((mark) => mark.meaning === FEE && mark.start < move.start && mark.end <= move.start + 1 && /^[\s:(]*(?:ال)?$/.test(source.slice(mark.end, move.start)))) return placed(FEE, FEE);
      if (move?.meaning === CASHBACK && left.every((mark) => mark.meaning === CASHBACK || mark.end <= nearest.start - 24)) return placed(CASHBACK, CASHBACK, move);
      if (move) {
        // "Available balance after your purchase is 500": the noun does not own the figure.
        const done = left.some((mark) => mark.meaning === DEBIT_DONE || mark.meaning === CREDIT_DONE);
        const owner = left.find((mark) => 'BALDS'.includes(mark.meaning));
        if (!done && owner && !/[,:]/.test(source.slice(owner.end, figure.start))) return placed(owner.meaning, owner.meaning);
        return placed('m', move.meaning, null, move);
      }
    }
    const right = marks.find((mark) => mark.start >= figure.end - 1 && mark.end <= ceiling && (MOVES + SIDES + LIMIT).includes(mark.meaning));
    if (right) {
      const gap = source.slice(figure.end, right.start);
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
const OPENS_A_SENTENCE = /^(?:az?|siz\p{L}{0,3}|сіз\p{L}{0,3}|сиз\p{L}{0,3}|you|vous|sie|вы|вам|ви|із|з|у|on|the|der|die|das|ein|eine|en|ett|et|een|het|uma?|una?)$/iu;
const eitherReading = (source: string, figure: WorldFigure, marks: readonly WorldMark[], titleEnd = 0): WorldFigure => {
  if (!figure.apart) return figure;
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
    const count = Number(/(?<![\d.,])(\d{1,2})\s?[xX×]\s?(?:(?:de|of|di|von|van|à|a)\s)?$/u.exec(source.slice(Math.max(0, part.figure.start - 12), part.figure.start))?.[1] ?? 0);
    const one = part.figure.readings[0];
    if (count < 2 || !one) continue;
    const whole = placed.find(({ figure }) => figure !== part.figure && figure.readings[0]?.currency === one.currency && Math.abs(Number(figure.readings[0].minorUnits) - count * Number(one.minorUnits)) <= count);
    if (whole) return placed.map((item) => (item === part ? { ...item, role: SUMMARY, owner: SUMMARY, by: null } : item === whole ? { ...item, role: 'm', owner: part.owner, verb: part.verb } : item));
  }
  return placed;
};

export const readWorldAlert = (told: string, context: WorldReadContext): WorldReading | null => {
  // "Never share your PIN or OTP" stands under every alert and says nothing about this one.
  const source = withoutAdvice(withoutGeneralNotes(told));
  const { text, at } = foldWithMap(source);
  const found = scanWorldMoney(source, context);
  if (!found.length) return null;
  const every = marksIn(source, text, at, context.country);
  const shops = shopWords(source, every, found, context);
  // To everything that follows, a shop's words are letters without a meaning: "Grab S$12.50" offers nothing, "FAMILY DOLLAR 1234" is no money.
  const plain = shops.reduce((rest, { start, end, status }) => (status === false ? rest : rest.slice(0, start) + rest.slice(start, end).replace(/[\p{L}\p{Nd}]/gu, (sign) => (/\p{Lu}/u.test(sign) ? 'Q' : 'q')) + rest.slice(end)), source);
  // "en REVISION TECNICA", "en CAMINO REAL": the word before the name may be read into a phrase with it.
  const said = every.filter((mark) => !shops.some(({ start, end, status, from = start }) => mark.start >= from && mark.end > start && mark.end <= end && (status || !(status === false ? 'XrHFQOPDU' : 'XrHFQO').includes(mark.meaning))));
  const marks = withApproved(plain, withoutPlans(plain, withNeighbours(plain, outsideNames(plain, said))));
  const figures = shops.some(({ start, end }) => found.some((figure) => figure.start < end && figure.end > start)) ? scanWorldMoney(plain, context) : found;
  if (!figures.length) return null;
  const scanned = figures.map((figure) => (figure.apart && isThousands(figure) ? figure : eitherReading(plain, figure, marks, context.titleEnd)));
  const clauses = clausesOf(text, (index) => /\p{Lu}/u.test(source[at[index]] ?? ''), (index) => scanned.some((figure) => figure.unit !== null && figure.end === at[index])).map(({ from, to }) => ({ start: at[from], end: at[to] }));
  return decide(plain, context, marks, shops, clauses, wholeOfParts(plain, placeFigures(plain, scanned, marks, clauses)));
};

const SIDE: Readonly<Record<string, 'debit' | 'credit'>> = { [DEBIT_DONE]: 'debit', [DEBIT_NOUN]: 'debit', [PURCHASE]: 'debit', [CASH]: 'debit', [FEE]: 'debit', [BILL]: 'debit', [SUBSCRIPTION]: 'debit', [OUTGOING]: 'debit',
  [CREDIT_DONE]: 'credit', [CREDIT_NOUN]: 'credit', [REFUND]: 'credit', [SALARY]: 'credit', [CASHBACK]: 'credit', [INCOMING]: 'credit', [DEPOSIT]: 'credit' };
const WEIGHT: Readonly<Record<string, number>> = { [DEBIT_DONE]: 3, [CREDIT_DONE]: 3, [DEBIT_NOUN]: 2, [CREDIT_NOUN]: 2, [INCOMING]: 2.5, [OUTGOING]: 2.5, [PURCHASE]: 2, [CASH]: 2, [FEE]: 1, [REFUND]: 2.5, [SALARY]: 2.5, [BILL]: 1.5, [SUBSCRIPTION]: 1.5, [CASHBACK]: 1.2, [DEPOSIT]: 2 };
/** "С карты *1234", "z konta *1234", "*1234 kartadan": the words for "from" that are too short, or too much part of the noun, to be in the vocabulary. */
const FROM_CARD = /(?<!\p{L})(?:со?|з|зі|із|s|sa|so|z|ze|iz)\s+(?:(?:ваш|тво|мо|vaš|tvoj|moj|twoj)\p{L}*\s+)?(?:карт|сч[её]т|рахунк|сметк|računa|račun|kartic|kart|účtu|kont|rachunk)\p{L}*\s*(?:№|nr\.?|br\.?)?\s*[*•·xX.…#]*\s?\d{2,6}|\d{3,6}\s+(?:nolu\s+|numaralı\s+|raqamli\s+|nömrəli\s+)?(?:hesab|hesap|kart|hisob)\p{L}*[dt][ae]n(?!\p{L})/iu;
/** "To your account", "a tu cuenta", "auf Ihr Konto", "на вашу карту". */
const YOURS = /(?<!\p{L})(?:your|my|mi|tu|su|mon|votre|ton|sua|seu|teu|tua|tuo|suo|ihr\p{L}{0,2}|dein\p{L}{0,2}|mein\p{L}{0,2}|je|uw|jouw|din|ditt?|twoj\p{L}*|twój|swoj\p{L}*|vaš\p{L}*|tvoj\p{L}*|tvůj|ваш\p{L}*|тво\p{L}+|мо\p{L}{1,2}|anda|kamu|bạn|quý\s+khách)(?!\p{L})|(?:nız|niz|nuz|nüz|ınıza|inize|unuza|ünüze|ınızdan|inizden)(?!\p{L})/iu;
/** A shop agent's till and a pension fund's note are not the reader's own spending or income. */
const NOT_THEIRS = /\bfloat\s+balance\b|\b(?:epf|pf|nps|apy|pran)\b[^\n]{0,60}\bcontribution\b|\bcontribution\b[^\n]{0,80}\b(?:credited|received)\b/iu;
/** "Paid … to your credit card" and "AutoPay of … to your Visa" pay the card's bill. "Charged to your credit card" buys something. */
const PAYS_CARD = /\b(?:paid|payment|repaid|repayment|auto-?pay)\b[^\n;]{0,70}?\b(?:to|into|towards?)\s+(?:(?:your|ur|the|my)\s+(?:[\p{L}&.'-]+\s+){0,4}?(?:credit\s*card|visa|master\s?card|amex|american express|discover)|(?:(?!(?:with|by|using|via|on|from|at|through)\s)[\p{L}&.'-]+\s+){0,2}?credit\s*card)\b|\bpayment\b[^\n;]{0,70}?\b(?:posted|credited|applied|received)\b[^\n;]{0,60}?\b(?:to|for|on)\s+(?:[\p{L}&.'-]+\s+){0,3}?credit\s*card\b|(?:سداد|دفع|[إا]يداع)[^\n]{0,60}?(?:في|فى|إلى|الى|على|ل)\s*بطاق\p{L}*\s+(?:ال)?[اإ]ئتماني|(?<!\p{L})(?:(?:abono|pago|traspaso|transferencia)[^\n;]{0,60}?\s(?:a|de|en)\s(?:tu|su|la|mi)\starjeta(?:\sde\scr[eé]dito)?[^\n;]{0,40}?\sdesde\s(?:tu|su|la|mi)\scuenta|pagamento[^\n;]{0,60}?\s(?:da|de)\s(?:sua\s)?fatura\s(?:do|de|no)\s(?:seu\s)?cart[aã]o|(?:remboursement|paiement|r[eè]glement)\s(?:du solde\s)?de\svotre\scarte\sde\scr[eé]dit|paiement[^\n;]{0,60}?\sre[cç]u\s(?:sur|pour)\svotre\scarte|pagamento[^\n;]{0,60}?\s(?:saldo|estratto conto)[^\n;]{0,30}?carta\sdi\scredito|(?:zahlung|r[uü]ckzahlung|[uü]berweisung)[^\n;]{0,60}?\s(?:auf|an)\s(?:ihre|deine|die)\skreditkarte|(?:betaling|aflossing|overboeking)[^\n;]{0,60}?\snaar\s(?:je|uw|de)\s(?:creditcard|kredietkaart)|kredi\skart[ıi]\p{L}*\s(?:bor[cç]|ekstre)\p{L}*[^\n;]{0,60}?(?:[oö]de|tahsil|yat[ıi]r)|(?:погашен|оплат)\p{L}*[^\n;]{0,40}?(?:задолженност|долг|заборгован)\p{L}*[^\n;]{0,20}?карт)/iu;
/** "Payment of ₹12,400 to HDFC Bank card 1234", "Bill payment … for SBI Card 1234" (CRED, PhonePe): behind "to" stands who issued the card. */
const PAYS_ISSUER = /(?<!\p{L})(?:payment|paid|repaid|repayment)\b[^\n;]{0,60}?\b(?:to|for|towards?)\s+(?:your\s+|ur\s+)?(?:hdfc|icici|sbi|axis|kotak|idfc|rbl|yes|indusind|federal|au|bob(?:card)?|pnb|canara|union|hsbc|citi|amex|american\s+express|standard\s+chartered|dbs|onecard|chase|capital\s+one|discover|barclay(?:s|card)|maybank|cimb|[\p{L}&.'-]{2,20}\s+bank)\s+(?:(?:bank|first|small|finance|mahindra)\s+){0,3}(?:\p{L}+\s+){0,2}?(?:credit\s+)?card\b/iu;
/** "Payment received AED 300.00 using your debit card": the customer's own card paid the shop. "… towards your card" pays the card. */
const PAID_BY_CARD = /\bpayment\b[^\n]{0,60}?\breceived\b(?![^\n]{0,60}?\b(?:towards?|to|into|in|on|against|for)\s+(?:your|ur|the)\s+(?:\p{L}+\s+){0,3}?card\b)[^\n]{0,60}?\b(?:using|with|by|via|through)\s+(?:your\s+|ur\s+|the\s+)?(?:\p{L}+\s+){0,2}?card\b/iu;
/** "Salary … paid to employee RAJESH KUMAR from your business account": told to the one who pays the wages. */
const PAYS_WAGES = /(?<!\p{L})(?:(?:to|for)\s(?:your\s|the\s)?(?:employees?|staff)|(?:a|para)\s(?:tu|su|tus|sus|el|la|los)?\s?(?:emplead[oa]s?|trabajador(?:a|es|as)?)|(?:ao|à|aos|às|para)\s(?:o\s|a\s)?(?:seus?\s|suas?\s)?(?:funcion[áa]ri[oa]s?|colaborador(?:a|es|as)?)|(?:à|a|aux|de|pour)\s(?:votre|vos)\s(?:salari[ée]|employ[ée])\p{L}*|(?:al|ai|alla)\s(?:tuo\s|suo\s|tuoi\s|suoi\s)?dipendent[ei]|(?:an|für)\s(?:ihren?\s|deinen?\s|den\s)?mitarbeiter\p{L}*|aan\s(?:uw\s|je\s)?(?:medewerker|werknemer)s?|(?:сотрудник|работник|працівник)(?:у|ам|ові|а)|(?:[çc]al[ıi][şs]an|personel)(?:[ıi]n[ıi]za|a|e)|kepada\s(?:karyawan|pekerja)|(?:from|desde|da|depuis|dal|dalla|von|vom|van)\s(?:your\s|the\s|la\s|tu\s|su\s|sua\s|votre\s|le\s|ihrem\s|deinem\s|uw\s|je\s|suo\s|tuo\s)?(?:business\s(?:a\/c|acc|acct|account)|cuenta\s(?:de\s)?empresa|conta\s(?:pj|empresarial|da\sempresa)|compte\s(?:pro|professionnel|entreprise)|conto\saziendale|gesch[äa]ftskonto|zakelijke\srekening))(?!\p{L})|(?:إلى|الى|لل?)\s?(?:ال)?موظف|من\sحساب\s(?:الشركة|الشركه|المنشأة|المنشاة|المؤسسة)/iu;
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
const FROM_YOU = /(?<!\p{L})(?:from you(?!r)|de voc[êe]s?|de (?:ti|usted(?:es)?)|de (?:vous|toi|(?:ta|votre) part)|da te|von (?:dir|ihnen|euch)|van (?:jou|u)|od (?:ciebie|pan[ai]|pa[ńn]stwa)|(?:от|від) (?:вас|тебя|тебе)|sizden|senden|dari (?:anda|kamu)|daripada anda|t[ừu] b[ạa]n)(?!\p{L})|من[كّ](?:م)?(?![\u0620-\u064a])|从您|從您|來自您|来自您/iu;
/** "You've successfully sent …", "Du hast 50,00 € an Konto 9012 gesendet": the reader did it, with other words between the two halves. */
const YOU_SENT = /(?<!\p{L})(?:you(?:['’]ve|\s+have)?\s+(?:(?:successfully|just|already|now|recently)\s+){1,2}(?:sent|transferr?ed|wired|remitted|paid)|(?:du hast|sie haben|hast du|haben sie)(?!\p{L})(?:(?!\.\s)[^!?\n]){0,90}?(?<!\p{L})(?:gesendet|gesandt|geschickt|(?:ü|ue|u)berwiesen|transferiert|(?:be|ge)zahlt)|(?:je hebt|jij hebt|u hebt|u heeft)(?!\p{L})(?:(?!\.\s)[^!?\n]){0,90}?(?<!\p{L})(?:gestuurd|verstuurd|verzonden|overgemaakt|overgeboekt|betaald)|(?:vous avez|tu as)\s+(?:(?:bien|déjà|deja|correctement)\s+){1,2}(?:envoy|vir|transf[ée]r|pay)[ée]e?s?|hai\s+(?:(?:appena|già|gia|correttamente)\s+){1,2}(?:inviato|trasferito|bonificato|pagato))(?!\p{L})|(?<!회원|고객)님(?:에게|께)\s?[^\n]{0,30}?(?:을|를)?\s?(?:보냈|송금했|이체했)|[您你](?:已)?(?:成功)?(?:尾[号號]\d{3,4}[^，,。\n向]{0,30})?向[^，,。\n]{0,40}?(?:转账|轉賬|轉帳|汇款|匯款|转出|轉出|付款|支付)/iu;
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
  String.raw`(?:hat|haben)\s+(?:dir|ihnen|euch)\s+¤\s+(?:gesendet|gesandt|geschickt|(?:ü|ue|u)berwiesen|gezahlt|transferiert)`,
  String.raw`¤\s+(?:(?:is|zijn|werd|werden)\s+)?(?:naar|aan|na)\s+(?:jou|je|u)\s+(?:overgemaakt|overgeboekt|gestuurd|verstuurd|verzonden|betaald|gestort|oorgeplaas|oorbetaal|gestuur)`,
  String.raw`heeft\s+(?:je|jou|u)\s+¤\s+(?:gestuurd|verstuurd|overgemaakt|overgeboekt|betaald)`, String.raw`het\s+vir\s+jou\s+¤\s+(?:gestuur|oorgeplaas|oorbetaal|betaal)`,
  // the Nordic languages and Finnish
  String.raw`(?:skickat|swishat|betalat|överfört|sendt|overført|betalt|vippset|vippet)\s+(?:¤\s+(?:till?)\s+(?:dig|deg)(?!\p{L})|(?:dig|deg)\s+¤)`,
  String.raw`¤\s+(?:(?:har|er|ble|blev|blei)\s+)?(?:skickats|swishats|betalats|överförts|sendt|overført|betalt|vippset|vippet)\s+till?\s+(?:dig|deg)(?!\p{L})`,
  String.raw`(?:(?:lähetti|siirsi|maksoi)\s+sinulle|(?:sinulle|teille)\s+(?:on\s+)?(?:lähet|siirre|makse)\p{L}*)\s+¤`,
  // French, Spanish, Portuguese, Italian, Romanian
  String.raw`(?:vous|t['’])\s?(?:a|ont)\s+(?:(?:bien|déjà)\s+)?(?:envoyé|versé|viré|transféré|payé)${SUM_OF}`,
  String.raw`¤\s+(?:vous|t['’])\s?(?:a|ont)\s+(?:bien\s+)?été\s+(?:envoy|vers|vir|transfér|pay)ée?s?`,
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
  String.raw`jums\s+(?:pervedė|atsiuntė|persiuntė|nosūtīja|pārskaitīja)\s+¤`, String.raw`(?:saatis|kandis)\s+sulle\s+¤`,
  String.raw`¤(?:-?\p{L}{1,3})?\s+(?:küldött|utalt|átutalt)\s+(?:neked|önnek)(?!\p{L})`, String.raw`(?:σας|σου)\s+(?:στάλθηκ|έστειλ|μεταφέρθηκ|μετέφερ)\p{L}*\s+¤`,
  // Turkish and its neighbours, Georgian, Armenian, Mongolian
  String.raw`(?:sana|size|sənə|sizə|sizga|сізге|сизге|танд)\s+(?:[^.!?\n¤]{2,40}?\s+)?(?:¤\s+)?(?:gönder|yolla|transfer|göndər|köçür|o[‘’'ʻ]?tkaz|yubor|аудар|жібер|жөнөт|которду|шилжүүл|илгээ)\p{L}*`,
  String.raw`(?:გამოგიგზავნა|გადმოგირიცხა|ჩაგირიცხა)\p{L}*\s+¤`, String.raw`Ձեզ\s+(?:¤\s+)?(?:ուղարկ|փոխանց)\p{L}*`,
  // Arabic, Persian, Hebrew, Urdu, Hindi, Bengali
  String.raw`(?:[أا]رسل|حوّ?ل|بعث)(?:ت|وا)?\s+(?:لك|[إا]ليك|لكم)(?!\p{L})(?:\s+\p{L}+){0,4}\s+¤`, String.raw`تم\s+(?:[إا]رسال|تحويل)\s+(?:مبلغ\s+)?¤\s+(?:[إا]ليك|لك|لكم)(?!\p{L})`,
  String.raw`¤\s+(?:به|برای)\s+شما\s+(?:ارسال|واریز|منتقل|انتقال)`, String.raw`(?:העביר|שלח|הועבר|נשלח)[הו]?\s+(?:לך|אליך)\s+¤`, String.raw`¤\s+(?:הועבר|נשלח)[הו]?\s+(?:לך|אליך)`,
  String.raw`آپ\s+کو\s+¤\s+(?:بھیج|منتقل|ارسال)`, String.raw`आपको\s+¤\s+(?:भेज|ट्रांसफर|ट्रान्सफर)`, String.raw`আপনাকে\s+¤\s+(?:পাঠি|পাঠা|প্রেরণ)`,
  // South-east Asia and Swahili
  String.raw`¤\s+(?:(?:telah|sudah|berhasil|berjaya)\s+)?(?:dikirim|ditransfer|dihantar|dipindahkan)(?:kan)?\s+(?:ke|kepada)\s+(?:kamu|anda|awak)(?!\p{L})`, String.raw`(?:mengirim|mentransfer|menghantar)(?:kan|i)?\s+(?:(?:kamu|anda|awak)\s+¤|¤\s+(?:ke|kepada)\s+(?:kamu|anda|awak)(?!\p{L}))`,
  String.raw`(?:chuyển|gửi)\s+(?:(?:khoản|tiền)\s+)?(?:cho\s+bạn\s+¤|¤\s+cho\s+bạn(?!\p{L}))`, String.raw`(?:โอน|ส่ง)(?:เงิน)?(?:มา)?(?:(?:ให้|ถึง)(?:คุณ|ท่าน)\s*¤|\s*¤\s*(?:ให้|ถึง)(?:คุณ|ท่าน))`,
  String.raw`pinadalhan\s+ka(?:\s+ni\s+\p{Lu}[\p{L} .]{1,30}?)?(?:\s+ng)?\s+¤`, String.raw`(?:nagpadala|ipinadala|pinadala)\s+(?:si\s+\p{L}+\s+)?(?:sa\s+iyo\s+(?:ng\s+)?¤|ng\s+¤\s+sa\s+iyo)`,
  String.raw`(?:umetumiwa|w?amekutumia|z?imetumwa\s+kwako)\s+¤`, String.raw`¤\s+z?imetumwa\s+kwako`, String.raw`¤\s+(?:ለእርስዎ|ወደ\s+እርስዎ)\s+(?:ተልኳል|ተላልፏል)`,
].map((shape) => `(?<!\\p{L})(?:${shape})`).concat(
  // Chinese, Japanese and Korean leave no space before the words.
  String.raw`(?:向|给|給)[您你](?:转账|轉賬|轉帳|转款|汇款|匯款|付款|支付|转|轉)了?\s?¤`, String.raw`(?:转账|轉賬|轉帳|转款|汇款|匯款|付款|支付|转|轉)了?(?:给|給)[您你]了?\s?¤`,
  String.raw`(?:あなた|お客さま|お客様)(?:に|へ|宛に)\s?¤\s?を?(?:送|振り?込)`, String.raw`(?:회원님|고객님)(?:에게|께)\s?¤\s?(?:을|를)?\s?(?:보냈|보내|송금|이체)`, String.raw`[가-힣]{2,10}님이\s?¤\s?(?:을|를)?\s?(?:보냈|보내)`,
).join('|'), 'iu');
/** "auf Konto ***1234", "to account 5678", "на счет *1234": into an account named by its digits. ("a cuenta" and "sur le compte" are charged as often.) */
const TO_NUMBERED = /(?<!\p{L})(?:to|into|auf|naar|til|till|на|na)\s+(?:(?:your|the|ihr|das|dein|uw|je|din|dit|ditt|twoje)\s+)?(?:account|acct|acc|a\/c|konto|rekening|сч[её]т|рахунок|rachunek)(?!\p{L})\s*(?:nr\.?|no\.?|ending(?:\s+in)?|with|w)?[\s:.-]*[*xX•·.…#]*\d{3,}/iu;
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
const FILLER = /^(?:amount|value|valor|importe|import|montant|monto|betrag|betrages|höhe|suma|kwot[aęy]|iznos|znesek|částka|částku|suma|sumu|összegű|értékű|értékben|ποσό|ποσού|ύψους|сумм[аеуы]|суммой|сум[аиу]|сумою|bedrag|belopp|beløb|beløp|summa|tutar|tutarında|tutarındaki|jumlah|sejumlah|sebesar|importo|your|with|from|using|through|here|ihrer?|ihrem|ihren|deiner?|deinem|deine|einer?|einem|über|durch|beim|votre|avec|pour|chez|dans|auprès|tuya|desde|mediante|sobre|para|pela|pelo|della|dello|dalla|dalle|presso|tramite|jouw|door|naar|voor|från|hos|przez|twojej?|twoim|kartą|kartou|vaší|pomocí|prostřednictvím|cardul|contul|dumneavoastră|kártya|kártyával|ile|için|dengan|menggunakan|kartu|dari|bằng|через|картой|карткою|від)$/iu;
/** A bank's name at the head of its message, up to the colon or to "informs you". */
const BANK_SPEAKS = /^[^\n:.!?¤]{0,28}?(?:(?:bank|banca|banco|banka|banque|bankas|banki|banc|банк|τράπεζα|hranilnica|sparkasse|spořitelna|sporiteľňa|kasa|kassa|caisse|caixa|mutual|union|citizens)\p{L}*|\p{L}+bank\p{L}*|\p{L}{1,3}bank|\p{L}+banco|bancolombia)[^\n:.!?\d]{0,24}?(?::\s|\s(?:le|te|les|ti|vi|vous|lhe)\s(?:informa|informe|comunica)\s|\s(?:informa|informe|meldet|alert:|alerta:)\s?)/iu;
/** "New", "alert", "movement": words beside a payment that say nothing about whether it was made. */
const BESIDE = new Set(foldText(`money geld geldes argent dinero plata pisto lana soldi denaro dinheiro grana pengar penger penge raha peníze peniaze pieniądze kasa pénz bani деньги денег гроші грошей пари novac denar χρήματα para uang duit pera pesa been call dial contact large халва мир visa mastercard maestro mada rupay info banca online disputes queries enquiries inquiries assistance helpline clarification clarifications apple google samsung выдача выдачи наличных снятие сумму суммой сумме получатель получателя платежа платежу точка торговая торговой время операции операция пакет начислено баллов баллы итого клиента место терминал терминала комиссия комиссии счета счёта счету карте карты картой карту остаток vydacha vydachi nalichnyh nalichnykh snyatie snjatie summu summa summoj poluchatel poluchatelya platezha platezhu tochka torgovaya vremya operatsii operacii operacija operatsiya paket nachisleno ballov bally itogo balli klienta mesto terminal komissija komissiya scheta schetu karte karty kartoj sredstv vnesenie provedena видачі готівки торгова торговельна термінал одержувач призначення операції сума суму карткай картай рахунку рахунка aylıq taksit taksitlə aylık yıllık işletim işletme kullanım пенсия пенсии пенсию пенсій пенсія пенсію пенсії стипендия стипендии стипендія стипендії пособие пособия пособий допомога допомоги субсидія субсидії зейнетақы жәрдемақы стипендиясы пенсияси пенсиясы nafaqa pensiya pensiyasi stipendiya stipendiyasi důchod důchodu dôchodok dôchodku mirovina mirovine mirovinu pokojnina pokojnine pokojnino penzija penzije penziju penzió nyugdíj nyugdíja pensija pensijos pensijas pensijų pension pensioni pensionin pensionit pensión pensione pensioen pensions pensionsmyndigheten försäkringskassan rente renten retraite retraites rentes eläke eläkettä emerytura emerytury emeryturę renta renty rentu zus stypendium zasiłek zasiłku emekli maaşı aylığı burs bursu штраф штрафа штрафы штрафов налог налога налоги налогов пошлина пошлины госпошлина госпошлины податок податку податки daň daně dane daní pokuta pokuty pokutu porez poreza kazna kazne kaznu davek davka globa globă amendă amenda amenzii impozit impozitul mandat mandatu podatek podatku grzywna adó bírság pótdíj vergi vergisi ceza cezası imposta tassa tasse multa multas bollo impuesto impuestos tasa tasas tributo tributos imposto impostos amende amendes impôt impots impôts steuer steuern bußgeld belasting boete skatt skatten böter afgift gebyr mokestis mokesčio bauda nodoklis nodokļi skattur skatteverket verohallinto verottaja проезд проезда парковка парковки парковку паркування parkovné parkování parkovanie parkovania mýto mýtné mýtné cestnina cestarina cestarine parkirnina parkiranje parkiranja geçiş köprü otoyol otopark hgs ogs аренда аренды коммунальные коммунальных услуги услуг жкх связи интернет абонплата квартплата nájem nájemné nájom nájomné najemnina najamnina kirija kirije czynsz czynszu aidat kirası lakbér bérlet bérleti страховка страховки страховой страхование страхування pojištění pojistné poistenie poistné osiguranje osiguranja zavarovanje zavarovanja ubezpieczenie ubezpieczenia składka składki biztosítás biztosítási asigurare asigurări sigorta sigortası seguro seguros assicurazione assurance cotisation cotisations försäkring forsikring vakuutus draudimas draudimo apdrošināšana kindlustus metriton metrita agoron kartas logariasmou logariasmo ueber jsme zlorabe zloraba auszahlung meldet kontowecker informa informe shuma shumë ecole pomocą nalichnyh nalichnykh pokupki покупки покупок ezzel nyt movimentação cargo total telefon telefonu telefonem kwote pribitek waxaad ditt ditt mitt din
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
contactloos contactloze kontaktløs kontaktløst kontaktlös kontaktlöst zbliżeniowa zbliżeniowy zbliżeniowo bezkontaktní bezkontaktná érintéses érintőkártyás temassız təmassız contacto contatto senza`).split(/\s+/));
/** "International transaction fee $4.56": a charge of its own, not the cost field of a movement told elsewhere. */
const OWN_COST = /^[^\p{L}]*(?:international|foreign|overseas|cross-?border|non-sterling|currency|atm|cash|card)\s(?:\p{L}+\s){0,2}(?:fees?|charges?)(?!\p{L})/iu;
/** Short words that are no small talk either: "$50.00 off at Nike", "you can get …". */
const LOADED = /^(?:off|can|may|get|win|buy|pay|now|not|out|kan|kun|må|nur|jetzt|nu|já|va)$/iu;
export const isSmallTalk = (word: string): boolean => BESIDE.has(foldText(word));
const small = (word: string): boolean => FILLER.test(word) || isSmallTalk(word) || namesDay(word);
/** Letters without capitals that are filed as small ones. */
const GEORGIAN = /^\p{Script=Georgian}/u;
/** What the lists leave of a sentence: everything but the known words and the figures. */
const leftOver = (source: string, from: number, to: number, marks: readonly WorldMark[], placed: readonly Placed[]): string => {
  const known = [...marks, ...placed.map(({ figure }) => figure)].filter((item) => item.end > from && item.start < to);
  let rest = '';
  for (let i = from; i < to; i += 1) rest += known.some((item) => item.start <= i && item.end > i) ? ' ' : source[i];
  return rest;
};
/** "… exceeds preset amount for credit card ending 0991": the alert the reader asked for. Links and the names of wallets tell nothing either. */
const NO_NEWS = /(?:https?:\/\/|www\.)\S+|(?:[\p{L}\d-]+\.)+\p{L}{2,}\/\S*|\b(?:apple|google|samsung|garmin|huawei)\s?pay\b|\bexceed(?:ed|s|ing)?\s+(?:the\s+|your\s+|a\s+)?(?:preset|set|specified|chosen)\s+(?:amount|limit|threshold)\b|\b(?:view|see|check|review)\s+(?:all\s+)?(?:your\s+|my\s+)?(?:recent|latest|last|full|other)\s+(?:account\s+|card\s+)?(?:activity|transactions?|purchases?|details|history)\b/giu;
/** "You have a $134.39 charge on your American Express Card": how one bank tells of every purchase. */
const HAVE_A_CHARGE = /^\s*you have an?(?=\s+[^\s\d]{0,4}\s?\d[\d.,]*\s+(?:charge|purchase|transaction)(?!\p{L}))/iu;
/** "Bank of America", "State Bank of India", "Banco de Chile", "Bank of the Philippine Islands": a bank's name with a small word inside it. */
const BANK_OF = /^\s*(?:\p{Lu}[\p{L}.&'’-]*\s+){0,3}?(?:Bank|Banque|Banco|Banca|Caja|Caixa|Credit Union|Trust)\s+(?:of|de|du|do|da|di|del|della|for)\s+(?:the\s+|la\s+|las\s+|los\s+)?\p{Lu}[\p{L}.'’-]*(?=\s)/u;
/**
 * A word that is in no list and is no name: "Track your $45.00 purchase", "Get $50.00 at Nike", "… at Nike is protected".
 * Where nothing says the payment happened, such a word may say that it did not. Scripts without capitals cannot show it.
 */
const strangeWord = (source: string, start: number, to: number, marks: readonly WorldMark[], placed: readonly Placed[]): string | null => {
  // "Erste banka: Priliv …", "Bancolombia le informa Compra …", "Bank of America Purchase …": who is speaking, not what happened.
  const speaker = BANK_SPEAKS.exec(source.slice(start, to)) ?? HAVE_A_CHARGE.exec(source.slice(start, to)) ?? BANK_OF.exec(source.slice(start, to)); const from = start + (speaker ? speaker[0].length : 0);
  // "Card ending in 7731 was not present during a $212.40 transaction": bought without showing the card.
  const quiet = source.replace(NO_NEWS, (words) => ' '.repeat(words.length)).replace(PART_WORDS, (words) => ' '.repeat(words.length));
  const rest = leftOver(quiet, from, to, marks, placed).replace(/\bnot present\b|(?<!\p{L})[xX]{3,}(?!\p{L})|\bexceed(?:ed|s|ing)?\b(?=(?:[^.!?\n]|\.\d){0,40}\balerts?\b)/giu, (words) => ' '.repeat(words.length));
  // A shop's own words have become "QQQQ" and "qqqq" (readWorldAlert).
  const words = [...rest.matchAll(/\p{L}[\p{L}\p{M}'’]*/gu)].filter((word) => !/^[qQ]+$/.test(word[0]));
  // "BofA: $45.60 purchase": a capital inside the word makes it somebody's name.
  const first = words[0] && /^\p{L}\p{Ll}*\p{Lu}/u.test(words[0][0]) ? undefined : words[0];
  if (first && /^\p{Lu}\p{Ll}{2}/u.test(first[0]) && !small(first[0]) && !/[\p{L}\d]/u.test(source.slice(from, from + first.index))) {
    const end = from + first.index + first[0].length; const after = source.slice(end, to);
    // "Chase acct ending in 1234: Your $25.00 transaction with AMAZON": the bank's name before the account it writes about.
    if (/^[^\n:]{2,60}:\s/.test(after) && marks.some((mark) => (mark.meaning === CARD || mark.meaning === ACCOUNT) && /^\s$/.test(source.slice(end, mark.start)))) return null;
    const figure = placed.find((item) => item.figure.start >= from + first.index + first[0].length && !/[\p{L}\d]/u.test(source.slice(from + first.index + first[0].length, item.figure.start)))?.figure;
    if (/^\s+\p{Ll}/u.test(after) || (figure && marks.some((mark) => mark.meaning === 'm' && mark.start >= figure.end && mark.start - figure.end <= 2))) return first[0];
  }
  // "at the coffee shop": a shop's name may be printed small, right after the word that leads to it.
  return words.find((word) => /^\p{Ll}/u.test(word[0]) && !GEORGIAN.test(word[0]) &&
    // "SEND TO M-PESA request of KES 4,444.00 from KCB A/C 558822. M-PESA REF: …": what the bank calls a transfer it has made.
    !(word[0] === 'request' && /\bSEND TO M-PESA\s$/.test(source.slice(0, from + word.index)) && marks.some((mark) => mark.meaning === REFERENCE)) && (word[0].length > 3 ? !small(word[0]) && !tradesOf(word[0]).length : LOADED.test(word[0])) &&
    !marks.some((mark) => 'mgo'.includes(mark.meaning) && mark.end <= from + word.index && /^[\s:"'«“(]*(?:\p{Ll}[\p{L}\p{M}'’.&-]*\s+){0,2}$/u.test(source.slice(mark.end, from + word.index)) &&
      // "… chez DARTY a été bloqué", "plata … a fost oprită": the "a" is "has", and leads to no shop.
      !/^\s+(?:été|eté|ete|bien|pu|dû|fost)\s/iu.test(source.slice(mark.end, from + word.index + 1))))?.[0] ?? null;
};
/** Whether the text names a movement and says nothing else: no verb of its own, no question, no advice. */
const isPlainLine = (source: string, lead: number, to: number, marks: readonly WorldMark[], placed: readonly Placed[]): boolean => !/[?？؟]/.test(source.slice(0, to)) && !strangeWord(source, lead, to, marks, placed) &&
  // Scripts without capitals cannot show which word is a name: only a short one is let through.
  (leftOver(source, lead, to, marks, placed).match(/[\p{Lo}\p{Script=Georgian}][\p{L}\p{M}]*/gu) ?? []).join('').length <= 16;
/** "Zahlung in 30 Tagen", "Pay in 4", "in 3 rate": bought now, paid later. */
const PAID_LATER = /(?<!\p{L})(?:pay(?:ment)? (?:later|in \d)|(?:in|within|innerhalb von|binnen|binnen de|dans|sous|en|em|tra|entro|om|inom|innen|za|w ciągu|до|через)\s\d{1,3}\s(?:interest-free\s|zinslosen\s|sin intereses\s)?(?:days?|weeks?|months?|payments?|instal?ments?|tagen?|wochen|monaten|raten|dagen|weken|maanden|termijnen|jours|semaines|mois|fois|d[ií]as|semanas|meses|cuotas|plazos|dias|parcelas|giorni|settimane|mesi|rate|dagar|dager|dage|dni|rat(?:ach|y)?|дн\p{L}*))(?!\p{L})/iu;
/** What the last sentence of a purchase alert may add, with no figure of money: "Il sera débité sous 2 jours." */
const SETTLES_LATER = /[.!]\s+(?:\p{L}+['’]?\s?){0,3}?(?:(?:sera|seront)\s+(?:d[ée]bit|pr[ée]lev)|will\s+be\s+(?:debited|charged|taken|deducted)|(?:wird|werden)\s+(?:\p{L}+\s+){0,4}?(?:abgebucht|belastet)|(?:sar[àa]|verr[àa])\s+addebitat|se\s+(?:cargar[áa]|descontar[áa]|debitar[áa])|ser[áa]\s+(?:cargad|debitad|descontad)|zostanie\s+(?:pobran|obci[ąa][żz]on)|wordt\s+(?:\p{L}+\s+){0,4}?afgeschreven)[^.!?\n\p{Sc}]{0,70}[.!]?\s*$/iu;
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
/** "Price drop! … now $45.00", "Hulu raised its price", "Preisalarm": what something costs. "PRICE CHOPPER" is a shop: only the plain word, or one that opens the text. */
const PRICE_TALK = /(?<!\p{L})(?:prices?|Preis(?:e|es|alarm|senkung|sturz|nachlass)?|prix|precios?|prezz[oi]|pre[çc]os?|prijs\p{L}*|priset?|prisen|cen[aeęy]|цен[аыу]|ціна|fiyat\p{L}*|τιμή|harga|giá\s(?:bán|mới)|السعر|سعر|מחיר)(?!\p{L})|ราคา|価格|値下げ|가격|价格|價格|降价|降價|^[^\p{L}\d]*(?:Price\s(?:drop|alert|cut|update)|Baisse\sde\sprix|Alerte\sprix|Bajada\sde\sprecio|Alerta\sde\s(?:precio|preço)|Calo\sdi\sprezzo|Queda\sde\spreço|Prijs(?:alarm|daling)|Spadek\sceny|Prissänkning|Prisfald|Hinnanalennus)/u;
/** "Rate your purchase of $45.00 at Nike", "How was your …?": the shop or the bank wants an opinion on a payment it told about before. */
const ASKS_OPINION = /^[^\p{L}\d]*(?:please\s+|bitte\s+|por favor,?\s+)?(?:(?:rate|review|track)\s+(?:your|this|the|us|my|our)|how\s+(?:was|did|would|is)|tell\s+us|share\s+your|bewerte(?:n sie)?|wie\s+war|[ée]valuez|notez|donnez(?:-nous)?\s+votre\s+avis|val[oó]ra(?=\s+(?:tu|su|el|la|los|las|nuestr\p{L}*|esta|este|c[oó]mo)(?!\p{L})|[^\p{L}\d]*$)|eval[uú]a|califica|punt[uú]a|cu[eé]ntanos|qu[eé]\s+tal|valuta(?=\s+(?:il|la|lo|i|le|l['’]|come|quanto|questa|questo)(?!\p{L}))|com['’]è\s+andato|avalie|como\s+foi|beoordeel|hoe\s+was|oceń|jak\s+oceniasz|ohodnoťte|hodnoťte|jak\s+jste|értékeld|értékelje|evalueaz[aă]|αξιολογήστε|оцените|как\s+вам|оцініть|оценете|ocijenite|ocenite|değerlendirin|puanlayın|betygsätt|hur\s+var|bedøm|vurder|hvordan\s+var|arvioi|قيّ?م(?:وا)?|كيف\s+كان|امتیاز\s+دهید|דרגו?|איך\s+הי[הי]ת?|beri(?:kan)?\s+(?:rating|penilaian|ulasan)|nilai(?:kan)?(?!\s+(?:transaksi|pembayaran|tagihan|transfer|belanja|pembelian|rp))|bagaimana|đánh\s+giá|i-rate|kumusta\s+ang|ให้คะแนน|รีวิว|रेट\s+करें|评价|评分|評價|評分|리뷰|평가|評価|レビュー)(?!\p{Ll})/iu;
/** "Your Nike order of $45.00 has shipped": where the parcel is, not a payment. */
const ORDER_SENT = /(?<!\p{L})(?:(?:your|je|uw|jouw|deine|ihre|votre|ta|tu|su|seu|sua|il tuo|la tua|twoje|vaše|tvoje|ваш|ваше|din|ditt|comanda ta|η παραγγελία)\s+(?:(?:\p{L}+|[\p{Sc}A-Z]{0,4}\s?\d[\d.,]*(?:\s?[\p{Sc}\p{L}]{1,4})?)\s+){0,2}(?:order|purchase(?=[^!?\n]{0,90}(?:shipped|dispatched|delivered|on its way))|parcel|package|delivery|bestelling|pakket|bestellung|sendung|paket|commande|colis|pedido|paquete|encomenda|ordine|pacco|zam[oó]wienie|objednávka|zásielka|заказ|замовлення|поръчка|beställning|bestilling|ordre)|sipari[sş]in(?:iz)?|rendelésed|pesanan\s+(?:kamu|anda)|đơn hàng|طلبك|注文|订单|訂單|주문)(?!\p{L}*\s*(?:n[o°.]|#)?\s*\d*\s*(?:was |is |has been )?(?:paid|charged|bezahlt|betaald|pay[ée]|pagad|pagat|opłacon))(?:[^.!?\n]|\.\d){0,90}?(?:shipped|dispatched|delivered|on\s(?:its|the)\sway|out\sfor\sdelivery|ready\s(?:for|to)\s(?:collect|pick)|sent|arriv|verzonden|bezorgd|geliefert|versandt|verschickt|zugestellt|unterwegs|expédi|livr[ée]|en route|enviad|entregad|en camino|a caminho|entregue|spedit|consegnat|wysłan|dostarczon|kargo|teslim|odeslán|doručen|odoslan|отправлен|доставлен|відправлен|изпратен|skickat|levererat|sendt|leveret|levert|kiszállít|feladt|dikirim|diantar|được gửi|đang giao|شحن|توصيل|发货|發貨|配送|送达|배송|발송|発送)/iu;
/** "You topped up £100.00 with your card", told by the app the money went into. A phone number in it makes it airtime. */
const TOPPED_UP = /(?:you(?:['’]ve|\s+have)?\s+topped\s+up|du hast(?:[^.!?\n]|\.\d){0,40}aufgeladen|vous avez rechargé|has recargado|recargaste|(?:você )?(?:re)?carregou|hai ricaricato|je hebt(?:[^.!?\n]|\.\d){0,40}opgewaardeerd|doładowałe[śs]|doładowała[śs]|(?:hesabınıza|bakiyenize)(?:[^.!?\n]|\.\d){0,40}yüklediniz|пополнили)(?![^\n]{0,60}(?:celular|m[óo]vil|mobile|phone|handy|telefon|t[ée]l[ée]phone|telemóvel|telefoon|airtime|телефон|\d(?:[\s().-]?\d){7,}))/iu;
/** "Your payment of", "ihre Zahlung über": the vocabulary files it as told, though it holds no verb. */
const OWN_NOUN = /^(?:your|ihre|deine|votre|ton|su|tu|sua|seu|tuo|suo|uw|je|jouw|din|ditt|twoja|vaše|ваш|ваша)\s+\p{L}+(?:\s(?:of|for|über|von|de|van|di|su|på|na))?$/iu;
/** Nouns for a payment that name no side by themselves; "Lastschrift", "cargo" and "direct debit" do. */
const EITHER_WAY = /^(?:.*(?:zahlung|payment|betaling|p[łl]atno|плат[её]ж|оплат|pay-?out).*)$/iu;
/** "Deposit reversed", "입금 취소", "salary credit reversal": the money that had come in went back out. */
const TAKEN_BACK = /revers|cancel|anul|annul|estorn|extorn|storn|return|devuel|devolv|retour|취소|取消|撤|عكس|إلغاء|الغاء|iptal|отмен|скас/iu;
/** "This month", "this week", beside a word for spending: what an app says when it adds payments up. */
const THIS_PERIOD = /(?<!\p{L})(?:(?:so far )?(?:this|last) (?:week|month|year)|ce mois(?:-ci)?|cette (?:semaine|année)|(?:en lo que va de(?:l| la)? |este |esta )(?:mes|semana|año)|(?:n?este|n?esta) (?:mês|semana|ano)|(?:in )?diese[nmr]? (?:monat|woche|jahr)|quest[oa] (?:mese|settimana|anno)|deze (?:maand|week)|dit jaar|w tym (?:miesiącu|tygodniu|roku)|bu (?:ay|hafta|yıl)|(?:в этом|за этот) (?:месяце?|году?)|(?:на этой|за эту) недел[юе]|с начала месяца|(?:цього|за цей) (?:місяця|місяць|тижня|тиждень|року)|(?:هذا|خلال)\s+(?:الشهر|الاسبوع|الأسبوع|العام)|(?:bulan|minggu|tahun) ini|(?:tháng|tuần|năm) (?:này|nay)|den(?:ne|na| här) (?:måned|måneden|månad|månaden|uge|uken|vecka|veckan)|tässä kuussa|tällä viikolla|tento (?:měsíc|týden|mesiac|týždeň)|ebben a hónapban|ezen a héten|(?:luna|săptămâna) (?:aceasta|asta)|(?:αυτόν|τον τρέχοντα) τ?ο?ν? ?μήνα|αυτή την εβδομάδα|این (?:ماه|هفته)|اس (?:ماہ|مہینے|ہفتے)|mwezi huu|wiki hii)(?!\p{L})|(?:เดือน|สัปดาห์)นี้|本月|本周|本週|这个月|這個月|今月|今週|이번\s?(?:달|주)|इस (?:महीने|हफ्ते|माह)|এই (?:মাসে|সপ্তাহে)|(?<!\p{L})ה(?:חודש|שבוע)(?!\p{L})/iu;
/** "You made 5 UPI transactions worth Rs 2,350": several payments in one figure. "3 payments of $15" and "en 3 pagos" are one bought in parts. */
const SEVERAL = new RegExp(String.raw`(?<!(?:^|[^\p{L}])(?:in|into|of|en|em|von|à|a|per|de|sur|x|z|na|w|od|za|по|на|из|в|i|till|på)\s)(?<![\p{L}\d.,/*#-])(?:[2-9]|[1-9]\d{1,2})\s+(?:\p{L}{2,12}\s+)?(?:transactions?|purchases|payments|transaktionen|ums[äa]tze|zahlungen|k[äa]ufe|buchungen|paiements|op[ée]rations|achats|transacciones|compras|pagos|movimientos|operaciones|pagamenti|operazioni|acquisti|transazioni|transa[çc][õo]es|pagamentos|movimenta[çc][õo]es|transacties|betalingen|aankopen|transakcj[ie]|p[łl]atno[śs]ci|zakup[óo]w|транзакци[ийя]|покуп(?:ок|ки)|плат[её]ж(?:ей|а)|операци[ийя]|операці[ийя]|i[şs]lem|[öo]deme|harcama|transaksi|pembayaran|giao dịch|transaksjoner|transaktioner|k[öo]p|kj[øo]p|k[øo]b|tapahtumaa|ostosta|עסקאות|תשלומים|عمليات|معاملات|लेनदेन|লেনদেন)(?!\p{L})(?!\s+(?:of|de|von|di|à|zu|por|van|po|по|à|av|af|x)\s+[^\p{L}\n]{0,4}\d)`, 'iu');
const SPENT = /(?<!\p{L})(?:spent|dépensé\p{L}*|gast(?:ado|aste|ou|os?|é)|ausgegeben|ausgaben|speso|spese|uitgegeven|uitgaven|wydał\p{L}*|wydano|wydatki|harcad\p{L}+|harcama\p{L}*|потра(?:тили|чено|тил[аи]?)|расход\p{L}*|витра(?:тили|чено|ти)|[اأ]نفقت|صرفت|مصروفات\p{L}*|(?:di)?belanja\p{L}*|menghabiskan|pengeluaran|chi tiêu|đã tiêu|brukt|spenderat|brugt|käytit|käyttänyt|utra(?:til[ia]?|cen[éoý])|minuli|elköltött\p{L}*|költött\p{L}*|cheltui\p{L}*|potroši\p{L}*|potrosi\p{L}*|потроши\p{L}*|похарчи\p{L}*|изхарчи\p{L}*|xərclə\p{L}*|жұмса\p{L}*|sarfla\p{L}*|ξόδεψ\p{L}*|ξοδέψατε|έξοδα|הוצאת|הוצאות|خرج|خرچ|umetumia|matumizi)(?!\p{L})|ใช้จ่าย|消费|消費|花费|花費|支出|利用|사용|지출|खर्च|খরচ/iu;
/** Words by which a purchase was let through: "aprovada", "approved", "승인". */
const LET_THROUGH = /aprov|aprob|approv|autori[sz]|authori[sz]|genehm|goedgek|godk|одобр|авториз|схвал|승인|承認|批准|موافق|onay/iu;
/** "Nagy Anna részére", "山田太郎様宛", "김철수님에게", "Ayşe Yılmaz hesabına": here the word for "to" stands behind the name. */
const BEHIND_NAME = /(?:\p{Lu}[\p{L}.'’-]+\s+(?:r[ée]sz[ée]re|sz[áa]m[áa]ra|jav[áa]ra|hesab[ıi]na)|\p{Lo}{2,}\s?(?:様|さん|님|씨)?\s?(?:宛て?|へ|에게|께))$/iu;
/** What a payment may not have cost: "no fee", "sans frais". */
const WITHOUT = /(?<!\p{L})(?:no|zero|free|without|sin|sans|ohne|keine?|senza|sem|nessun\p{L}*|zonder|geen|uden|ingen|uten|utan|ilman|bez|без|f[ăa]r[ăa]|χωρίς|tanpa|không|ไม่มี|無料|免|무료|بدون|بلا|ללא)(?:\s|$)/iu;
const LINK_ENDS = /(?:https?:\/\/|www\.)\S*$/iu;
const FAMILIES: readonly [Meaning, WorldFamily][] = [[CARD_PAYMENT, 'card-payment'], [REFUND, 'refund'], [CASHBACK, 'cashback'], [SALARY, 'salary'], [CASH, 'cash-withdrawal'], [LOAN, 'loan'],
  [TOPUP, 'topup'], [BILL, 'utility'], [SUBSCRIPTION, 'recurring-payment'], [PURCHASE, 'purchase'], [DEPOSIT, 'transfer'], [TRANSFER, 'transfer'], [SENDING, 'transfer'], [FEE, 'fee']];

const decide = (source: string, context: WorldReadContext, marks: WorldMark[], shopNames: { start: number; end: number }[], clauses: { start: number; end: number }[], placed: Placed[]): WorldReading => {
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
  const usable = placed.filter(({ figure }) => figure.readings.length > 0 && !numbersAccount(figure) && figure.readings[0].minorUnits !== '0' && (figure.unit !== null || !hasNamedMovement || figure.sign !== 0));
  const pick = (test: (item: Placed) => boolean, from: Placed[]): Placed[] => { const kept = from.filter(test); return kept.length ? kept : from; };
  let moved = usable.filter(movement);
  // "You've spent £12.30 today", "you can deposit another £601" and a figure that repeats the balance or the fee are not this payment.
  const sums = new Set(marks.filter((mark) => mark.meaning === SUMMARY || mark.meaning === TODAY).map(clauseOf));
  moved = pick((item) => !sums.has(item.clause) && !ifs.some((word) => clauseOf(word) === item.clause && word.end <= item.figure.start), moved);
  if (reading.balance) moved = pick((item) => !same(item.figure.readings[0], reading.balance!.readings[0]), moved);
  moved = pick((item) => !usable.some((other) => other.role === FEE && same(other.figure.readings[0], item.figure.readings[0])), moved);
  // "Avail Bal 8,932.45 / Total 8,932.45": what follows the balance belongs to it.
  if (reading.balance) moved = pick((item) => item.role !== '' || item.figure.start < reading.balance!.start, moved);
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
  reading.foreign = distinct.find((item) => currencyOf(item) !== currencyOf(chosen))?.figure ?? null;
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
  const heard = (mark: WorldMark): boolean => {
    if (owned.has(mark)) return false;
    const clause = clauseOf(mark);
    if (clause === at) return !ifs.some((word) => clauseOf(word) === at && word.start >= amount.end && word.start <= mark.start);
    return !conditional.has(clause) && !holdsFigure(clause);
  };
  const said = (meaning: Meaning): WorldMark | null => marks.find((mark) => mark.meaning === meaning && heard(mark)) ?? null;
  const here = (meaning: Meaning): boolean => marks.some((mark) => mark.meaning === meaning && clauseOf(mark) === at && heard(mark));
  const several = (meaning: Meaning): boolean => { const found = marks.filter((mark) => mark.meaning === meaning && !conditional.has(clauseOf(mark))); return found.some((mark) => mark.start >= found[0].end); };
  const over = (mark: WorldMark, meanings: string): boolean => marks.some((other) => meanings.includes(other.meaning) && other.start < mark.end && other.end > mark.start);

  /* which way */
  const sentence = source.slice(clauses[at].start, clauses[at].end);
  let debit = 0; let credit = 0;
  const verbs = marks.filter((mark) => (mark.meaning === DEBIT_DONE || mark.meaning === CREDIT_DONE) && clauseOf(mark) === at && heard(mark) && !soft(mark));
  const gap = (mark: WorldMark): number => (mark.end <= amount.start ? amount.start - mark.end : mark.start - amount.end + 4);
  const closest = verbs.length ? verbs.reduce((a, b) => (gap(b) < gap(a) ? b : a)) : null;
  // One side only was reported beside the amount: nouns and other sentences on the other side weigh less ("debited …; NAME credited").
  const plain = closest && verbs.every((mark) => mark.meaning === closest.meaning) ? SIDE[closest.meaning] : null;
  // "Reversed", "refunded": the last word on a payment that is named before it. "Purchase Refund" is a refund.
  const undone = marks.some((mark) => mark.meaning === REFUND && heard(mark) && over(mark, CREDIT_DONE));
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
    if (refund && side === 'debit' && (undone || !done)) weight *= 0.2;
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
  const youSent = !gotSent && (YOU_SENT.test(source.slice(clauses[at].start, clauses[at].end)) || CHEQUE_PAID.test(source.slice(clauses[at].start, clauses[at].end)) || TOOK.test(source.slice(clauses[at].start, clauses[at].end)));
  if (youSent && !plainDebit) { debit += 3; plainDebit = true; why.push('you-sent'); }
  const marked = `${source.slice(clauses[at].start, amount.start)}¤${source.slice(amount.end, clauses[at].end)}`;
  const sentToReader = gotSent || (!youSent && SENT_TO_READER.test(marked));
  if (sentToReader) { debit = 0; credit += 3; plainDebit = false; why.push('to-you'); }
  // "Sent to your account" is money in; "debited to your account" is not.
  if (here(INTO_YOURS) && !plainDebit) credit += 3;
  // "Debit: NGN 32,060.08 for …", "Amt: 3,100.00 DR": the ledger's own column.
  // "Saldo restante: CR 6120.35" is the balance's own column.
  const found = SIDE_HEADING.exec(source); const headEnd = found ? found.index + found[0].length : 0;
  const heading = /^(?:NL|BE)$/.test(context.country ?? '') && !found ? DUTCH_COLUMN.exec(source.slice(lead)) : found && placed.some((item) => item !== chosen && item.role !== '' && item.figure.start >= headEnd - 1 && item.figure.start - headEnd <= 3) ? null : found;
  const column = /^\s?\(?(DR|CR|Dr|Cr)\b/.exec(source.slice(amount.end, amount.end + 5));
  const ledgerSide = heading?.[1] ?? column?.[1] ?? null;
  if (ledgerSide) { if (/^(?:[ckr]|bij|دائن|ا?إ?يداع)/i.test(ledgerSide)) credit += 3; else debit += 3; }
  // In Brazil a bank's "fatura" is the credit card's: "Recebemos R$ 1.432,18 referente à fatura do seu C6 Carbon".
  const card = marks.some((mark) => mark.meaning === CARD || mark.meaning === CARD_PAYMENT) || (context.country === 'BR' && !!said(RECEIPT) && /(?<!\p{L})fatura(?!\p{L})/iu.test(sentence));
  // "We received your deposit" is money in; "we received your payment" is the customer paying.
  const received = said(RECEIPT);
  const ownCard = PAID_BY_CARD.test(source.slice(clauses[at].start, clauses[at].end));
  const paidUs = !received && (ownCard || RECEIVED_PAYMENT.test(source.slice(Math.max(0, clauses[at].start - 1), clauses[at].end)));
  const receipt = paidUs ? true : received && marks.some((mark) => 'qrsk'.includes(mark.meaning) && mark.start >= received.end && mark.start - received.end <= 24) ? null : received;
  const drawn = marks.some((mark) => mark.meaning === DEBIT_DONE && clauseOf(mark) === at && heard(mark) && !soft(mark));
  if (ownCard) { debit += 6; credit = 0; }
  else if (receipt) { if (!card || drawn) debit += 6; else credit += 6; }
  // Google Wallet prints "-$123.45 was refunded".
  if (!undone) { if (amount.sign === 1) credit += 6; else if (amount.sign === -1) debit += 6; }
  if (context.wallet && !credit) debit += 3;
  const topped = !!context.app && !!said(TOPUP) && TOPPED_UP.test(source.slice(clauses[at].start, clauses[at].end));
  if (topped) { credit = Math.max(credit, 2.5); debit = 0; why.push('topped-up'); }
  let fromYou = false; let passedOn = false;
  const you = FROM_YOU.exec(source.slice(clauses[at].start, clauses[at].end));
  // "od Pani Anny Kowalskiej", "od pana Nováka": from Ms and Mr, not "from you".
  if (credit > debit && you && amount.sign !== 1 && !(/pan|b[ạa]n$/iu.test(you[0]) && /^\s+\p{Lu}\p{L}/u.test(source.slice(clauses[at].start + you.index + you[0].length)))) { debit = credit; credit = 0; fromYou = true; why.push('from-you'); }
  // "ACME LTD paid your invoice for £450.00" is money in; "Ana ha recibido tu Bizum" and "Emma spent £4.50 at GREGGS" are questions.
  // The title is a line of its own: "Payment sent" over "Emma spent …".
  const another = context.wallet ? null : anothersMoney(context.titleEnd && context.titleEnd > clauses[at].start && context.titleEnd < amount.start ? marked.slice(context.titleEnd - clauses[at].start) : marked);
  if (another === 'paid-you' && debit >= credit) { credit = debit + 2; debit = 0; why.push('paid-you'); }
  let guessed = false;
  const yours = YOUR_PAYMENT.exec(source.slice(clauses[at].start, clauses[at].end));
  const yourPayment = !!yours && marks.some((mark) => mark.meaning === NEUTRAL_DONE && clauseOf(mark) === at && heard(mark) && (mark.start >= clauses[at].start + yours.index + yours[0].length || mark.end <= clauses[at].start + yours.index));
  /* a shop, a card and one amount */
  const rest = (mark: WorldMark): string => source.slice(mark.end, mark.end + 16);
  const beside = (mark: WorldMark): WorldMark | undefined => marks.find((other) => (other.meaning === CARD || other.meaning === ACCOUNT) && other.start >= mark.end - 1 && other.start <= mark.end + 28 &&
    /^[\s:]*(?:(?:your|my|the|current|savings?|chequing|checking|salary|bank|main|primary|debit|credit|visa|mastercard|mi|tu|su|mon|votre|sua|seu|ihrem|ihrer|meinem|meiner)\s+){0,3}$/i.test(source.slice(mark.end, other.start)));
  const DIGITS = /^[\s:.-]*(?:[*•●·∗xX#.]+\s?\d{2,}|\d{3,6}(?![\d.,/:-]))/;
  const named = (mark: WorldMark): boolean => !beside(mark) && !DIGITS.test(rest(mark)) && !(mark.end <= amount.start && /^\s*$/.test(source.slice(mark.end, amount.start))) && /^[\s:："'«“(（「『【]*(?:\p{Lu}|\p{Lo})/u.test(rest(mark));
  // "Zahlung von PayPal 120,00 EUR auf Konto ***1234": from a name to an account's own digits, and no verb says otherwise.
  const intoNumbered = !verbs.length && TO_NUMBERED.test(source.slice(clauses[at].start, clauses[at].end));
  if (intoNumbered && debit > credit && marks.some((mark) => mark.meaning === 'g' && heard(mark) && named(mark)) &&
    marks.every((mark) => SIDE[mark.meaning] !== 'debit' || !heard(mark) || (mark.meaning === DEBIT_NOUN && EITHER_WAY.test(source.slice(mark.start, mark.end))))) { credit += debit + 2; debit *= 0.2; why.push('to-own-account'); }
  // "Your e-Transfer of $80.00 to PAUL MARTIN was deposited": it reached the one it was sent to.
  if (credit > debit && closest?.meaning === CREDIT_DONE && closest.start >= amount.start && !here(INTO_YOURS) && marks.some((mark) => (mark.meaning === TRANSFER || mark.meaning === SENDING) && clauseOf(mark) === at && mark.end <= closest.start && !over(mark, INCOMING)) &&
    marks.some((mark) => mark.meaning === 'o' && clauseOf(mark) === at && mark.end <= closest.start && named(mark) && !/^[\s\d\p{Sc}]*$/u.test(source.slice(mark.end, closest.start)))) { debit = credit; credit = 0; passedOn = true; why.push('passed-on'); }
  // "Your salary has been paid into your account. Your transfer of GBP 25.00 to PAUL MARTIN was paid": that money came in is told of another
  // payment. "Your e-Transfer of CAD 80.00 to PAUL MARTIN was … credited into your account": the sentence itself tells both.
  const goesOut = marks.some((mark) => (mark.meaning === TRANSFER || mark.meaning === SENDING) && clauseOf(mark) === at && !over(mark, INCOMING) &&
    marks.some((other) => other.meaning === 'o' && clauseOf(other) === at && other.start >= mark.end && !(other.start >= amount.start && other.end <= amount.end) && named(other)));
  const twoStories = credit > debit && goesOut && !sentToReader && (here(INTO_YOURS) ? closest?.meaning === CREDIT_DONE && !here(REFUND) : ![CREDIT_DONE, CREDIT_NOUN, INCOMING, DEPOSIT, REFUND, SALARY, INTO_YOURS].some(here));
  const theirs = another === 'reached' || (credit > debit && !here(INTO_YOURS) && THEIRS.test(sentence));
  // "Paid into your account ending 4821 and debited from your account": one account, both ways (world-alert-event.ts knows the reader's own moves).
  if (here(INTO_YOURS) && verbs.some((mark) => mark.meaning === CREDIT_DONE) && verbs.some((mark) => mark.meaning === DEBIT_DONE && marks.some((other) => other.meaning === 'g' && other.start >= mark.end && other.start - mark.end <= 2 && beside(other)))) why.push('both-ways');
  const shops = marks.filter((mark) => mark.meaning === 'm' && heard(mark) && named(mark));
  const tail = reading.tail !== null;
  // "Ihre Karte wurde bei REWE für 45,60 € verwendet": a card that was used has paid.
  const cardUsed = here(USED) && marks.some((mark) => mark.meaning === CARD && clauseOf(mark) === at) && (tail || shops.length > 0 || !!context.app) && !marks.some((mark) => 'LA'.includes(mark.meaning) && clauseOf(mark) === at);
  if (cardUsed && !plainDebit) { debit += 3; plainDebit = true; why.push('card-used'); }
  // "Votre salaire de 45,60 € est arrivé", "Hesabınıza … 456,00 TL geldi": money that came. Bills and parcels arrive too.
  const arrived = here(ARRIVED) && !plainDebit && [...'sithqrw'].some((meaning) => here(meaning)) && ![BILL, DUE, PURCHASE].some((meaning) => here(meaning));
  if (arrived) {
    // "Your transfer to PAUL MARTIN has arrived": it reached the one it was sent to.
    if (!here(INTO_YOURS) && marks.some((mark) => mark.meaning === 'o' && clauseOf(mark) === at && named(mark))) debit += 3; else credit += 3;
    why.push('arrived');
  }
  // "fra", "от" and "från" are "from 45 kr" only right before the amount: "Refusjon fra KIWI" names the shop.
  const fromOnly = (mark: WorldMark): boolean => mark.meaning === THRESHOLD && over(mark, 'ge') && !placed.some(({ figure }) => figure.start >= mark.end && figure.start - mark.end <= 2);
  const blocked = marks.some((mark) => 'DSPOFQXHWTY'.includes(mark.meaning) && !fromOnly(mark));
  // "£3.20 at Pret. You've spent £12.34 today": the day's total beside it is not a second payment.
  const single = usable.filter((item) => item === chosen || (!'BALk'.includes(item.role || '-') && !sums.has(item.clause))).length === 1;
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
  let shape = false;
  // "Płatność kartą 450,00 zł w ZARA. Możesz ją rozłożyć na raty": the line is plain without the offer behind it.
  // …and without what the bank gives back for it: "Kartenzahlung über 4,20 €. Du hast 0,04 € Saveback erhalten".
  const rewarded = (index: number): boolean => placed.some((item) => item.clause === index && item.role === CASHBACK) && placed.every((item) => item.clause !== index || item.role === CASHBACK);
  const offer = clauses.find((clause, index) => index > at && (SPLIT_OFFER.test(source.slice(clause.start, clause.end)) || rewarded(index)));
  const plainLine = !!context.app && single && !blocked && !sums.size && isPlainLine(source, lead, offer?.start ?? source.length, marks, placed);
  const headed = !marks.some((mark) => 'BAL'.includes(mark.meaning) && mark.start < amount.start);
  if (!credit && debit < 1.5 && opens && !blocked && single && headed) { shape = true; debit = 2; }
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
  if (!debit && !credit) {
    // Nothing says which way. "To MARIA" and "from my card" is money out, "from MARIA" and "to account *1234" money in.
    const from = marks.filter((mark) => mark.meaning === 'g' && heard(mark)); const to = marks.filter((mark) => mark.meaning === 'o' && heard(mark));
    const fromMine = from.some((mark) => beside(mark) || DIGITS.test(rest(mark))) || FROM_CARD.test(source.slice(clauses[at].start, clauses[at].end));
    const fromName = from.find(named);
    // "Transfer of $50.00 to account ending 9876", "Перевод 1 000 ₽ на карту *9876": somebody else's as often as the reader's, unless "your" or a payer says so.
    const toMine = intoNumbered || to.some((mark) => { const word = beside(mark); return (DIGITS.test(rest(mark)) || (!!word && DIGITS.test(rest(word)))) && (!!fromName || (!!word && YOURS.test(source.slice(mark.end, word.end)))); });
    // "Prijenos na Ana Horvat": after a transfer "na" is "to"; after a purchase it is "at".
    const toName = to.some((mark) => named(mark) || BEHIND_NAME.test(source.slice(0, mark.end))) || (marks.some((mark) => mark.meaning === TRANSFER && heard(mark)) && shops.some((mark) => /^(?:na|на)$/iu.test(source.slice(mark.start, mark.end))));
    const transfer = marks.some((mark) => mark.meaning === TRANSFER && heard(mark));
    const moves = transfer || marks.some((mark) => (mark.meaning === NEUTRAL || mark.meaning === NEUTRAL_DONE) && heard(mark));
    debit += 1; guessed = true;
    if (moves && !(fromMine && toMine && !toName)) {
      if (fromMine || toName) { debit += 1; guessed = false; }
      else if (toMine) { credit += 2; debit = 0; guessed = false; }
      // "Your payment of $25.00 for Nike went through", "Tu pago de $250 fue exitoso": what the reader paid.
      else if (yourPayment) { debit += 1; guessed = false; }
      // "Para gönderildi: 456,00 TL Ayşe Yılmaz": the sender's own app; money that came would say "hesabınıza".
      else if (context.app && !fromName && !here(INTO_YOURS) && marks.some((mark) => mark.meaning === SENDING && over(mark, NEUTRAL_DONE) && clauseOf(mark) === at && heard(mark))) { debit += 1; guessed = false; }
      // "Перевод 500 ₽ Ивану И.", "Перевод. Счет RUB. 500 RUB. Иван И.": money that came is "поступление", "пополнение" or "от …".
      else if (!fromName && !here(INTO_YOURS) && !here(CREDIT_NOUN) && marks.some((mark) => mark.meaning === SENDING && /^перевод$/iu.test(source.slice(mark.start, mark.end)) &&
        (clauseOf(mark) === at || !/[\p{L}\d]/u.test(source.slice(lead, mark.start))) && heard(mark))) { debit += 1; guessed = false; }
      // "de", "von" and "di" are "of" as often as "from", and a card alert's "from" is the shop: then it is a question.
      else if (!transfer && shops.length && (anchoredBy || marks.some((mark) => mark.meaning === NEUTRAL_DONE && heard(mark)))) { debit += 1; guessed = false; }
      // "Betaling godkjent: 45,60 kr REMA 1000", "Zahlung erfolgreich": told of what the reader pays, never of what comes in.
      // "Payment of $1,286.58 posted … for credit card 1950" pays the card's bill: by text it takes a shop or a purchase word.
      else if (!fromName && (context.app || (tail && (shops.length > 0 || here(PURCHASE)))) && !PAYS_CARD.test(sentence) && (here(APPROVED) || here(FINISHED)) &&
        marks.some((mark) => (NEUTRAL + DEBIT_NOUN + PURCHASE).includes(mark.meaning) && !over(mark, APPROVED + FINISHED) && clauseOf(mark) === at && heard(mark))) { debit += 1; guessed = false; }
      else if (fromName && (transfer || !card)) { credit += 2; debit = 0; guessed = /^(?:de|di|da|do|du|des|del|della|von|van|av|af)$/i.test(source.slice(fromName.start, fromName.end)); }
    }
    // One amount, one card, no other word: a card line. A payment word needs the shop beside it.
    // "Tarjeta 3169 RD$1,437.00 LA SIRENA 12/10/2026 09:58 AM Aprobada": a card, one amount, the minute, "approved". A shop may be called POPULAR DISCOUNTS.
    const letThrough = guessed && reading.tail?.kind === 'card' && clock && day && single && headed && here(APPROVED) && !transfer && !fromName && !PAYS_CARD.test(sentence) &&
      !marks.some((mark) => 'DSOFQXHWTY'.includes(mark.meaning) || (mark.meaning === PROMO && /\p{Ll}/u.test(source.slice(mark.start, mark.end))));
    shape = letThrough || (guessed && !blocked && single && headed && ((card && (tail || (shops.length > 0 && (clock || day))) && (!moves || (!transfer && (shops.length > 0 || (tail && !!reading.balance))))) || opens || (plainLine && !transfer && !fromName && (card || shops.length > 0))));
    if (shape) { debit = 2; credit = 0; why.push('line'); }
  }
  const most = Math.max(debit, credit);
  reading.direction = most >= 0.5 && Math.min(debit, credit) <= most * 0.45 ? (debit > credit ? 'debit' : 'credit') : 'unknown';
  why.push(`side:${debit.toFixed(1)}/${credit.toFixed(1)}`);

  /* what kind */
  const paysCard = [PAYS_CARD, PAYS_ISSUER].some((shape) => shape.test(source.slice(clauses[at].start, clauses[at].end)));
  reading.family = paysCard ? 'card-payment' : FAMILIES.find(([meaning]) => here(meaning))?.[1] ?? FAMILIES.find(([meaning]) => said(meaning))?.[1] ?? (shape ? 'purchase' : 'unknown');
  if (chosen.role === FEE) reading.family = 'fee';
  // "din contul ...8862 in contul ...4406": from one account's digits to another's.
  const numbered = (meaning: Meaning): boolean => marks.some((mark) => { if (mark.meaning !== meaning || !heard(mark)) return false; const word = beside(mark); return DIGITS.test(rest(mark)) || (!!word && DIGITS.test(rest(word))); });
  if (reading.family === 'unknown' && (fromYou || passedOn || (numbered('g') && numbered('o')))) reading.family = 'transfer';
  if (sentToReader && (reading.family === 'unknown' || reading.family === 'purchase' || reading.family === 'utility')) reading.family = 'transfer';
  // "Your regular payment was received: 99 TL was taken from your card" is the subscription, not the card's bill.
  if (ownCard) reading.family = 'purchase';
  else if (receipt && !(card && drawn)) reading.family = card ? 'card-payment' : 'utility';
  reading.receipt = !!receipt && !card;
  // "Received from A/C ***472 Fee: 0.00": the fee beside money in is not what it was.
  if ((reading.family === 'cash-withdrawal' || (reading.family === 'fee' && chosen.role !== FEE)) && reading.direction === 'credit') reading.family = 'transfer';
  // "Payroll deposit of $1,875.00 to JOHN SMITH", "Wages R2,450.00 paid into acc *2291": the one who pays wages reads the same words.
  // What is left on the account is told to its owner only.
  const paysWages = reading.family === 'salary' && !here(INTO_YOURS) && (PAYS_WAGES.test(sentence) || (numbered('g') && !numbered('o') && marks.some((mark) => mark.meaning === DEBIT_DONE && clauseOf(mark) === at && heard(mark))));
  if (paysWages) { reading.direction = 'debit'; reading.family = 'transfer'; why.push('pays-wages'); }
  else if (reading.family === 'salary' && reading.direction === 'credit' && !here(INTO_YOURS) && !reading.balance &&
    ((closest && over(closest, NEUTRAL)) || (!reading.tail && marks.some((mark) => mark.meaning === 'o' && heard(mark) && named(mark))))) reading.direction = 'unknown';
  // "Card debt repaid 2600": seen from the card it is money in, from the account money out, and the words do not say.
  if (reading.family === 'card-payment' && guessed) reading.direction = 'unknown';

  /* whether it happened */
  // The bank's own app: "5,600원 결제 / 컴포즈커피 역삼점 | 토스뱅크 체크카드", one amount, a payment word beside it, a shop and a card.
  // …and a line that holds nothing but the name of the movement, the money, the shop: "Prélèvement de 45,60 € par EDF", "Wpływ na konto: 100,00 PLN od …".
  const appLine = !!context.app && single && !blocked && headed && ((card && (here(PURCHASE) || here(DEBIT_NOUN))) ||
    (plainLine && ([...'phsqra'].some((meaning) => here(meaning)) || here(DEBIT_NOUN) || (chosen.role === FEE && !WITHOUT.test(sentence)) || ((here(BILL) || here(SUBSCRIPTION)) && DIRECT_DEBIT.test(sentence)) ||
      // "Zahlung an Migros: CHF 12.50": to a name, or from one.
      (!guessed && reading.direction !== 'unknown' && (here(NEUTRAL) || here(TRANSFER))))));
  const anchored = tail || clock || day || !!reading.balance || amount.sign !== 0 || appLine;
  // "Card xx2809: USD 39.00 at BOOKING.COM. Avl limit …": no verb, but the shape of a booked card line.
  const bare = guessed && !marks.some((mark) => 'DSPOFQT'.includes(mark.meaning) || ('BAL'.includes(mark.meaning) && mark.start < amount.start)) && placed.some((item) => item.role !== '' && 'BAL'.includes(item.role));
  const ledgerLine = shape || (bare && tail && marks.some((mark) => mark.meaning === 'm' && heard(mark)));
  const reports = (mark: WorldMark): boolean => mark.meaning === DEBIT_DONE || mark.meaning === CREDIT_DONE || mark.meaning === NEUTRAL_DONE || mark.meaning === RECEIPT;
  const done = !!ledgerSide || youSent || sentToReader || topped || cardUsed || arrived || marks.some((mark) => reports(mark) && heard(mark));
  const firm = !!column || youSent || sentToReader || topped || cardUsed || arrived || marks.some((mark) => reports(mark) && clauseOf(mark) === at && heard(mark));
  // "Rate your purchase of $45.00 at Nike", "Facture EDF de 45,60 €": a payment is named, and nothing says it was made.
  // A balance, the card's digits, a day, a time or a reference make it the bank's own record, whatever other words it uses.
  const cited = marks.some((mark) => mark.meaning === REFERENCE && /^[\s:.#-]{0,4}(?=[A-Z\d-]*\d)[A-Z\d-]{6,}/.test(source.slice(mark.end, mark.end + 24)));
  const loose = !done && amount.sign === 0 && !anchoredBy && !cited;
  // "Your payment of $12.50 to Jane Doe expired": whose payment it is was said, not that it was made.
  const onlyNamed = done && !ledgerSide && !youSent && !sentToReader && !topped && !cardUsed && !arrived &&
    marks.every((mark) => !reports(mark) || !heard(mark) || (mark.meaning === NEUTRAL_DONE && OWN_NOUN.test(source.slice(mark.start, mark.end))));
  // The card's digits, a day or what is left do not say that the payment was made: "We've stopped a payment of £45.60 … from your account *1234",
  // "Direct Debit £45.60 VODAFONE returned on 12/10. Account ending 1234", "Malipo … yameshindikana. Salio lako ni TSh 12,000".
  const unproven = (!done || onlyNamed) && amount.sign === 0 && !context.wallet;
  // The card, the time and what is left, all three, are the bank's own record of it: "VISA6168 13.12.17 14:18 выдача 5000р ATM 861320 Баланс: 97682.45р".
  const recorded = !!tail && (clock || day) && !!reading.balance;
  const strange = unproven && !recorded ? strangeWord(source, Math.max(clauses[at].start, lead), clauses[at].end, marks, placed) : null;
  // "Paiement de 45,60 € chez FNAC. Il sera débité sous 2 jours": the purchase is told; when the account pays comes behind it.
  const settles = !firm && SETTLES_LATER.test(source.slice(amount.end));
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
    return strangeWord(source, from, to, marks, placed);
  };
  const title = context.titleEnd && context.titleEnd < amount.start && context.titleEnd > (context.lead ?? 0) ? tells(0, context.titleEnd) : null;
  const afterword = context.wallet || !done ? null : title ?? clauses.slice(at + 1, at + 3).map((clause) => (saysItWentThrough(source.slice(clause.start, clause.end)) ? null : tells(clause.start, clause.end))).find((word) => word !== null) ?? null;
  const filled = !!context.wallet && reading.direction === 'credit' && reading.family !== 'refund' && reading.family !== 'cashback' && !/(?<!\p{L})(?:paid|sent)\s+you(?!\p{L})/iu.test(source);
  if (strange || afterword || owedYet || later || filled || settles) { reading.unread = true; why.push(strange ? `word:${strange}` : afterword ? `after:${afterword}` : later ? 'later' : filled ? 'filled' : settles ? 'settles' : 'bill'); }
  const noun = chosen.role === FEE || !!context.wallet || amount.sign !== 0 || [...'nhpartsbuvkyijqz'].some((meaning) => said(meaning));
  // "เงินเข้า 2,500 บาท", "Outgoing transfer", "£5.72 refund from Waitrose": money in and money out say it themselves.
  const strong = !!said(INCOMING) || !!said(OUTGOING) || (!!said(REFUND) && !/[\p{L}\d]/u.test(source.slice(0, amount.start)));
  const digits = source.replace(/\d{1,4}[/.:-]\d{1,2}(?:[/.:-]\d{1,4})?/g, (match) => ' '.repeat(match.length));
  const codes = [...digits.matchAll(/(?<![\d.,*•xX#])\d{4,8}(?![\d]|[.,]\d)/g)].filter((match) => !placed.some(({ figure }) => figure.unit !== null && figure.from <= match.index! && figure.to > match.index!));
  const codeNear = marks.some((mark) => mark.meaning === CODE && codes.some((match) => Math.min(Math.abs(match.index! - mark.end), Math.abs(mark.start - match.index! - match[0].length)) <= 24));
  // A footer that says never to share codes does not undo "debited … balance …".
  // "Purchase 531.70, card *7728, Kod:181879. Available 22,780.27": what is left on the account is only known after the payment, so the code approved it.
  const settled = tail && !!reading.balance && reading.balance.start > amount.end && marks.some((mark) => 'dcnphatr'.includes(mark.meaning) && heard(mark));
  const isCode = !settled && (codeNear || (several(CODE) && !(firm && anchored)) || (said(CODE) && !done));
  // "Your failed transaction was reversed, balance …" is money that came back.
  const returned = !!said(REFUND) && !!said(CREDIT_DONE) && !!reading.balance && reading.direction === 'credit';
  // "Card 9042 spent JPY6,580 …, the amount billed follows your statement" is a purchase; "your statement of 6,580" is not.
  // "Your loan repayment of K230 is due on …" names an instalment still to pay.
  // "Compra por $450.00 en Zara a 3 meses sin intereses con tu tarjeta *1234": the terms of a purchase, told with its card.
  const onTerms = (mark: WorldMark): boolean => /(?<![\d.,])\d{1,2}(?:\s\p{L}+|\s?[x×](?:\s\p{L}+){0,2})\s$/iu.test(source.slice(Math.max(0, mark.start - 24), mark.start));
  const dueHere = marks.some((mark) => mark.meaning === DUE && clauseOf(mark) === at && heard(mark) && !(mark.start > amount.end &&
    marks.some((other) => 'ndpa'.includes(other.meaning) && !(other.meaning === DEBIT_NOUN && over(other, LOAN)) && other.end <= amount.start + 1 && clauseOf(other) === at)));
  const until = !done && UNTIL.test(source.slice(clauses[at].start, clauses[at].end));
  /* told, but not as something that happened to this person: a question, a payment taken back, a refusing word where a name should stand */
  // "… fecha 12/10/2026 09:03 AM. No la reconoce?": the question is another sentence, though "AM." ends none.
  // "… Bal INR 4567.89 Not u?Fwd this SMS to": the line for somebody who did not pay, not a question about the payment.
  const asked = asksToApprove(source.slice(0, amount.start)) || /[?؟？]\s*$/u.test(sentence) && !saysNot(sentence.trimEnd().slice(-24)) && !LINK_ENDS.test(sentence.trimEnd()) && !ifs.some((word) => clauseOf(word) === at && word.start >= amount.end) && !/(?:(?:\d|\b[AP]\.?M|\p{L}{4,}|\))\.\s+|\d{4}\.)[\p{Lu}¿]/u.test(source.slice(amount.end, clauses[at].end));
  const checking = !context.wallet && asksWhetherYou(source, amount);
  const back = marks.find((mark) => mark.meaning === REFUND && heard(mark) && TAKEN_BACK.test(source.slice(mark.start, mark.end)));
  const cameIn = (mark: WorldMark): boolean => 'chiqs'.includes(mark.meaning) && !over(mark, REFUND);
  const takenBack = !!back && (marks.some((mark) => cameIn(mark) && mark.end <= back.start && /^\s*$/.test(source.slice(mark.end, back.start))) ||
    // "Salary credit 7,500.00 to your account has been reversed": nothing else in the sentence, and not "returned to your account".
    (clauseOf(back) === at && back.start >= amount.end && marks.some((mark) => cameIn(mark) && clauseOf(mark) === at && mark.end <= amount.start) &&
      !marks.some((mark) => clauseOf(mark) === at && ('dnpabfv'.includes(mark.meaning) || (mark.meaning === INTO_YOURS && mark.start >= back.end)))));
  // "Compra aprovada … no ARMAZEM DO PORTO devolvida": let through and sent back in one breath.
  const undecided = !!back && clauseOf(back) === at && back.start > amount.end && marks.some((mark) => mark.meaning === DEBIT_DONE && clauseOf(mark) === at && mark.start < amount.end && !over(mark, REFUND) && LET_THROUGH.test(source.slice(mark.start, mark.end)));
  // "Your account was debited 890.00. If it was not you, call 07 00 00 …": no card, shop, day or balance to know it by, only a number to ring.
  const alarm = !tail && !clock && !day && !reading.balance && !shops.length && !context.app && !context.wallet && ifs.some((word) => /(?:\+?\d[\s().–-]{0,2}){7,15}/.test(source.slice(word.start)));
  // …and an amount that is only near. Beside a figure in another currency it is the usual word for the converted one.
  // So it is in "Purchased approx KD 1.919 in UNITED STATES on KNET Card": bought abroad, told in the card's own money.
  const nearly = !usable.some((item) => item !== chosen && currencyOf(item) !== currencyOf(chosen)) && !ABROAD.test(source.slice(amount.end)) && (NEAR_BEHIND.test(source.slice(amount.end)) || NEAR_AHEAD.test(source.slice(clauses[at].start, amount.start)));
  // "The transaction did not push through", "Transakcja nie doszła do skutku", "wasn't accepted for $45.60".
  const denied = saysNotDone(source, amount, (meanings, from, to) => marks.some((mark) => meanings.includes(mark.meaning) && mark.start >= from && mark.start < to),
    (place) => marks.some((mark) => mark.meaning === FAILED && mark.start <= place && mark.end > place));
  // "Your prescription is ready. You paid $12.50 last time."
  const earlier = LAST_TIME.test(sentence);
  // "PAYMENT GBP 45.60 TO VODAFONE RETURNED ACCOUNT 1234", "Recibo de ENDESA 45,60 € devuelto".
  // Where nothing else says that money came in, it is as likely a debit the bank refused as one it paid back.
  const alsoCame = reading.direction === 'credit' && (here(INTO_YOURS) || here(PURCHASE) || !!reading.balance || marks.some((mark) => 'chi'.includes(mark.meaning) && clauseOf(mark) === at && heard(mark) && !over(mark, REFUND) && !isUndone(source.slice(mark.start, mark.end))));
  const cameHome = !alsoCame && cameBack(source, amount, (from, to) => marks.some((mark) => 'CNJR'.includes(mark.meaning) && mark.start < to && mark.end > from));
  // "Dauerauftrag … wurde erfasst", "Your dispute of $45.60 at …": about a payment, and none itself.
  const paperwork = !context.wallet && isPaperwork(marked, marks.filter((mark) => mark.meaning === DEBIT_DONE && clauseOf(mark) === at && heard(mark)).map((mark) => source.slice(mark.start, mark.end)));
  // "You spent ¤ at Tesco and ¤ at Pret": every figure of the sentence that has a currency.
  const figures = placed.map(({ figure }) => figure).filter((figure) => figure === amount || (figure.unit !== null && figure.start >= clauses[at].start && figure.end <= clauses[at].end)).sort((a, b) => b.start - a.start);
  const twice = twoPayments(figures.reduce((text, figure) => `${text.slice(0, figure.start)}¤${text.slice(figure.end)}`, source.slice(0, clauses[at].end)).slice(clauses[at].start));
  // "[Payment returned] £45.60 paid to Netflix", "[Transfer Reversed] You have sent …": the title takes back what the text tells.
  const titled = context.titleEnd && context.titleEnd < amount.start ? context.titleEnd : 0;
  // "[Te han devuelto dinero] DECATHLON ha devuelto …": told twice, and the text itself says that the money came in.
  const recalled = !!titled && !context.wallet && another !== 'paid-you' &&
    !marks.some((mark) => (mark.meaning === REFUND || mark.meaning === CREDIT_DONE) && clauseOf(mark) === at && mark.start >= titled && heard(mark)) && (titleUndoes(source.slice(0, titled)) || marks.some((mark) => mark.meaning === REFUND && mark.end <= titled)) &&
    // "[Rückbuchung] Café Laterne -24,99 €": the text has no verb, and still reads as money spent.
    (reading.direction === 'debit' || marks.some((mark) => mark.meaning === DEBIT_DONE && clauseOf(mark) === at && mark.start >= titled && heard(mark) && !over(mark, REFUND) && !isUndone(source.slice(mark.start, mark.end))));
  const righted = wasPutRight(source, amount, reading.direction === 'credit', (meanings, from, to) => marks.some((mark) => meanings.includes(mark.meaning) && mark.start >= from && mark.start < to));
  const doubted = twice || recalled || righted || another === 'spent' || asked || checking || takenBack || undecided || alarm || nearly || twoStories || theirs || denied || earlier || cameHome || paperwork || !!said(DOUBTED);
  if (takenBack) reading.direction = 'debit'; else if (undecided || twoStories || theirs || recalled) reading.direction = 'unknown';
  // "You spent £342.00 this month with card ending 1234": a sum of payments, though the card is named. A shop or a clock makes it one.
  const told = source.slice(clauses[at].start, clauses[at].end);
  const tally = (!reading.tail && SEVERAL.test(told)) || !clock && ((!shops.length && marks.some((mark) => mark.meaning === SUMMARY && clauseOf(mark) === at && heard(mark)) &&
    marks.some((mark) => mark.meaning === DEBIT_DONE && clauseOf(mark) === at && heard(mark) && over(mark, PURCHASE))) ||
    // "You've spent $45.00 at Nike this month" adds one shop's payments up.
    ((!shops.length || !anchoredBy) && (THIS_PERIOD.test(told) || PAST_PERIOD.test(told)) && SPENT.test(told)));
  if (tally) why.push('tally');
  if (doubted) why.push(twice ? 'two-payments' : recalled ? 'recalled' : righted ? 'put-right' : another === 'spent' ? 'another-spent' : denied ? 'denied' : earlier ? 'earlier' : cameHome ? 'came-back' : paperwork ? 'paperwork' : asked || checking ? 'asked' : takenBack ? 'taken-back' : undecided ? 'undecided' : alarm ? 'alarm' : nearly ? 'nearly' : twoStories ? 'two-stories' : theirs ? 'theirs' : 'doubted');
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
  /** A finished word for money out, or for either way: "принят", "aprovado", "списано". */
  const toldDone = (mark: WorldMark): boolean => (mark.meaning === DEBIT_DONE || mark.meaning === NEUTRAL_DONE || mark.meaning === RECEIPT) && heard(mark);
  // "Compra aprovada no cartão final 2290 … inválida": refused and told as done in one breath, which only the reader can settle.
  // "Tu préstamo de 5.000 € ha sido aprobado", "대출 5,000,000원이 승인되었습니다", "Kart limitiniz … onaylandı": granted, and nothing paid out.
  const lent = marks.some((mark) => (mark.meaning === LOAN || mark.meaning === LIMIT) && clauseOf(mark) === at && heard(mark));
  const granted = lent && amount.sign === 0 && !reading.tail && !reading.balance && here(APPROVED) &&
    !marks.some((mark) => (NEUTRAL + DEBIT_NOUN + BILL + SUBSCRIPTION).includes(mark.meaning) && clauseOf(mark) === at && !over(mark, LOAN + LIMIT + APPROVED));
  // "Convert your spend of Rs.12,345 at CROMA on card XX1234 into EMI" opens with the order: the card is that of the earlier purchase.
  const split = amount.sign === 0 ? SPLIT_OFFER.exec(sentence) : null;
  const inParts = !!split && ((!anchoredBy && !cited) || (!done && !/[\p{L}\d]/u.test(sentence.slice(0, split.index))));
  // "Sam sent you an invoice for £45.00", "heeft je een Tikkie gestuurd van € 12,50": what came is the paper, not the money.
  const brought = marks.filter((mark) => clauseOf(mark) === at && heard(mark) && (mark.meaning === CREDIT_DONE || mark.meaning === SENDING));
  const besides = (meanings: string, before: number): boolean => marks.some((mark) => meanings.includes(mark.meaning) && clauseOf(mark) === at && mark.end <= before && !brought.some((other) => other.start < mark.end && other.end > mark.start));
  const paper = topped || cardUsed || !brought.length || besides('dZY', source.length) ? -1 : requestAt(marked);
  const askedFor = paper >= 0 && !besides('ztpqhsr', clauses[at].start + paper);
  if (granted || example) { reading.status = 'promo'; why.push('aside'); }
  else if (marks.some((mark) => mark.meaning === FAILED && heard(mark) && !elsewhere(mark)) && !returned) {
    reading.status = 'failed';
    // …but not "couldn't be completed", where the refusing word stands at the finished one.
    if (marks.some((mark) => (toldDone(mark) || (mark.meaning === CREDIT_DONE && heard(mark))) && clauseOf(mark) === at && !marks.some((other) => other.meaning === FAILED && other.start < mark.end + 4 && other.end > mark.start - 12))) why.push('also-done');
  }
  else if (isCode) reading.status = 'code';
  else if (!done && OFFERED.test(source.slice(Math.max(clauses[at].start, lead), amount.start))) reading.status = 'promo';
  else if (loose && (OFFERED_AFTER.test(source.slice(amount.end)) || PRICE_TALK.test(source))) reading.status = 'promo';
  // …unless the card, the day, the time or the balance makes it the alert itself, with the offer added.
  else if (inParts) { reading.status = 'promo'; why.push('aside'); }
  else if (amount.sign === 0 && !anchoredBy && !cited && ASKS_OPINION.test(source.slice(Math.max(clauses[at].start, lead)))) { reading.status = 'informational'; why.push('notice', 'aside'); }
  else if (!verbs.some((mark) => mark.meaning === DEBIT_DONE) && ORDER_SENT.test(sentence)) { reading.status = 'informational'; why.push('notice', 'aside'); }
  else if (said(REQUEST) || askedFor || CHARGED_YOU.test(source.slice(lead))) reading.status = 'request';
  else if (said(NOTICE) || NOT_THEIRS.test(source)) { reading.status = 'informational'; if (here(NOTICE)) why.push('notice'); }
  else if (!settles && ((firm ? here(FUTURE) : said(FUTURE)) || WILL_BE.test(marked))) {
    reading.status = 'future';
    // "Платеж 18 450 ₸ принят, спасибо! Списано с Kaspi Gold. Следующий платеж 12 ноября": what is still to come is another payment.
    if (!here(FUTURE) && marks.some(toldDone)) why.push('also-done');
  }
  else if (marks.some((mark) => mark.meaning === PENDING && heard(mark) && !(clauseOf(mark) !== at && ((mark.undoes && firm) || standsForAll(source, mark))))) reading.status = 'pending';
  else if ((until || dueHere || (said(DUE) && !anchored && !noun)) && !done) reading.status = 'due';
  else if ((here(PROMO) || several(PROMO)) && !(reading.balance || (firm && tail) || ((firm || tail) && !marks.some((mark) => mark.meaning === PROMO && !onTerms(mark))))) {
    reading.status = 'promo';
    if (marks.some((mark) => toldDone(mark) && clauseOf(mark) === at)) why.push('also-done');
  }
  else if ((said(SUMMARY) && !tail && !reading.balance) || tally) reading.status = 'informational';
  else if (!doubted && !reading.unread && reading.principal && (((done || (noun && (anchored || strong))) && !guessed && reading.direction !== 'unknown') || ledgerLine)) reading.status = 'posted';
  else if (noun || done || (bare && (tail || clock))) reading.status = 'likely';
  else if (marks.some((mark) => mark.meaning === DUE)) reading.status = 'due';
  else reading.status = 'unknown';
  return reading;
};
