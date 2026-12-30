/**
 * The person's category rule for a shop whose name an update reads differently.
 *
 * A rule is saved under the name the row had: "SIMBA SUPERMARKET 048812 → Education". This version reads "SIMBA
 * SUPERMARKET" in the same text, so a look-up under the new name finds nothing. The text still spells the old name:
 * that is where the rule is found. Nothing is copied, saved or logged.
 */
import { readMerchantCategoryOverride } from '@/lib/categories';
import { STRUCTURAL_TITLES, type ParsedSms } from '@/lib/sms-parser';
import type { CategoryId } from '@/lib/types';

/** " simba supermarket 048812 ": whole words between spaces, so "BP" is not found in "ABPARK". The stroke in "لـHALF" is no letter. */
const spelled = (text: string): string => ` ${(text.toLowerCase().replace(/ـ/g, '').match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).join(' ')} `;

/** " simba supermarket ": without what changes from text to text, "10-OCT-26", "10/10/26" or "048812". */
const lasting = (text: string): string =>
  ` ${spelled(text.replace(/\d{1,2}[./-]\p{L}{3,9}[./-]\d{2,4}/gu, ' ')).split(' ').filter((word) => word && !/\p{N}/u.test(word)).join(' ')} `;

/**
 * Reads a row's category again under the shop's older names. The new name must be part of the old one, and the text
 * must spell the old one, or only a date or a number was cut from it: "Uber Eats" says nothing about "Uber". A rule
 * under the new name wins, and two old rules that disagree ("SHELL 4411", "SHELL 5522") say nothing about "SHELL 6633".
 */
export function rulesOfOldNames(overrides: Readonly<Record<string, CategoryId>> | undefined) {
  let rules: { title: string; words: string }[] | undefined;
  return <T extends Pick<ParsedSms, 'kind' | 'type' | 'merchant' | 'categoryGuess' | 'categoryPinned' | 'transferHint' | 'paymentFlowSide'> | null>(
    read: T, text: string,
  ): T => {
    if (!read || read.kind !== 'transaction' || read.categoryPinned || read.transferHint || read.paymentFlowSide === 'receipt' ||
      // Money in that the reader files under Other may still be asked about. A rule does not answer that question.
      (read.type === 'income' && read.categoryGuess === 'other') ||
      read.merchant === 'Card purchase' || STRUCTURAL_TITLES.has(read.merchant.trim())) return read;
    rules ??= [...new Set(Object.keys(overrides ?? {}).map((key) => key.replace(/^(?:income|expense):/, '')))]
      .map((title) => ({ title, words: lasting(title) }));
    const name = read.merchant.trim().toLowerCase();
    if (!name || !rules.length || readMerchantCategoryOverride(overrides, name, read.type) !== undefined) return read;
    const words = /\p{N}/u.test(name) ? '' : lasting(name);
    const older = rules.filter((rule) => rule.title !== name &&
      (rule.title.includes(name) || (words.length > 3 && rule.words.includes(words))) &&
      readMerchantCategoryOverride(overrides, rule.title, read.type) !== undefined);
    if (!older.length) return read;
    const said = spelled(text);
    const meant = lasting(text);
    const exact = older.filter((rule) => said.includes(spelled(rule.title)));
    const found = exact.length ? exact : older.filter((rule) => rule.words.length > 3 && (rule.words === words || meant.includes(rule.words)));
    const categories = new Set(found.map((rule) => readMerchantCategoryOverride(overrides, rule.title, read.type)));
    return categories.size === 1 ? { ...read, categoryGuess: [...categories][0], categoryDeliberate: true, categoryPinned: true } : read;
  };
}
