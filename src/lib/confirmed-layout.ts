/**
 * What a bank's message looks like once everything that changes from one payment to the next is taken out.
 *
 * "Paid €12.50 at LIDL on 12/10 with card *1234" and "Paid €7.00 at ROSSMANN on 14/10 with card *1234" are one layout: the
 * same words and signs in the same order around a sum, a name, a day and a card. When the person has once said what such a
 * message means (which figure is the payment, and which way the money went), the next one with exactly this layout needs no
 * question, in whatever language it is written. No vocabulary is needed to recognise it.
 *
 * This module only cuts a message into pieces, writes them down and compares them. It keeps no text: a word is handed to the
 * caller, who stores a digest under this phone's own key (private-alert-formats.ts). Whether a match may be added is decided
 * by the posting policy (best-effort-autopost.ts).
 */
import { daysIn, namesDay, THAI_DAY } from '@/lib/world-days';
import { NOT_YOU, RINGS } from '@/lib/world-alert-doubt';
import { asciiDigits, foldText, foldWithMap } from '@/lib/world-fold';
import { readWorldDigits, scanWorldMoney, type WorldFigure, type WorldMoneyContext, type WorldMoneyValue } from '@/lib/world-money';

export interface LayoutPiece {
  /**
   * word, sign: the bank's own, the same in every such message. value: anything with digits that changes (a sum, a day, a
   * reference). tail: the masked digits of a card or an account. fixed: a number to ring or the address of a link.
   * site: an address printed without "https://", which can be a shop's name ("APPLE.COM/BILL").
   */
  kind: 'word' | 'sign' | 'value' | 'tail' | 'fixed' | 'site';
  /** What a piece is compared by, folded. */
  text: string;
  start: number;
  end: number;
  /** The money the figure can mean. */
  figure?: WorldFigure;
}

/** Longer messages are statements and adverts; nobody teaches them. */
const MOST_PIECES = 320;
const UNSPACED_LETTERS = String.raw`\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}ー`;
/** Languages that put no space between words: every character is a piece, so that a name in the middle of a sentence can be cut out. */
const UNSPACED = new RegExp(`[${UNSPACED_LETTERS}]`, 'u');
/** "9480ที่LOTUS", "82交易": a number ends where such words begin. */
const UNTIL_UNSPACED = new RegExp(`^[^${UNSPACED_LETTERS}]+`, 'u');
/** "480.0جنيه", "15руб": the word grown onto a number is the bank's. "5th", "13h07" and "0921STWTV" are of one piece. */
const NUMBER_THEN_WORD = /^\d[\d.,']*(?=(?:(?![a-zà-ÿ])\p{L})+$)/u;
const LINK = /https?:\/\/[^\s<>"')\]]+|(?<![\p{L}\d@.-])(?:www\.[^\s<>"')\]]+|(?:[a-z\d-]+\.)+[a-z]{2,10}\/[^\s<>"')\]]*)/uy;
const MAIL = /[\p{L}\d._+-]+@[\p{L}\d][\p{L}\d.-]*/uy;
const MASKED = new RegExp([
  String.raw`(?:[*•●·#⁎∗]+|x{2,}|(?<![\p{L}\d])x(?=\d{3,6}(?![\p{L}\d])))(?:[\s-]?(?:[*•●·#⁎∗]+|x{2,}))*[\s-]?\d{2,6}(?:[*•●·#⁎∗x]+\d{0,6})*(?![\da-z])`,
  String.raw`(?<![\p{L}\d])\d{2,8}(?:[*•●#⁎∗]{2,}|x{2,})[*•●·#⁎∗x\d-]*`,
  String.raw`\.{2,}\s?\d{3,6}(?![\p{L}\d])`,
].join('|'), 'uy');
const RUN = /[\p{L}\p{M}\d]+(?:'\p{L}+)*/uy;
/** "במCAFE", "لSHOP": where Latin letters meet those of another alphabet, the bank's small word ends and the name begins. */
const BORDER = /[a-z\u00df-\u024f](?=[\u0530-\uffff])|[\u0530-\uffff](?=[a-z\u00df-\u024f])/u;
/** "12/10/2026", "10:45:12", "UPI-1234/5678": what goes on behind a number without a space. */
const GOES_ON = /(?:[-/_.:,'][\p{L}\p{M}]*\d[\p{L}\p{M}\d]*)+/uy;
/** "오전 10:45", "下午2:30", "10:45 م": the half of the day beside a clock. English ones are read with the day (world-days.ts). */
const HALF_OF_DAY = /(?:오전|오후|上午|下午|凌晨|中午|晚上|早上|午前|午後)\s?\d{1,2}(?:[:.]\d{2}){0,2}|\d{1,2}[:.]\d{2}(?::\d{2})?\s?(?:[ap]\.?\s?m\.?|صباحا|مساء|ص|م|น\.?|ព្រឹក|ល្ងាច|យប់|រសៀល|နံနက်|မနက်|ညနေ|पूर्वाह्न|अपराह्न)(?!\p{L})/gu;
/** Months in the scripts world-days.ts does not hold: "12 בדצמבר", "५ दिसंबर", "20 ធ្នូ". */
const MONTH_ELSEWHERE = [
  'ב?(?:ינואר|פברואר|מרץ|אפריל|מאי|יוני|יולי|אוגוסט|ספטמבר|אוקטובר|נובמבר|דצמבר)',
  'فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند|ژانویه|فوریه|آوریل|مه|ژوئن|ژوئیه|سپتامبر|اکتبر|نوامبر|دسامبر',
  'جنوری|فروری|مارچ|اپریل|مئی|جون|جولائی|اگست|ستمبر|اکتوبر|نومبر|دسمبر',
  'जनवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सित(?:ं|म्)बर|अक्(?:टू|तू)बर|नव(?:ं|म्)बर|दिस(?:ं|म्)बर|वैशाख|जेठ|असार|साउन|भदौ|असोज|कात्तिक|मंसिर|पुस|माघ|फागुन|चैत',
  'জানুয়ারি|জানুয়ারি|ফেব্রুয়ারি|ফেব্রুয়ারি|মার্চ|এপ্রিল|মে|জুন|জুলাই|আগস্ট|সেপ্টেম্বর|অক্টোবর|নভেম্বর|ডিসেম্বর',
  'જાન્યુઆરી|ફેબ્રુઆરી|માર્ચ|એપ્રિલ|મે|જૂન|જુલાઈ|ઑગસ્ટ|સપ્ટેમ્બર|ઑક્ટોબર|નવેમ્બર|ડિસેમ્બર',
  'ஜனவரி|பிப்ரவரி|மார்ச்|ஏப்ரல்|மே|ஜூன்|ஜூலை|ஆகஸ்ட்|செப்டம்பர்|அக்டோபர்|நவம்பர்|டிசம்பர்',
  'జనవరి|ఫిబ్రవరి|మార్చి|ఏప్రిల్|మే|జూన్|జూలై|ఆగస్టు|సెప్టెంబర్|అక్టోబర్|నవంబర్|డిసెంబర్',
  'ಜನವರಿ|ಫೆಬ್ರವರಿ|ಮಾರ್ಚ್|ಏಪ್ರಿಲ್|ಮೇ|ಜೂನ್|ಜುಲೈ|ಆಗಸ್ಟ್|ಸೆಪ್ಟೆಂಬರ್|ಅಕ್ಟೋಬರ್|ನವೆಂಬರ್|ಡಿಸೆಂಬರ್',
  'ജനുവരി|ഫെബ്രുവരി|മാർച്ച്|ഏപ്രിൽ|മേയ്|ജൂൺ|ജൂലൈ|ഓഗസ്റ്റ്|സെപ്റ്റംബർ|ഒക്ടോബർ|നവംബർ|ഡിസംബർ',
  'ජනවාරි|පෙබරවාරි|මාර්තු|අප්‍රේල්|මැයි|ජූනි|ජූලි|අගෝස්තු|සැප්තැම්බර්|ඔක්තෝබර්|නොවැම්බර්|දෙසැම්බර්',
  'იან(?:ვარი|ვარს)?|თებ(?:ერვალი|ერვალს)?|მარ(?:ტი|ტს)?|აპრ(?:ილი|ილს)?|მაი(?:სი|სს)?|ივნ(?:ისი|ისს)?|ივლ(?:ისი|ისს)?|აგვ(?:ისტო|ისტოს)?|სექ(?:ტემბერი|ტემბერს)?|ოქტ(?:ომბერი|ომბერს)?|ნოე(?:მბერი|მბერს)?|დეკ(?:ემბერი|ემბერს)?',
  '(?:հունվար|փետրվար|մարտ|ապրիլ|մայիս|հունիս|հուլիս|օգոստոս|սեպտեմբեր|հոկտեմբեր|նոյեմբեր|դեկտեմբեր)(?:ի|ին)?',
  'ጃን[ዩወዋ]+ሪ|ፌብሩ[ወዋ]ሪ|ማርች|ኤፕሪል|ሜይ|ጁን|ጁላይ|ኦገስት|ሴፕቴምበር|ኦክቶበር|ኖቬምበር|ዲሴምበር|መስከረም|ጥቅምት|[ህሕኅ]ዳር|ታ[ህኅ]ሳስ|ጥር|የካቲት|መጋቢት|ሚያዝያ|ግንቦት|ሰኔ|[ሐሀኃ]ምሌ|ነ[ሐሀኃ]ሴ|ጳጉሜ',
  'មករា|កុម្ភៈ|មីនា|មេសា|ឧសភា|មិថុនា|កក្កដា|សីហា|កញ្ញា|តុលា|វិច្ឆិកា|ធ្នូ',
  'ມັງກອນ|ກຸມພາ|ມີນາ|ເມສາ|ພຶດສະພາ|ມິຖຸນາ|ກໍລະກົດ|ສິງຫາ|ກັນຍາ|ຕຸລາ|ພະຈິກ|ທັນວາ',
  'ဇန်နဝါရီ|ဖေဖော်ဝါရီ|မတ်|ဧပြီ|မေ|ဇွန်|ဇူလိုင်|သြဂုတ်|စက်တင်ဘာ|အောက်တိုဘာ|နိုဝင်ဘာ|ဒီဇင်ဘာ',
].join('|');
const DAY_ELSEWHERE = new RegExp(String.raw`(?<![\p{L}\d])\d{1,2}[\s-]{0,2}(?:${MONTH_ELSEWHERE})(?![\p{L}\p{M}])|(?<![\p{L}\p{M}])(?:${MONTH_ELSEWHERE})\s\d{1,2}(?!\d)`, 'gu');
/** How far behind such words the number stands: "If this was not you, please call our 24-hour line on 800 1234". */
const RINGS_WITHIN = 48;
/** "Help 0800 …", "Support: …": a number to ring as well, and in a learned wording it may not change either. */
const HELPS = /(?<!\p{L})(?:help(?:desk)?|support|customer\s+(?:care|services?)|care|enquir(?:y|ies)|phone|hilfe|kundenservice|ayuda|soporte|atenci[óo]n|aide|assistance|assistenza|aiuto|ajuda|suporte|atendimento|pomoc\p{L}*|infolini\p{L}*|podpora|помощь|поддержка|підтримка|destek|yard[ıi]m|bantuan|layanan)(?!\p{L})|مساعدة|الدعم|خدمة\s+العملاء|پشتیبانی|सहायता|সহায়তা/giu;

/** The host alone: the path of a link changes with every message, its owner must not. */
const hostOf = (link: string): string => link.replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#:]/)[0].replace(/\.+$/, '');

interface Span { start: number; end: number; figure?: WorldFigure }
const spansOf = (source: string, pattern: RegExp): Span[] => [...source.matchAll(pattern)].map((match) => ({ start: match.index!, end: match.index! + match[0].trimEnd().length }));

/** Sums, and days whose month is a word, each as one piece whatever stands inside it. In text order, never overlapping. */
const wholeSpans = (source: string, context: WorldMoneyContext): Span[] => {
  // The digits in "DJF266N6OD" are no figure, whatever they look like.
  const money = scanWorldMoney(source, context).filter(({ unit, from, to }) => unit !== null || !/[a-z]/i.test(`${source[from - 1] ?? ''}${source[to] ?? ''}`))
    // With its currency: "Paid ¤ at LIDL" is one layout at home and abroad.
    .map((figure): Span => (figure.unit !== null ? { start: figure.start, end: figure.end, figure } : { start: figure.from, end: figure.to, figure }));
  const sure = money.filter(({ figure }) => figure!.unit !== null);
  const days = [...daysIn(source), ...spansOf(source, THAI_DAY), ...spansOf(source, HALF_OF_DAY), ...spansOf(source, DAY_ELSEWHERE)]
    .filter(({ start, end }) => /\p{L}/u.test(source.slice(start, end)) && !sure.some((sum) => sum.start < end && sum.end > start));
  const taken: Span[] = [];
  for (const span of [...days, ...money].sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (!taken.length || taken[taken.length - 1].end <= span.start) taken.push(span);
  }
  return taken;
};

/** The numbers behind "call" and "not you?", however they are grouped ("600 54 0000", "+971 4 123 4567"). */
const withNumbersToRing = (source: string, pieces: LayoutPiece[]): void => {
  const plain = (piece: LayoutPiece | undefined): boolean => piece?.kind === 'value' && /^[\d.' -]+$/.test(piece.text) && !piece.figure?.unit && !/^\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}$/.test(piece.text);
  for (let i = 0; i < pieces.length; i += 1) {
    if (!plain(pieces[i])) continue;
    let last = i;
    for (let next = i + 1; next < pieces.length && pieces[next].start - pieces[next - 1].end <= 1; next += 1) {
      if (plain(pieces[next])) last = next;
      else if (pieces[next].kind !== 'sign' || !/^[-()+./]$/.test(pieces[next].text)) break;
    }
    const digits = pieces.slice(i, last + 1).map(({ text }) => text.replace(/\D/g, '')).join('');
    const lead = source.slice(Math.max(0, pieces[i].start - RINGS_WITHIN), pieces[i].start);
    const hook = Math.max(-1, ...[...lead.matchAll(RINGS), ...lead.matchAll(HELPS)].map(({ index }) => index!), NOT_YOU.exec(lead)?.index ?? -1);
    if (digits.length >= 5 && hook >= 0 && !/\d{3}/.test(lead.slice(hook))) {
      for (let at = i; at <= last; at += 1) if (pieces[at].kind === 'value') pieces[at] = { ...pieces[at], kind: 'fixed', text: pieces[at].text.replace(/\D/g, '') };
    }
    i = last;
  }
};

/** The message in pieces, or null when it is no message a bank repeats. */
export const layoutPieces = (original: string, context: WorldMoneyContext): LayoutPiece[] | null => {
  const source = asciiDigits(original);
  const { text, at } = foldWithMap(source);
  const pieces: LayoutPiece[] = [];
  const add = (kind: LayoutPiece['kind'], from: number, to: number, figure?: WorldFigure, compared = text.slice(from, to)): void => {
    pieces.push({ kind, text: compared, start: at[from], end: at[to], ...(figure ? { figure } : {}) });
  };
  /** The first folded character that comes from this place in the source, or from behind it. */
  const foldedAt = (place: number): number => { let low = 0; let high = at.length - 1; while (low < high) { const mid = (low + high) >> 1; if (at[mid] < place) low = mid + 1; else high = mid; } return low; };
  const spans = wholeSpans(source, context).map((span) => ({ from: foldedAt(span.start), to: foldedAt(span.end), figure: span.figure })).filter(({ from, to }) => to > from);
  let next = 0;
  let index = 0;
  const sticky = (pattern: RegExp, from = index): string | null => { pattern.lastIndex = from; return pattern.exec(text)?.[0] ?? null; };
  while (index < text.length) {
    if (pieces.length > MOST_PIECES) return null;
    if (/\s/.test(text[index])) { index += 1; continue; }
    while (next < spans.length && spans[next].from < index) next += 1;
    const link = sticky(LINK);
    if (link) { add(link.startsWith('http') ? 'fixed' : 'site', index, index + link.length, undefined, hostOf(link)); index += link.length; continue; }
    if (next < spans.length && spans[next].from === index) {
      const { figure } = spans[next];
      // "+12.50" and "€-12.50": the sign says which way the money went, so it stays the bank's own.
      if (figure?.sign && figure.unit !== null) pieces.push({ kind: 'sign', text: figure.sign > 0 ? '+' : '-', start: at[index], end: at[index] });
      add('value', index, spans[next].to, figure);
      index = spans[next].to;
      continue;
    }
    const mail = sticky(MAIL);
    if (mail) { add('value', index, index + mail.length); index += mail.length; continue; }
    const masked = sticky(MASKED);
    // "account ...0442 * 9 800,00 PLN", "*471*S*40000 RWF": a star before a sum hides nothing. "CITY*9484*TAXI" is a name.
    const inName = masked && /\p{Ll}/u.test(text[index - 1] ?? '') && /^[*#]*\p{Ll}/u.test(text.slice(index + masked.length));
    if (masked && !inName && !spans.slice(next).some(({ from, figure }) => figure?.unit && from > index && from < index + masked.length)) {
      add('tail', index, index + masked.length, undefined, masked.replace(/\D/g, '').slice(-6)); index += masked.length; continue;
    }
    const written = sticky(RUN);
    const run = written && written.slice(0, (BORDER.exec(written)?.index ?? written.length) + 1);
    if (!run) {
      // "-----", "***": one sign, however often it is printed.
      let end = index + 1;
      while (end < text.length && text[end] === text[index]) end += 1;
      add('sign', index, end, undefined, text[index]);
      index = end;
      continue;
    }
    // "AED500.00", "12.50EUR": the letters are the bank's, the sum is not.
    const inside = spans.slice(next).find(({ from }) => from > index && from < index + run.length);
    const whole = inside ? inside.from : index + run.length;
    const part = UNTIL_UNSPACED.exec(text.slice(index, whole))?.[0].length ?? 0;
    const end = part ? index + part : whole;
    if (part && /\d/.test(text.slice(index, end))) {
      const tail = end === whole && !inside ? sticky(GOES_ON, end) : null;
      // The next sum may begin right behind it: "12/10,150.00 EUR".
      const until = tail ? Math.min(end + tail.length, ...spans.slice(next).filter(({ from }) => from >= end).map(({ from }) => from)) : end;
      const number = NUMBER_THEN_WORD.exec(text.slice(index, until))?.[0].length;
      add('value', index, number ? index + number : until);
      index = number ? index + number : until;
      continue;
    }
    if (part) { add('word', index, end); index = end; continue; }
    // Of the languages without spaces every character, with the signs that sit on it.
    let to = index + 1;
    while (to < whole && /\p{M}/u.test(text[to])) to += 1;
    add('word', index, to);
    index = to;
  }
  // "Tuesday 12/10", "12 de octubre": a word that only says when changes with the day it stands beside.
  for (const [i, piece] of pieces.entries()) {
    if (piece.kind !== 'word' || piece.text.length < 3 || UNSPACED.test(piece.text)) continue;
    const beside = [pieces[i + 1], pieces[i + 1]?.kind === 'sign' ? pieces[i + 2] : undefined, pieces[i - 1]];
    if (beside.some((other) => other?.kind === 'value' && !other.figure?.unit && other.text.replace(/\D/g, '').length <= 8) && namesDay(piece.text)) pieces[i] = { ...piece, kind: 'value' };
  }
  withNumbersToRing(source, pieces);
  return pieces.length && pieces.length <= MOST_PIECES ? pieces : null;
};

/* ── writing a layout down ─────────────────────────────────────────────── */

/**
 * One item per piece of the message (a "cell"), joined by spaces when it is stored:
 *   8 hex digits   a word, as a digest under this phone's key; "u" before it in a language without spaces
 *   +…             the same for a word that tells what happened to the money
 *   'x             the sign x
 *   #              a value; ¤ when it is printed with a currency; in a draft followed by the digests of the sums it can mean
 *   *              masked digits; followed by their digest where they must stay the same
 *   ! @            a number to ring or the owner of a link; an address printed without "https://"; both by digest
 * and, only in a layout that was confirmed:
 *   _              the name of the shop or the person
 *   ~              a stretch that two confirmed messages of this layout wrote differently
 *   ?              a stretch that only one of them had
 */
const CELL = /^(?:\+?u?[0-9a-f]{8}|'\S{1,2}|[#¤](?:[0-9a-f]{8}){0,3}|\*(?:[0-9a-f]{8})?|[!@][0-9a-f]{8})$/u;
const GAP_ITEM = /^[_~?]$/;
/** The items of a stored shape, or null when it is none. `confirmed`: a layout, with gaps; otherwise the cells of one message. */
export const readLayoutShape = (shape: unknown, confirmed: boolean): string[] | null => {
  if (typeof shape !== 'string' || !shape || shape.length > MOST_PIECES * 12) return null;
  const items = shape.split(' ');
  return items.length <= MOST_PIECES && items.every((item) => CELL.test(item) || (confirmed && GAP_ITEM.test(item))) ? items : null;
};
const isGap = (item: string): boolean => item.length === 1 && GAP_ITEM.test(item);
const isWord = (item: string): boolean => /^\+?u?[0-9a-f]{8}$/.test(item);
const tellsWhat = (item: string): boolean => item[0] === '+';
const bare = (item: string): string => (item[0] === '+' ? item.slice(1) : item);
/** A name is made of words, signs and plain numbers, never of a sum, a card, a link or a word that tells what happened. */
const canStandInName = (cell: string): boolean => !'¤*!+'.includes(cell[0]);

export type LayoutDigest = (domain: 'word' | 'tail' | 'fixed' | 'sum', value: string) => string;

/** Who wrote a message: the sender of a text, an app's notice, or (an old iPhone message) nobody. */
export type LayoutAuthorKind = 'text' | 'app' | 'unsigned';
/** What the reader made of a message: which way the money went, 'own' between the reader's own accounts. */
export type LayoutSide = 'debit' | 'credit' | 'own';

/**
 * What is kept with a question, so that its answer can teach (alert-review-tray.ts): digests under this phone's key, never a
 * word of the message.
 */
export interface LayoutDraft {
  v: 1;
  kind: LayoutAuthorKind;
  /** The digest of who wrote it. */
  author: string;
  /** Its cells, joined by spaces. */
  shape: string;
  breaks: number[];
  names: [number, number][];
  read: LayoutSide | null;
}
/** What the alert reader makes of a message whose layout is kept or compared (launch-alert-parser.ts layoutView). */
export interface LayoutView {
  money: WorldMoneyContext;
  /** The name it found. */
  name: { start: number; end: number } | null;
  read: LayoutSide | null;
  /** Nothing in the message says that the payment failed, is only asked for or still to come, or that this is a code or an advert. */
  open: boolean;
  /** A word that tells what happened. 'name': no name is taken from it. 'gap': where a later message has it, it is no other name but another story. */
  tells: (start: number, end: number, where: 'name' | 'gap') => boolean;
}
/** A message whose layout the person confirmed once: what it says, and where. */
export interface ConfirmedLayoutMatch {
  templateId: string;
  money: WorldMoneyValue;
  direction: 'debit' | 'credit';
  own: boolean;
  sum: { start: number; end: number };
  name: { start: number; end: number } | null;
}
const DRAFT_KEYS = ['v', 'kind', 'author', 'shape', 'breaks', 'names', 'read'];
/** A stored draft, checked again; anything off drops it (never the question). */
export const validateLayoutDraft = (value: unknown): LayoutDraft | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Partial<LayoutDraft>;
  if (row.v !== 1 || Object.keys(row).length !== DRAFT_KEYS.length || !DRAFT_KEYS.every((key) => Object.hasOwn(row, key))) return null;
  if (!['text', 'app', 'unsigned'].includes(row.kind!) || typeof row.author !== 'string' || !/^[0-9a-f]{64}$/.test(row.author)) return null;
  const cells = readLayoutShape(row.shape, false);
  const within = (at: unknown): at is number => Number.isInteger(at) && (at as number) >= 0 && (at as number) <= (cells?.length ?? 0);
  if (!cells || !Array.isArray(row.breaks) || !row.breaks.every((at, i) => within(at) && at > (i ? row.breaks![i - 1] : 0))) return null;
  if (!Array.isArray(row.names) || row.names.length > 16 || !row.names.every((name, i) => Array.isArray(name) && name.length === 2 && within(name[0]) && within(name[1]) &&
    name[1] > name[0] && name[0] >= (i ? row.names![i - 1][1] : 0))) return null;
  if (row.read !== null && !['debit', 'credit', 'own'].includes(row.read!)) return null;
  return { v: 1, kind: row.kind!, author: row.author, shape: row.shape!, breaks: [...row.breaks], names: row.names.map(([from, to]) => [from, to]), read: row.read! };
};

/** A message, written down: its cells, which of them begin a new line, and where the reader sees the name. */
export interface LayoutCells {
  cells: string[];
  breaks: number[];
  names: [number, number][];
}

/** Most cells a name may have: of words, and of characters in languages without spaces. */
const LONGEST_NAME = 12;
const LONGEST_UNSPACED = 96;
const roomFor = (cell: string): number => (/^\+?u/.test(cell) ? LONGEST_UNSPACED : LONGEST_NAME);

export const sumKey = (currency: string, minorUnits: string): string => `${currency}:${minorUnits.replace(/^-/, '')}`;
/** What a value can mean as money; a number without a currency is one of the reader's own. */
const sumsOf = ({ figure, text }: LayoutPiece, own: { currency: string; exponent: number }): string[] => {
  const told = figure ? [...(figure.value ? [figure.value] : []), ...figure.readings].map(({ currency, minorUnits }) => sumKey(currency, minorUnits)) : [];
  const plain = !told.length && !figure?.unit && /^[\d.,' ]{1,14}$/.test(text) ? readWorldDigits(text, own.exponent, null).map((minorUnits) => sumKey(own.currency, minorUnits)) : [];
  return [...new Set([...told, ...plain])].slice(0, 3);
};

export interface LayoutOptions {
  /** The name the reader found, in the source. */
  name?: { start: number; end: number } | null;
  /** A message that names no sender: the reader's own digits say whose it is, so they have to be the same. */
  ownTails: boolean;
  /** Every value also carries what it can mean, so that the person's answer can point at it later. */
  sums?: { currency: string; exponent: number } | null;
  /** Whether the vocabulary knows this word as one that tells what happened to the money: no name is taken from it. */
  tells?: (start: number, end: number) => boolean;
}

/** The cells of a message. */
export const layoutCells = (source: string, pieces: readonly LayoutPiece[], digest: LayoutDigest, options: LayoutOptions): LayoutCells => {
  const cells = pieces.map((piece): string => {
    if (piece.kind === 'word') return `${options.tells?.(piece.start, piece.end) ? '+' : ''}${UNSPACED.test(piece.text) ? 'u' : ''}${digest('word', piece.text)}`;
    if (piece.kind === 'sign') return `'${piece.text}`;
    if (piece.kind === 'tail') return options.ownTails ? `*${digest('tail', piece.text)}` : '*';
    if (piece.kind === 'value') return `${piece.figure?.unit ? '¤' : '#'}${options.sums ? sumsOf(piece, options.sums).map((sum) => digest('sum', sum)).join('') : ''}`;
    return `${piece.kind === 'site' ? '@' : '!'}${digest('fixed', piece.text)}`;
  });
  const breaks = pieces.flatMap((piece, i) => (i && source.slice(pieces[i - 1].end, piece.start).includes('\n') ? [i] : []));
  const names: [number, number][] = [];
  if (options.name) {
    const { start, end } = options.name;
    const from = pieces.findIndex((piece) => piece.end > start);
    let to = from;
    while (to >= 0 && to < pieces.length && pieces[to].start < end) to += 1;
    if (from >= 0 && to > from) names.push(...sameStretch({ cells, breaks }, cells.slice(from, to), [from, to]));
  }
  return { cells, breaks, names };
};

/** The same piece of a name: "SHOP 251" is the shop whatever its number could mean as money. */
const alike = (one: string, other: string): boolean => (/^[#¤]/.test(one) ? /^[#¤]/.test(other) : bare(one) === bare(other));
const holdsBreak = (breaks: readonly number[], from: number, to: number): boolean => breaks.some((at) => at > from && at < to);
/** Whether these cells can be a name: some letter or digit, nothing across two lines, no sum, card or link. */
const canBeName = ({ cells, breaks }: Pick<LayoutCells, 'cells' | 'breaks'>, from: number, to: number, known = false): boolean => {
  const stretch = cells.slice(from, to);
  return stretch.length > 0 && stretch.length <= roomFor(stretch[0]) && stretch.every((cell) => canStandInName(known ? bare(cell) : cell)) && stretch.some((cell) => cell[0] !== '\'') && !holdsBreak(breaks, from, to);
};
/** Every place the message prints these cells, `sure` first. */
const sameStretch = (message: Pick<LayoutCells, 'cells' | 'breaks'>, wanted: readonly string[], sure?: [number, number]): [number, number][] => {
  const found: [number, number][] = [];
  const free = (from: number, to: number): boolean => canBeName(message, from, to, !!sure) && !found.some(([start, end]) => start < to && end > from);
  if (sure && free(...sure)) found.push(sure);
  // A name of digits alone ("93CENTRAL") looks like every other number.
  if (!wanted.some(isWord)) return found;
  const { cells } = message;
  for (let at = 0; at + wanted.length <= cells.length; at += 1) {
    if (wanted.every((cell, i) => alike(cell, cells[at + i])) && free(at, at + wanted.length)) found.push([at, at + wanted.length]);
  }
  return found.sort((a, b) => a[0] - b[0]);
};

/**
 * Where the message prints the name the person gave the payment. "Lidl" for what the reader took for "LIDL 1234 BERLIN": the
 * whole of it is the name, or the next town would be another layout. A name the message does not print leaves the reader's.
 */
export const namedCells = (message: LayoutCells, given: readonly string[]): [number, number][] => {
  const found = given.length ? sameStretch(message, given) : [];
  if (!found.length) return message.names;
  const wider = found.map(([from, to]): [number, number] => message.names.find(([start, end]) => start <= from && end >= to) ?? [from, to]);
  return wider.filter(([from, to], i) => !wider.slice(0, i).some(([start, end]) => start < to && end > from));
};

/** The layout of a message whose names are known, and which item each cell went to. Its values carry nothing any more. */
export const layoutOf = ({ cells, names }: LayoutCells): { items: string[]; itemOf: number[] } => {
  const items: string[] = [];
  const itemOf: number[] = [];
  for (let at = 0; at < cells.length; at += 1) {
    const name = names.find(([from, to]) => at >= from && at < to);
    if (!name || name[0] === at) items.push(name ? '_' : cells[at].replace(/^([#¤]).*$/u, '$1'));
    itemOf.push(items.length - 1);
  }
  return { items, itemOf };
};

/** The bank's own words in a layout: too few of them, and any other message of this sender could have it. */
export const layoutWords = (items: readonly string[]): number => items.filter(isWord).length;
/** The cells whose figure can be this sum. */
export const cellsOfSum = (cells: readonly string[], sum: string): number[] => cells.flatMap((cell, i) => {
  if (cell[0] !== '#' && cell[0] !== '¤') return [];
  for (let at = 1; at < cell.length; at += 8) if (cell.slice(at, at + 8) === sum) return [i];
  return [];
});

/**
 * The money a value stands for, or null when it can be more than one sum. `said` is the currency the person confirmed: it
 * decides what a plain "$" or a number without any currency means, never what "USD 12.50" means.
 */
export const layoutSum = (piece: LayoutPiece, said: { currency: string; exponent: number }): WorldMoneyValue | null => {
  const { figure } = piece;
  const read = figure?.unit || figure?.value || figure?.readings.length ? [...(figure.value ? [figure.value] : []), ...figure.readings]
    : /^[\d.,' ]{1,14}$/.test(piece.text) ? readWorldDigits(piece.text, said.exponent, null).map((minorUnits) => ({ ...said, minorUnits })) : [];
  const theirs = read.filter(({ currency }) => currency === said.currency);
  const sums = theirs.length ? theirs : figure?.value ? [figure.value] : [];
  return new Set(sums.map(({ minorUnits }) => minorUnits)).size === 1 ? sums[0] : null;
};

/* ── comparing ─────────────────────────────────────────────────────────── */

const fits = (item: string, cell: string): boolean => {
  if (item === '#' || item === '¤') return cell[0] === '#' || cell[0] === '¤';
  if (item === '*') return cell[0] === '*';
  if (item[0] === '!' || item[0] === '@') return (cell[0] === '!' || cell[0] === '@') && cell.slice(1) === item.slice(1);
  return bare(item) === bare(cell);
};

export type LayoutPlaces = [number, number][];
/** A comparison this long is no bank message. */
const MOST_STEPS = 20_000;
/**
 * Where every item of a layout stands in a message, as [first, behind-last] cell, or null: the message has another layout, or
 * the sums in it (`sums`, items) could be two different ones.
 */
export const matchLayout = (items: readonly string[], message: Pick<LayoutCells, 'cells' | 'breaks'>, sums: readonly number[]): LayoutPlaces | null => {
  const { cells } = message;
  /** Cells the items from here on need at least. */
  const need = new Array<number>(items.length + 1).fill(0);
  for (let i = items.length - 1; i >= 0; i -= 1) need[i] = need[i + 1] + (items[i] === '?' ? 0 : 1);
  if (cells.length < need[0] || (!items.some(isGap) && cells.length !== items.length)) return null;
  const found: LayoutPlaces[] = [];
  let torn = false;
  const places: LayoutPlaces = [];
  let steps = 0;
  const walk = (item: number, cell: number): void => {
    if (torn || (steps += 1) > MOST_STEPS) return;
    if (item === items.length) {
      if (cell !== cells.length) return;
      if (!found.length) found.push([...places]); else if (sums.some((sum) => found[0][sum][0] !== places[sum][0])) torn = true;
      return;
    }
    if (!isGap(items[item])) {
      if (cell >= cells.length || !fits(items[item], cells[cell])) return;
      places.push([cell, cell + 1]); walk(item + 1, cell + 1); places.pop();
      return;
    }
    if (items[item] === '?') { places.push([cell, cell]); walk(item + 1, cell); places.pop(); }
    const most = cell < cells.length ? Math.min(cells.length - cell - need[item + 1], roomFor(cells[cell])) : 0;
    for (let length = 1; length <= most && canStandInName(cells[cell + length - 1]) && !holdsBreak(message.breaks, cell, cell + length); length += 1) {
      if (!canBeName(message, cell, cell + length)) continue;
      places.push([cell, cell + length]); walk(item + 1, cell + length); places.pop();
    }
  };
  walk(0, 0);
  if (!found.length || torn || steps > MOST_STEPS) return null;
  // The name printed twice is the same name.
  const names = items.flatMap((item, i) => (item === '_' ? [cells.slice(...found[0][i]).map(bare).join(' ')] : []));
  return new Set(names).size > 1 ? null : found[0];
};

/**
 * Two confirmed messages of one sender with the same words around stretches they write differently: one layout, in which those
 * stretches may be anything. Null when they are two layouts. `a` and `b` are the items of their sums.
 */
export const joinLayouts = (first: readonly string[], a: readonly number[], second: readonly string[], b: readonly number[]): { items: string[]; sums: number[] } | null => {
  const rows = first.length; const columns = second.length;
  const equal = (i: number, j: number): boolean => bare(first[i]) === bare(second[j]);
  const long = new Uint16Array((rows + 1) * (columns + 1));
  const cell = (i: number, j: number): number => i * (columns + 1) + j;
  for (let i = rows - 1; i >= 0; i -= 1) for (let j = columns - 1; j >= 0; j -= 1) {
    long[cell(i, j)] = equal(i, j) ? long[cell(i + 1, j + 1)] + 1 : Math.max(long[cell(i + 1, j)], long[cell(i, j + 1)]);
  }
  const together = (i: number, j: number): boolean => i < rows && j < columns && equal(i, j) && long[cell(i, j)] === long[cell(i + 1, j + 1)] + 1;
  const items: string[] = [];
  const sums: number[] = [];
  let i = 0; let j = 0; let apart = 0;
  while (i < rows || j < columns) {
    if (together(i, j)) {
      // The payment stands at another place in the two: not one layout.
      if (a.includes(i) !== b.includes(j)) return null;
      // A name beside a stretch that varies is a longer name.
      if (first[i] === '_' && items.length && isGap(items[items.length - 1])) items.pop();
      if (a.includes(i)) sums.push(items.length);
      items.push(tellsWhat(second[j]) ? second[j] : first[i]);
      i += 1; j += 1;
      continue;
    }
    const [fromI, fromJ] = [i, j];
    while ((i < rows || j < columns) && !together(i, j)) {
      if (j >= columns || (i < rows && long[cell(i + 1, j)] >= long[cell(i, j + 1)])) i += 1; else j += 1;
    }
    const left = first.slice(fromI, i); const right = second.slice(fromJ, j);
    // A word that tells what happened, a sum, a card, a number to ring: another layout, not another name.
    if ([left, right].some((stretch) => stretch.length > (stretch.length ? roomFor(stretch[0]) : 0) || !stretch.every((item) => isGap(item) || canStandInName(item)))) return null;
    if (items.length && isGap(items[items.length - 1])) continue;
    if ((apart += 1) > 3) return null;
    items.push([...left, ...right].includes('_') ? '_' : left.length && right.length ? '~' : '?');
  }
  const words = layoutWords(items);
  return sums.length && words >= 3 && words * 2 >= Math.min(layoutWords(first), layoutWords(second)) ? { items, sums } : null;
};
