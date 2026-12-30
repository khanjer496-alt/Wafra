/**
 * One spelling for matching bank words written many ways.
 *
 * Phones, carriers and banks drop accents ("zaplacono" for "zapłacono"), add
 * invisible direction marks, use full-width or local digits and swap Arabic
 * letter forms. The worldwide vocabulary and every message are folded the same
 * way before they are compared. Folding is for MATCHING ONLY: amounts, names
 * and dates are always read from the original text through the returned map.
 */
const SPECIAL: Readonly<Record<string, string>> = {
  ı: 'i', ł: 'l', đ: 'd', ø: 'o', ß: 'ss', æ: 'ae', œ: 'oe', ð: 'd', þ: 'th', ħ: 'h', ŧ: 't', ŋ: 'n', ə: 'e', ʻ: "'", ʼ: "'",
  '’': "'", '‘': "'", '′': "'", '`': "'", '´': "'", '–': '-', '—': '-', '−': '-', '‐': '-', '‑': '-', '“': '"', '”': '"', '„': '"', '«': '"', '»': '"',
  ς: 'σ', ё: 'е', أ: 'ا', إ: 'ا', آ: 'ا', ٱ: 'ا', ى: 'ي', ی: 'ي', ې: 'ي', ک: 'ك', ڪ: 'ك', ة: 'ه', ۀ: 'ه', ہ: 'ه', ھ: 'ه', ە: 'ه', ؤ: 'و',
  '٫': '.', '٬': ',', '،': ',', '؛': ';', '؟': '?', '、': ',', '।': '。', '։': '。', '።': '。', '។': '。', '៕': '。', '။': '。', '၊': ',', '៖': ':', '፣': ',', '፤': ';', '፥': ':', '፦': ':', '፡': ' ', ጐ: 'ጎ', ኰ: 'ኮ',
};
/** Amharic writes one sound with several letters, and everybody chooses for themselves: ሂሳብ, ሒሳብ and ሂሣብ are all "account". */
for (const [from, to, forms] of [[0x1210, 0x1200, 8], [0x1280, 0x1200, 8], [0x1220, 0x1230, 8], [0x12d0, 0x12a0, 7], [0x1340, 0x1338, 7]] as const) {
  for (let form = 0; form < forms; form += 1) (SPECIAL as Record<string, string>)[String.fromCharCode(from + form)] = String.fromCharCode(to + form);
}
/** Vowel signs, tone and direction marks that carry no meaning for matching. */
const DROP = /[\u0300-\u036f\u0591-\u05c7\u0610-\u061a\u0640\u064b-\u065f\u0670\u06d6-\u06ed\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufe0e\ufe0f\ufeff]/;
const SPACE = /[\s\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/;
const DECOMPOSES = /[\u00c0-\u024f\u1e00-\u1eff\u0370-\u03ff\u1f00-\u1fff]/;
const memo = new Map<string, string>();

const foldChar = (ch: string): string => {
  const known = memo.get(ch);
  if (known !== undefined) return known;
  let out = '';
  if (ch === '\n' || ch === '\r') out = '\n';
  else if (SPACE.test(ch)) out = ' ';
  else if (!DROP.test(ch)) {
    for (const part of ch.normalize('NFKC').toLowerCase()) {
      if (DROP.test(part)) continue;
      const digit = /\p{Nd}/u.test(part) ? digitValue(part) : null;
      const base = digit !== null ? String(digit) : SPECIAL[part] ?? (DECOMPOSES.test(part) ? part.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : part);
      out += SPACE.test(base) ? ' ' : SPECIAL[base] ?? base;
    }
    if (/\p{Extended_Pictographic}/u.test(ch) && !/[0-9#*]/.test(ch)) out = ' ';
  }
  memo.set(ch, out);
  return out;
};

/** The value of a decimal digit in any script: every Unicode digit block starts at its own zero. */
function digitValue(ch: string): number | null {
  const code = ch.codePointAt(0)!;
  if (code >= 48 && code <= 57) return code - 48;
  let zero = code;
  while (code - zero < 9 && /\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero -= 1;
  return code - zero;
}

export interface FoldedText {
  text: string;
  /** `at[i]` is where folded character `i` came from; one extra entry closes the last one. */
  at: number[];
}

export const foldWithMap = (source: string): FoldedText => {
  let text = '';
  const at: number[] = [];
  let index = 0;
  for (const ch of source) {
    const folded = foldChar(ch);
    if (folded === '\u3099' || folded === '\u309a') {
      // Half-width kana carry their voicing as a second character.
      const joined = text.length ? (text[text.length - 1] + folded).normalize('NFC') : '';
      if (joined.length === 1) text = text.slice(0, -1) + joined;
    } else if (!(folded === ' ' && / $/.test(text))) {
      // Runs of spaces count as one, so a phrase matches however it was padded.
      for (let i = 0; i < folded.length; i += 1) at.push(index);
      text += folded;
    }
    index += ch.length;
  }
  at.push(source.length);
  return { text, at };
};

export const foldText = (source: string): string => foldWithMap(source).text;

/** The same text with every script's decimal digits as 0-9, character for character. */
export const asciiDigits = (source: string): string =>
  source.replace(/[^\u0000-\u007f]/gu, (ch) => {
    if (ch.length !== 1 || !/\p{Nd}/u.test(ch)) return ch;
    const value = digitValue(ch);
    return value === null ? ch : String(value);
  });
