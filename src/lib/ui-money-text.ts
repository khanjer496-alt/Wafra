import { formatMinorUnits, formatMoneyText as localeMoneyText, type LedgerMoneySpec } from '@/lib/ledger-money';
import { getLanguage } from '@/lib/i18n';
import { leadWithSign, moneyCodeRun } from '@/lib/money-code-run';

/** Inline UI uses the same Arabic order as Money, independent of the device's language. */
export function formatMoneyText(minor: number, spec: LedgerMoneySpec, options?: Parameters<typeof localeMoneyText>[2]): string {
  const amount = Math.abs(minor);
  const money = getLanguage() === 'ar'
    ? moneyCodeRun(formatMinorUnits(amount, spec, options), spec.currency, 'ar') : localeMoneyText(amount, spec, options);
  // A negative amount rounded to zero has no sign.
  return minor < 0 && /[1-9١-٩۱-۹]/.test(money) ? leadWithSign('−', money) : money;
}
