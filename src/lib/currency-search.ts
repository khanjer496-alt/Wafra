import { ledgerCurrencyForCountry } from '@/lib/country-currency';
import { COUNTRY_NAMES } from '@/lib/country-names';
import { CURRENCY_NAMES } from '@/lib/currency-names';

/** The currency's name in the reader's language, or its code if it has none. */
export function currencyName(code: string, language: 'en' | 'ar'): string {
  return CURRENCY_NAMES[code]?.[language === 'ar' ? 1 : 0] ?? code;
}

/** Other words for a currency that neither its name nor a country using it says. */
const ALSO_CALLED: Readonly<Record<string, string>> = {
  AED: 'Emirati', BYN: 'rouble', CNY: 'renminbi RMB', CZK: 'crown', DKK: 'kroner crown', EUR: 'Europe Holland أوروبا',
  GBP: 'sterling Great Britain UK England Scotland Wales بريطانيا', IRR: 'riyal', ISK: 'kronur crown', LBP: 'lira', NOK: 'kroner crown', OMR: 'riyal', QAR: 'rial',
  RUB: 'rouble', SAR: 'rial KSA', SEK: 'kronor crown', SYP: 'lira', TRY: 'Turkey', TWD: 'NT', USD: 'American USA أمريكا أميركا أميركي', YER: 'riyal',
};

/** Lower case, without accents or Arabic vowel marks, and one spelling for أ إ آ, ة and ى. */
const words = (text: string): string[] => text.normalize('NFD').replace(/[\p{M}\u0640'’ʻ]/gu, '')
  .replace(/ى/g, 'ي').replace(/ة/g, 'ه').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const withoutArticle = (word: string): string => word.replace(/^ال(?=\p{L})/u, '');
const listed = (text: string): string[] => words(text).flatMap((word) => [word, withoutArticle(word)]);
/** A typed word as it may also be written: without ال, and in the singular ("dollars", "ريالات"). */
const typedForms = (word: string): string[] => {
  const bare = withoutArticle(word);
  return [word, bare, bare.length > 4 ? bare.replace(/(?:s|ات)$/, '') : bare];
};

interface Entry { called: string[]; usedIn: string[] }
let index: Record<string, Entry> | null = null;

/** Made on the first search only: 163 currencies and the 249 countries that use them. */
function entries(): Record<string, Entry> {
  if (index) return index;
  const made: Record<string, Entry> = {};
  for (const [code, names] of Object.entries(CURRENCY_NAMES)) {
    made[code] = { called: listed([...names, ALSO_CALLED[code] ?? ''].join(' ')), usedIn: [] };
  }
  for (const [country, names] of Object.entries(COUNTRY_NAMES)) {
    made[ledgerCurrencyForCountry(country) ?? '']?.usedIn.push(...listed(names.join(' ')));
  }
  return index = made;
}

/**
 * The currencies a typed name, code or country means, best first.
 * Among equally good ones the order given is kept. Every typed word must
 * start a word of the name, so "us" does not list Ugandan shillings.
 */
export function searchCurrencies(query: string, order: readonly string[]): string[] {
  const typed = query.trim();
  const code = typed.toUpperCase();
  const asked = words(typed).map(typedForms);
  const says = (said: readonly string[]) => asked.length > 0 &&
    asked.every((forms) => forms.some((form) => said.some((word) => word.startsWith(form))));
  const rank = (item: string): number => {
    const entry = entries()[item];
    if (item === code) return 0;
    if (item.startsWith(code) || (entry && says(entry.called))) return 1;
    if (entry && says([...entry.called, ...entry.usedIn])) return 2;
    return item.includes(code) ? 3 : 4;
  };
  return order.map((item) => ({ item, rank: rank(item) })).filter((found) => found.rank < 4)
    .sort((a, b) => a.rank - b.rank).map((found) => found.item);
}
