/**
 * The Pro plans as the paywalls present them: the order, each plan's name and
 * period, the purchase button's words and the renewal sentence. Shared by the
 * Pro screen, the Pro sheet and the onboarding paywall so the three cannot
 * drift. Prices are never here: they are the storefront's own strings
 * (purchases.ts).
 */
import { t, tf } from '@/lib/i18n';
import type { ProPlan } from '@/lib/purchases';

/** Yearly first: it is the plan the screens recommend and preselect. */
export const PLAN_ORDER: ProPlan[] = ['yearly', 'weekly'];

/** The plan's name on a plan row. */
export function planLabel(plan: ProPlan): string {
  return plan === 'yearly' ? t('yearly') : t('weekly');
}

/** "per year" / "per week", beside the store's price string. */
export function planPeriod(plan: ProPlan): string {
  return plan === 'yearly' ? t('perYear') : t('perWeek');
}

/** The purchase button: the store's price string and how often it is charged. */
export function subscribeLabel(plan: ProPlan, priceString: string): string {
  return tf('subscribeWithPrice', { price: priceString, period: planPeriod(plan) });
}

/** The renewal sentence under the plans, filled with the store's price string. */
export function planChargeTimingKey(plan: ProPlan): 'proChargeTimingYear' | 'proChargeTimingWeek' {
  return plan === 'yearly' ? 'proChargeTimingYear' : 'proChargeTimingWeek';
}
