/**
 * Which of the digits an alert prints are those of the reader's own card or account.
 *
 * An alert also prints other people's: the payee's account or phone number, the card a wallet was filled from, a shop's
 * number, a reference, "not you? *6272". Money out leaves the card or account named after "from", or named with no side
 * at all; money in reaches the one named after "to". Where only the other side's digits stand, nothing is said: a missing
 * card is better than somebody else's.
 */
import type { UniversalBankEvent } from '@/lib/universal-types';
import { asciiDigits } from '@/lib/world-fold';
import type { WorldMark, WorldReading } from '@/lib/world-alert-reader';

/** "your account", "tu cuenta", "Ihrem Konto", "hesabınız", "حسابك". */
export const YOURS = /(?<!\p{L})(?:your|ur|yr|tu|tus|su|sus|votre|vos|ton|ta|mon|ihr|ihre[mnrs]?|dein|deine[mnrs]?|uw|je|jouw|seu|sua|teu|tua|tuo|suo|din|dit|ditt|twoj\p{L}*|vas\p{L}*|v[aá][sš]\p{L}*|ваш\p{L}*|σας|akaun anda|rekening anda|anda)(?!\p{L})|(?:[ıiuü]n[ıiuü]z|[ıiuü]n[ıiuü]za|[ıiuü]n[ıiuü]zdan)(?!\p{L})|(?:حساب|بطاق[ةت]|محفظت)ك|您|你的|你嘅|閣下|阁下|お客様|고객님|회원님|חשבונך|حساب شما|ของท่าน|ของคุณ|आपके|আপনার|آپ کے/iu;
/** "na kartu", "en tu tarjeta", "na conta", "sul tuo conto": where the money landed. "de la cuenta" and "from the account" are where it came from. */
const LANDS_ON = /(?<!(?<!\p{L})(?:de|da|do|del|dal|from|von|vom|od|z|ze|s|из|с|со|від|з)\s)(?<!\p{L})(?:na|no|em|en|in|on|to|into|auf|aan|op|naar|sur|au|à|á|al|alla|sul|sulla|sui|nel|nella|till|til|på|pe|în|на|в|στ\p{L}+|σε|ke|vào)\s(?:(?:your|the|my|tu|su|mi|la|el|sua|seu|a|o|votre|le|tuo|tua|suo|il|ihre?[mnrs]?|deine?[mnrs]?|uw|je|de|din|ditt|dit|vas\p{L}*|v[aá][sš]\p{L}*|ваш\p{L}*)\s){0,2}$/iu;

/** "in your Meezan Bank A/C": the bank's name stands between "your" and the account. */
const IN_NAMED = /(?<!\p{L})(?:in|into|to|on|en|na|em|auf|op|sur|dans|în|w)\s(?:your|ur|tu|su|sua|seu|votre|ihre?[mnrs]?|deine?[mnrs]?|uw|je)\s(?:(?:\p{Lu}[\p{L}&.'’-]*|bank|of|the)\s){1,5}$/u;
export const landsOn = (before: string): boolean => LANDS_ON.test(before.slice(-24)) || IN_NAMED.test(before.slice(-64));
/** "เข้าx735190", "เข้าบ/ชx7106": into this account. */
const THAI_ONTO = /เข้า\s?(?:บ\/ช|บช\.?|บัญชี)?\s?[xX*]*-?$/u;

export interface OwnDigits { digits: string; start: number; end: number; kind: 'card' | 'account' }
interface Printed extends OwnDigits {
  /** Digits stand before the mask as well: "0712***309" is a phone number unless a card or account word says otherwise. */
  numbered: boolean;
  masked: boolean;
}

/** "*1234", "XX1234", "...1234", "(***'2806')", "ชX7106", "0190****217", "5306*" in Arabic: digits the bank has shortened. */
const SHORTENED: readonly RegExp[] = [
  /(?:[*•●·∗＊#…⁎~]|(?<![\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}])[xX]+|\.{2,})['’ -]{0,2}(\d{3,8})(?!\d|[.,]\d)/gu,
  /(?<!\d)\d{2,6}[*•●xX#]{2,}(\d{2,5})(?!\d)/gu,
  /[*•●xX]{2,}\d{2,6}-(\d{3,4})(?![\d-])/gu,
  /(?<![\d-])\d{3}-\d{4,8}-(\d{3})(?![\d-])/gu,
  /(?<![\d*•.,/:-])(\d{4})\*(?![\d*])/gu,
];
/** "VISA4821", "МИР5493", "сч7306", "Karta5.7729", "KB국민카드(1234)승인": the kind of card and its digits in one word. */
const IN_ONE_WORD: readonly RegExp[] = [
  /(?<![\p{L}\d])(?:visa|mir|мир|ecmc|mastercard|maestro|electron|сч[её]т|карта)[-*]?(\d{4})(?!\d|[.,]\d)/giu,
  /(?<![\p{L}\d])karta\s?\d\.(\d{4})(?!\d)/giu,
  // "عبر:6543;مدى", "By:6543;mada", "A/cX6621".
  /(?:عبر|بواسط[ةه]|\bby|\bvia)\s?[:：]\s?\*{0,4}(\d{4})(?=\s?[;؛])/giu,
  /(?<!\p{L})a\/c\s?[xX*]+(\d{3,5})(?!\d)/giu,
  // "신한체크승인 김*연(3482)": the card's digits behind its holder's masked name.
  /\p{Script=Hangul}\*{1,2}\p{Script=Hangul}{0,2}\s?[([](\d{4})[)\]]/gu,
  // "Paid using UPI from HDFC Bank - 4406"
  /(?<!\p{L})(?:from|using|via|with)\s(?:your\s)?(?:\p{Lu}[\p{L}&.]*\s){1,4}?(?:[Bb]ank|A\/c|[Aa]ccount|[Cc]ard)\s?[-–]\s?(\d{4})(?!\d|[.,/-]\d)/gu,
  // "COMPRA 5561 NETFLIX.COM" (Portugal)
  /(?<!\p{L})COMPRA\s(\d{4})\s(?=\p{Lu}{2})/gu,
  // "SD TK 0071000834512".
  /(?<!\p{L})TK\s?[:：]?\s?(\d{6,16})(?!\d|[.,]\d|\s?[xX*]{2})/gu,
  /(?:삼성|신한|현대|롯데|하나|우리|국민|KB|농협|NH|비씨|BC|씨티|카카오|토스|케이|기업|IBK|수협|광주|전북|제주|신협|우체국)(?:카드|체크|신용|뱅크){0,2}\s?[)\]]?\s?[([]?(\d{4})[)\]]?(?=\s?(?:체크|신용)?(?:승인|취소|사용|결제|출금))/gu,
];
/** "Not you? *6272", "Dial *966#", "Call 1-800-...1234": a number to ring. */
const TO_RING = /(?:[?？؟]|(?<!\p{L})(?:dial|call|ring|text|sms|txt|tel|phone|hotline|whatsapp|اتصل(?:\s+ب|وا)?|hub|hubungi|llam[ae]|ligue|chiama|appelez|звоните|חייגו))[\s:.-]{0,3}$/iu;
/** "via card", "using", "عبر", "con tu": how the money was moved. Before the reader's card it says what they paid with. */
const BY_MEANS = /(?<!\p{L})(?:via|by|using|with|w\/|through|on|con|com|amb|avec|ku|mit|met|med|par|por|cu|z|s|со?|з|із|عبر|بواسط[ةه]|باستخدام|من خلال|عن طريق)[\s:：]{0,3}(?:(?:your|the|my|tu|su|votre|la|le|el|ihrer?|uw|din)\s){0,2}$/iu;
/** Small words that also stand inside a name: "Banco del Pacífico", "AHMED AL HINAI". */
const PARTICLE = /^(?:al|el|la|de|del|da|do|di|dos|das|du|van|von|bin|ben|a)$/iu;
const DAY_AND_MONTH = /^(?:0[1-9]|[12]\d|3[01])(?:0[1-9]|1[0-2])$/;
/** "To card", "kartaga", "ke rekening": the word itself says where the money went. */
const ONTO_WORD = /(?:karta|kartasi|hisob|schot)(?:ga|iga)$|^(?:карта|шот|есеп)(?:ға|сына|қа)$|^(?:számlára|kártyára|tilille|kortille|kontole|kartele|karteile)$/iu;

/** "*9876 nolu hesaptan *1234 nolu hesabınıza": Turkish and its kin put the digits first, and the ending of the word says which way. */
const CASED = /^['’]?\s?(?:nolu|no['’]?lu|numaralı|nömrəli|raqamli|нөмірлі)\s(?:\p{L}+\s)?((?:hesa[bp]|kart|hisob|шот|карта)\p{L}*)/iu;
/** "*9876 hesabından *1234 hesabınıza": the same right behind the digits. Only words with the ending itself: "kart" alone says nothing, and "karta" is Polish. */
const CASED_AT_ONCE = /^['’]?\s((?:(?:kredi\s|banka\s)?kart|hesab)[ıi](?:n[ıi]z|m)?n?(?:dan|a)|hesaptan|hesaba|karttan|(?:hisob|karta)(?:ingiz|ngiz)?(?:dan|ga)|(?:шот|карта)(?:ыңыз|ңыз)?(?:дан|тан|ға|қа|га)|эсе(?:п|биңиз)(?:тен|ден|ке|ге))(?!\p{L})/iu;
const casedWord = (behind: string): string => (CASED.exec(behind) ?? CASED_AT_ONCE.exec(behind))?.[1] ?? '';

/**
 * Digits before the mask: "78***3092", "2290197***418" and "257 68 *** 120" are phones. "4169**7203" is a card,
 * "110-***-728145" and "1410000***7715" are accounts: those end in four digits or more.
 */
const PHONE_LIKE = /(?<![\d-])\d{2,}(?:[*•●·xX#]+|\s?[*•●·xX#]{2,}\s?)$/u;
const CARD_LIKE = /(?<![\d-])(?:[2-69]\d{3}|\d{6,8})[*•●·xX#]{2,}$/u;
/** "Výdaj na kontě", "на счёте", "na rachunku": on the account, not onto it. */
const STAYS = /^(?:kont[eě]|[úu][čc]t[eě]|[úu][čc]tu|koncie|rachunku|ra[čc]unu|сч[её]те|рахунку)$/iu;
/** "your du account 1234567", "Etisalat account 9876": the number the biller knows the reader by. */
const BILLERS = /(?<![\p{L}\d])(?:du|etisalat|e&|dewa|sewa|addc|aadc|fewa|salik|darb|mawaqif|stc|mobily|zain|virgin mobile|ooredoo|vodafone|water|electricity|gas|utility|loan|mortgage|vehicle)\s(?:\p{L}+\s)?$/iu;
const GIVEN = /(?<!\p{L})(?:payment|paid|credited|deposited|topped up|recharged|دفعتك|الدفع|لحساب)(?!\p{L})(?:[^.\n]|\.\d){0,24}?(?:\b(?:to|into|towards)\s(?:(?:your|the)\s)?(?:\p{L}+\s)?|\sل)$/iu;
/** "向尾号9012的账户转账", "至帳號末四碼9012", "口座9012へ", "9012 계좌로", "לחשבון 9012": the account the money was sent to. */
const SENT_BEFORE = /(?:[向至给給往到]|[汇匯转轉]入|存入)\s?(?:尾号|尾號|账户|帳戶|帳號|账号|末四[码碼]|末4[码碼]|[后後]四[位码碼]|[为為的]|\s){0,4}$/u;
/** "تم تحويل 300 جنيه لرقم 010****2034": the number it was sent to. */
const TO_NUMBER = /(?<!\p{L})(?:لل?|[إا]ل[ىي]\s)(?:ال)?رقم\s(?:(?:ال)?(?:هاتف|موبايل|محفظ[ةه])\s)?[+\d*•●·xX-]*$/u;
const SENT_AFTER = /^\s?[)）\]」]?\s?(?:の?口座|番口座|番|계좌|통장)?\s?(?:へ|宛|に|(?:으)?로)(?!\p{Script=Hangul}|から)/u;
const SENT_WORD = /(?<!\p{L})ל(?:חשבון|ח-ן|כרטיס)$/u;
/** "حوالة صادرة / لـ سعد القحطاني / لحساب *4000": in a transfer, the account the money went to. */
const SENT_TO_ACCOUNT = /(?<!\p{L})لل?(?:حساب|بطاق[ةه]|[آا]يبان)$/u;
const CHARGED = /debit|charg|carg|belast|addebit|imput|pr[ée]lev|obci[ąa]|списан/iu;
/** "Credit Card (3821)", "By:6543;mada", "بطاقة مدى: 7777*": what the line beside the digits calls the card. */
export const cardSort = (source: string, start: number, end: number): 'credit' | 'debit' | 'unknown' => {
  const line = source.slice(Math.max(source.lastIndexOf('\n', start - 1) + 1, start - 40), Math.min((source.indexOf('\n', end) + 1 || source.length + 1) - 1, end + 24));
  const credit = /\b(?:credit|covered|charge)\b|[إا]ئتمان/iu.test(line); const debit = /\b(?:debit|mada|prepaid)\b|مدى|مدي|الخصم المباشر|السحب الآلي|الصراف/iu.test(line);
  return credit === debit ? 'unknown' : credit ? 'credit' : 'debit';
};
const printedDigits = (source: string, marks: readonly WorldMark[], theirs: string[]): Printed[] => {
  const text = asciiDigits(source); const found: Printed[] = [];
  const kind = (from: number, to: number): 'card' | 'account' => {
    const away = (mark: WorldMark) => (mark.end <= from ? from - mark.end : mark.start >= to ? mark.start - to + 12 : 0);
    const best = marks.filter((mark) => 'CN'.includes(mark.meaning) && mark.start < to + 24 && mark.end > from - 48).reduce<WorldMark | null>((a, b) => (!a || away(b) < away(a) ? b : a), null);
    return best?.meaning === 'N' ? 'account' : 'card';
  };
  const add = (digits: string, start: number, masked: boolean, numbered: boolean, as?: 'card' | 'account') => {
    const end = start + digits.length;
    if (found.some((other) => other.start < end && other.end > start)) return;
    // "NAME** 2025-07-17", "**12/10": a day, not an account.
    // "095XXX62XXX01", "***374-001": the number goes on.
    if (/^(?:[-/.]\d{1,2}(?:[-/.]\d|(?!\d))|-\d{3,4}(?![\d-])|-\d{3,}-\d|--|[\s-]?[*•●·…#]{2}|[\s-]?[xX]{2})/.test(text.slice(end, end + 14))) return;
    found.push({ digits: digits.slice(-4), start, end, kind: as ?? kind(start, end), masked, numbered });
  };
  for (const pattern of SHORTENED) for (const match of text.matchAll(pattern)) {
    const start = match.index + match[0].length - match[1].length;
    const lead = text.slice(Math.max(0, match.index - 14), start);
    // "KROGER #442", "HARRIS TEETER #0301": a shop's number, unless a card or account word stands before the sign.
    if (/#['’ -]{0,2}$/.test(lead) && !/[#\d][#]['’ -]{0,2}$/.test(lead) && !marks.some((mark) => 'CNE'.includes(mark.meaning) && mark.end <= match.index + 1 && match.index - mark.end <= 4) && !/(?<!\p{L})your\s?$/iu.test(text.slice(0, match.index))) continue;
    // "+97150***7569", "+····1212".
    if (/\+[\d*•●·…-]*$/.test(lead)) { if (theirs) theirs.push(match[1].slice(-4)); continue; }
    // "*182*8*1#", "*894#".
    if (/^(?:#|\*[A-Za-z\d])/u.test(text.slice(start + match[1].length)) || TO_RING.test(text.slice(Math.max(0, match.index - 14), match.index))) continue;
    add(match[1], start, true, PHONE_LIKE.test(lead) && !(match[1].length > 3 && CARD_LIKE.test(lead)));
  }
  for (const pattern of IN_ONE_WORD) for (const match of text.matchAll(pattern)) add(match[1], match.index + match[0].lastIndexOf(match[1]), true, false, /^(?:сч|a\/c|tk)/iu.test(match[0]) ? 'account' : 'card');
  for (const mark of marks) {
    if (!'ECNgo'.includes(mark.meaning)) continue;
    const party = 'go'.includes(mark.meaning); const after = text.slice(mark.end, mark.end + 28);
    if (party && !/^\s?[:：]/.test(after) && !(mark.meaning === 'g' && /^\s\d{4}\s\p{L}/u.test(after))) continue;
    const beside = (mark.meaning === 'E' ? /^[\s:.()#-]{0,3}(?:[\p{L}\u0640]{1,4}[\s:.]{1,2}|[بل]\u0640?)?(\d{3,5})(?!\d|[.,:/]\d|[\s-]?(?:[*•●·…#]+|[xX]{2,})[\s*•xX-]*\d|--|\s?-\s?\d{1,4}(?!\d|[.,])|-\d{3,}-\d)/u
      // "TK 0071000834512", "so scheta dk4418", "conta 0032 1145".
      : mark.meaning === 'N' ? /^(?:\s(?:with|in|no\.?|number))?[\s:.()#-]{0,4}(?:[a-z]{2})?(\d{3,18})(?!\d|[.,:/]\d|[\s-]?(?:[*•●·…#]+|[xX]{2,})[\s*•xX-]*\d|--|\s?-\s?\d{1,4}(?!\d|[.,])|-\d{3,}-\d)/u : /(?:ing|with|in)$/iu.test(source.slice(mark.start, mark.end)) ? /^(?:\s(?:with|in))?[\s:#]{0,3}(\d{3,5})(?!\d|[.,:/]\d)/ : /^(?:[\s:：.()#-]{1,4}(?=\d{3})|(?=\d{4}))(\d{3,4})(?!\d|[.,:/]\d|[\s-]?(?:[*•●·…#]+|[xX]{2,})[\s*•xX-]*\d|--|\s?-\s?\d{1,4}(?!\d|[.,])|-\d{3,}-\d)/).exec(after);
    if (beside) add(beside[1], mark.end + beside[0].length - beside[1].length, false, false, party ? 'account' : undefined);
    if (mark.meaning !== 'E') continue;
    // Turkish, Korean and Japanese put the digits first: "5818 ile biten".
    const from = Math.max(0, mark.start - 10); const first = /(?<![\d.,])(\d{4})[\s'’]{0,2}\p{L}{0,3}\s?$/u.exec(text.slice(from, mark.start));
    if (first) add(first[1], from + first.index, false, false);
  }
  return found.sort((a, b) => a.start - b.start);
};

/** "Your payment of AED 313.95 for account 065000000 has been received": the account a bill was paid for is the phone company's. */
const PAID_FOR = /(?<!\p{L})payment(?!\p{L})(?:(?!(?<!\p{L})(?:processed|completed|executed|debited|deducted|charged|successful(?:ly)?)(?!\p{L}))[^\n])*(?<!\p{L})for\s+(?:(?:your|the)\s+)?(?:\p{L}+\s+)?(?:account|a\/c|acct)\s*(?:no\.?|number)?[\s:]*$/iu;

/** "from your friend's Visa ending 5521": a card of somebody the reader knows. */
const SOMEBODYS = /(?<!\p{L})(?:friend|partner|wife|husband|son|daughter|mother|father|mum|mom|dad|brother|sister|child|roommate|flatmate|colleague|neighbou?r|spouse|boyfriend|girlfriend|family\s+member)['’]s(?:\s+\p{L}+){0,4}\s*$/iu;

/** The reader's own digits; `also`: another card or account of theirs; `theirs`: a payee's, a payer's, a phone number or a reference. */
export const worldOwnDigits = (source: string, reading: Pick<WorldReading, 'marks' | 'family' | 'figures'> & { direction: UniversalBankEvent['direction'] }): { own: OwnDigits | null; also: string[]; theirs: string[]; sure: number } => {
  const { marks, direction, family } = reading; const debit = direction !== 'credit';
  const sending = marks.some(({ meaning }) => meaning === 'V') || family === 'transfer';
  const scored: { digits: Printed; score: number }[] = []; const also: string[] = []; const theirs: string[] = [];
  // "*165*S*15000 RWF": money is not an account.
  const printed = printedDigits(source, marks, theirs).filter(({ start, end }) => !reading.figures.some(({ figure }) => figure.start < end && figure.end > start) ||
    marks.some((mark) => 'CNE'.includes(mark.meaning) && mark.end <= start && start - mark.end <= 2)); let taken = 0;
  for (const digits of printed) {
    const { start, end } = digits;
    const lead = source.slice(Math.max(0, start - 100), start); const from = start - lead.length;
    // The line, or the sentence, the digits stand in. "No. XX1234" and "a/c. 1234" end none.
    const cut = Math.max(lead.lastIndexOf('\n') + 1, ...[...lead.matchAll(/(?:\p{L}{3,}|\d|\))[.!?;]\s+(?=\p{Lu})/gu)].map((match) => match.index + match[0].length));
    const here = from + Math.max(0, cut);
    const mask = here + (/[^\p{L}\s]*[xX]{0,12}[^\p{L}]*$/u.exec(source.slice(here, start))?.index ?? start - here);
    if (marks.some((mark) => mark.meaning === 'R' && mark.start >= here && mark.end <= start && mask - mark.end <= 2)) { theirs.push(digits.digits); continue; }
    if ((debit && PAID_FOR.test(source.slice(here, mask))) || SOMEBODYS.test(source.slice(here, mask))) { theirs.push(digits.digits); continue; }
    // The last "from" or "to" before the digits, unless a figure, the verb or other digits have come since. "del Pacífico"
    // and "AL HINAI" are parts of a name.
    const sides = marks.filter((mark) => 'gow'.includes(mark.meaning) && mark.start >= Math.max(here, taken) && mark.end <= start && start - mark.end <= 90 &&
      !(PARTICLE.test(source.slice(mark.start, mark.end)) && /\p{Lu}[\p{L}*.]*\s$/u.test(source.slice(Math.max(0, mark.start - 24), mark.start)) && /^\s\p{Lu}/u.test(source.slice(mark.end, mark.end + 2))) &&
      // "terminant par", "caja de ahorro": inside the card or account word itself.
      !marks.some((other) => 'CNE'.includes(other.meaning) && other.start <= mark.start && other.end >= mark.end && other.end - other.start > mark.end - mark.start) &&
      !reading.figures.some(({ figure }) => figure.start >= mark.end && figure.end <= start) && !marks.some((other) => 'dcZ'.includes(other.meaning) && other.start >= mark.end && other.end <= start))
      .sort((a, b) => b.end - a.end || b.start - a.start);
    const field = Math.max(-1, ...marks.filter((mark) => 'CN'.includes(mark.meaning) && mark.start >= here && mark.end <= start && start - mark.end <= 24 &&
      /^\s?[:：]/.test(source.slice(mark.end, mark.end + 2)) && /[,;|،؛]\s*$/u.test(source.slice(Math.max(0, mark.start - 3), mark.start))).map((mark) => mark.start));
    const latest = sides.find((mark) => mark.start >= field) ?? null; taken = end;
    // "kutoka kwa": of two label words side by side the first one says which way.
    const last = (latest && latest.meaning !== 'g' && sides.find((mark) => mark.meaning === 'g' && mark.end <= latest.start && latest.start - mark.end <= 1)) || latest;
    // The card or account word that belongs to these digits: not one that stands before the "from" or "to".
    const beside = marks.filter((mark) => 'CNE'.includes(mark.meaning) && mark.start >= Math.max(here, last ? last.start : 0) && (mark.end <= start ? mask - mark.end <= 24 : mark.start - end <= 12 && !/[.\n;؛،,]/.test(source.slice(end, mark.start)))).sort((a, b) => b.start - a.start);
    const word = beside.find((mark) => mark.end <= start && 'CN'.includes(mark.meaning)) ?? beside.find((mark) => mark.end <= start) ?? beside[0] ?? null;
    const opens = word && word.end <= start ? word.start : mask; const since = Math.max(here, last && last.end <= opens ? last.end : 0);
    const says = (meaning: string) => !!last && sides.some((mark) => mark.start === last.start && mark.end === last.end && mark.meaning === meaning);
    const yours = YOURS.test(source.slice(Math.max(since, opens - 40), start)) || (word !== null && word.start >= end && YOURS.test(source.slice(end, word.end))) || says('w');
    const lands = word !== null && !(debit && STAYS.test(source.slice(word.start, word.end))) && ((word.end <= start && landsOn(source.slice(here, opens))) || ONTO_WORD.test(source.slice(word.start, word.end)) || /(?:[ae]|[аәе])$/iu.test(casedWord(source.slice(end, end + 40))));
    const means = BY_MEANS.test(source.slice(Math.max(here, opens - 24), opens));
    const cased = casedWord(source.slice(end, end + 40)); const leaves = /(?:[dt][ae]n|[дт][ае]н)$/iu.test(cased);
    const payer = says('g') || leaves; const payee = says('o') && !(says('m') && !sending);
    let score = 0;
    // "charged to card *8831", "addebito sul conto *3310", "compra para o cartão final 4417": only money that is sent goes to somebody's card.
    // A purchase is told by its card, a transfer by the account it left.
    const card = digits.kind === 'card' && word !== null;
    // A refund names the card the purchase was paid with.
    const undone = family === 'refund' || marks.some(({ meaning }) => meaning === 'p');
    // "debited to A/C 0120XXXXX318": the account that was charged.
    const charged = !!last && marks.some((mark) => mark.meaning === 'd' && mark.end <= last.start && last.start - mark.end <= 3 && CHARGED.test(source.slice(mark.start, mark.end)));
    if (word && digits.kind === 'account' && BILLERS.test(source.slice(Math.max(0, opens - 30), opens))) { theirs.push(digits.digits); continue; }
    // "To:NAME / Acc:195": a line of its own under the other side's name. Nobody can tell whose it is.
    if (!last && word && digits.kind === 'account' && sending && marks.some((mark) => mark.meaning === (debit ? 'o' : 'g') && mark.start === source.lastIndexOf('\n', here - 2) + 1 && mark.end < here)) continue;
    // "Your payment to the account number 0501232543", "credited to your du account": the account that was paid.
    const given = !charged && GIVEN.test(source.slice(here, opens));
    const onto = THAI_ONTO.test(source.slice(here, start));
    const others = debit && family !== 'card-payment' && (onto || SENT_BEFORE.test(source.slice(here, start)) || (sending && TO_NUMBER.test(source.slice(here, start))) ||
      (!card && (SENT_AFTER.test(source.slice(end, end + 12)) || (word !== null && SENT_WORD.test(source.slice(Math.max(0, word.start - 3), word.end))))) ||
      (sending && !yours && word !== null && SENT_TO_ACCOUNT.test(source.slice(Math.max(0, word.start - 3), word.end))));
    if (others) { theirs.push(digits.digits); continue; }
    if (debit) score = card && (means || !sending) ? (means && !lands ? 5 : 4.5) : charged || (yours && !given) || (payer && !payee) ? 4 : lands && !sending && !given ? 2 : payee || lands || given ? 0 : word ? 2 : digits.numbered ? 0 : 1;
    // "from your own account 0002": the reader's as well, but not where this money arrived.
    else score = onto ? 4 : payer && !lands ? (yours ? 1.5 : 0) : yours ? 4 : means && !lands ? (undone ? 3 : 0) : lands || payee ? 4 : word ? (family === 'topup' && digits.kind === 'card' ? 0 : 2) : digits.numbered ? 0 : 1;
    // "PAIEMENT CB 1010 NANTES … CARTE 5201": the day of a French card payment, where the card is printed as well.
    if (score && !digits.masked && printed.length > 1 && DAY_AND_MONTH.test(digits.digits) && /(?<!\p{L})CB\s$/u.test(source.slice(Math.max(0, start - 4), start))) score = 0.5;
    if (!score) { theirs.push(digits.digits); continue; }
    const wanted = debit || family === 'refund' ? 'card' : 'account';
    // Three digits name no card in the app: four beside them do.
    scored.push({ digits, score: score + (digits.kind === wanted ? 0.25 : 0) - (digits.digits.length < 4 ? 1.5 : 0) });
  }
  const best = scored.reduce<{ digits: Printed; score: number } | null>((a, b) => (!a || b.score > a.score ? b : a), null);
  for (const { digits } of scored) if (digits !== best?.digits) also.push(digits.digits);
  if (!best) return { own: null, also, theirs, sure: 0 };
  const { digits, start, end, kind } = best.digits;
  return { own: { digits, start, end, kind }, also: also.filter((other) => other !== digits), theirs: theirs.filter((other) => other !== digits), sure: best.score };
};
