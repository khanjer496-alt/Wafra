import React, { createContext, useContext } from 'react';

import { homeCopy } from '@/lib/home-copy';
import { formatAED, formatAmount, formatCompactAED } from '@/lib/format';
import { formatOriginalCurrency } from '@/lib/fx';
import { getLanguage } from '@/lib/i18n';
import { formatMinorUnits } from '@/lib/ledger-money';
import { formatMoneyText } from '@/lib/ui-money-text';
import { amountsHidden, useAmountsHiddenPreference } from '@/lib/amount-privacy';

/** Drawn where a hidden figure would be, without its sign. */
export const HIDDEN_AMOUNT = '••••';

// Not the dots of a card number, "•••• 1234".
const HIDDEN_FIGURE = /••••(?! ?[0-9A-Z]{4})/g;

// "−AED 250.27", at the start of a line or after a space: not the hyphen in "Pay-AED".
const SIGN_BEFORE_CODE = /(^|[\s(])([−+-])([A-Z]{3}[ \u00a0])(?=\d)/g;

/**
 * The sign is drawn before the currency and said with the number, "AED −250.27":
 * a voice passes over a sign that stands in front of a currency code.
 */
const signWithNumber = (text: string) => text.replace(SIGN_BEFORE_CODE, '$1$3$2');

/**
 * A drawn line as a screen reader should say it: a sign with its number, and
 * "Net amount hidden", never "bullet bullet bullet bullet".
 */
export function spokenAmounts(text: string): string {
  const said = signWithNumber(text);
  return said.includes(HIDDEN_AMOUNT) && amountsHidden()
    ? said.replace(HIDDEN_FIGURE, homeCopy(getLanguage()).hiddenAmount) : said;
}

const AlwaysShown = createContext(false);

/**
 * Amounts inside stay readable while the rest of the app hides them. For
 * screens where an amount is being entered or checked before it is saved: a
 * payment cannot be confirmed as "••••".
 */
export function AmountsAlwaysShown({ children }: { children: React.ReactNode }) {
  return <AlwaysShown.Provider value>{children}</AlwaysShown.Provider>;
}

/** True when this part of the screen must not show, or speak, an amount. */
export function useAmountsHidden(): boolean {
  const hidden = useAmountsHiddenPreference();
  return !useContext(AlwaysShown) && hidden;
}

interface Formatters {
  formatAED: typeof formatAED;
  formatAmount: typeof formatAmount;
  formatCompactAED: typeof formatCompactAED;
  formatMinorUnits: typeof formatMinorUnits;
  formatMoneyText: typeof formatMoneyText;
  formatOriginalCurrency: typeof formatOriginalCurrency;
}

export interface MoneyFormat extends Formatters {
  hidden: boolean;
  /** The same formatters for accessibility labels: a sign is said with its number, a hidden amount in words, not as dots. */
  say: Formatters;
  /**
   * Always the real figure, for the amount an action is about: the question
   * before a payment is recorded or an entry deleted, a limit being chosen.
   */
  exact: Formatters;
}

const always = (text: () => string): Formatters => ({
  formatAED: text, formatAmount: text, formatCompactAED: text,
  formatMinorUnits: text, formatMoneyText: text, formatOriginalCurrency: text,
});

/**
 * One amount style on every screen: money that was recorded or added up always
 * shows its currency's own decimals ("5,500.00" beside "1,234.56"), so figures
 * line up and none looks rounded. `decimals: false` is for a number someone
 * chose (a limit, a goal, a filter) and for the small labels over chart
 * columns: short when whole, still exact when not. Nothing here rounds.
 */
const styled = <T extends { decimals?: boolean }>(options: T | undefined): T =>
  ({ ...options, decimals: options?.decimals === false ? undefined : true }) as T;

const real: Formatters = {
  formatAED: (fils, options) => formatAED(fils, styled(options)),
  formatAmount: (fils, options) => formatAmount(fils, styled(options)),
  formatMinorUnits: (minor, spec, options) => formatMinorUnits(minor, spec, styled(options)),
  formatMoneyText: (minor, spec, options) => formatMoneyText(minor, spec, styled(options)),
  formatCompactAED, formatOriginalCurrency,
};
const spoken: Formatters = {
  ...real,
  formatAED: (fils, options) => signWithNumber(real.formatAED(fils, options)),
  formatMoneyText: (minor, spec, options) => signWithNumber(real.formatMoneyText(minor, spec, options)),
};
const SHOWN: MoneyFormat = { ...real, hidden: false, say: spoken, exact: real };
const HIDDEN: MoneyFormat = {
  ...always(() => HIDDEN_AMOUNT), hidden: true,
  say: always(() => homeCopy(getLanguage()).hiddenAmount), exact: real,
};

/**
 * The money formatters for anything drawn or spoken on a screen. Screens use
 * these instead of importing the formatters, so hiding amounts cannot miss
 * one (scripts/test/repair/amount-privacy.test.cjs). The returned functions
 * change with the choice, which is what makes compiled components re-format.
 */
export function useMoneyFormat(): MoneyFormat {
  return useAmountsHidden() ? HIDDEN : SHOWN;
}
