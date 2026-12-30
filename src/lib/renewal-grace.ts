/**
 * How long capture outlasts what the store last said, per Wafra Pro plan.
 *
 * Two rules read it. The iPhone lease (billing.ts) ends this long after the
 * end of a renewing period; the Android capture window
 * (trusted-bank-notification-packages.ts) ends this long after Play last said
 * the plan is active. It is a file of its own because the inbox scanner loads
 * the Android rule at startup, and billing.ts reaches that same scanner through
 * capture.ts: reading the grace from billing.ts would close a loop.
 */
import { PRO_ENTITLEMENT_PRODUCT_IDS, PRO_SKUS } from '@/lib/purchases';

/**
 * The storefront expiration of an auto-renewing plan is the end of the current
 * period. Apple renews in the background, but Wafra only learns that the next
 * time it runs, so a capture lease ending exactly there switched iPhone capture
 * off at every renewal until the app was opened, and every message in between
 * was refused. A plan set to renew with no billing problem keeps capture for
 * this long past the period end; the next launch or foreground replaces the
 * lease with the renewed deadline, or clears it on a confirmed inactive answer.
 * A cancelled plan (willRenew false) or one in billing retry gets no grace.
 * So a subscriber keeps capture as long as Wafra is opened at least once in
 * the grace after each renewal; a message refused after that is not kept.
 */
export const STORE_CAPTURE_RENEWAL_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The same grace for the weekly plan: one whole period.
 *
 * It used to be two days, so that a subscriber who turned renewal off after
 * the lease was written could not keep iPhone capture for a second, unpaid
 * week. But the phone only learns of a renewal when Wafra is opened, so two
 * days meant a paying weekly subscriber lost capture, and every message that
 * arrived meanwhile, unless they opened Wafra within two days of each weekly
 * renewal. Seven days asks for one opening per paid week. What the longer
 * grace can cost is bounded: a plan cancelled after the lease was written, on a
 * phone where Wafra is then not opened, captures for at most one more week, and
 * the next opening ends it (a confirmed inactive answer clears the lease).
 */
export const STORE_CAPTURE_WEEKLY_RENEWAL_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The grace for the yearly plan: thirty days.
 *
 * A yearly plan renews once a year, so seven days asked the subscriber to open
 * Wafra in one particular week of the year or lose capture, and every message
 * meanwhile, until they next did. Someone who looks at Wafra once or twice a
 * month would be caught by it. Thirty days asks for one opening in the month
 * after the renewal. The cost is bounded the same way as for the weekly plan:
 * a plan cancelled after the lease was written, on a phone where Wafra is then
 * never opened, captures for at most thirty more days, and the next opening
 * ends it.
 */
export const STORE_CAPTURE_YEARLY_RENEWAL_GRACE_MS = 30 * 24 * 60 * 60 * 1000;

export function renewalGraceMs(productId: string): number {
  if (productId === PRO_SKUS.weekly) return STORE_CAPTURE_WEEKLY_RENEWAL_GRACE_MS;
  if (productId === PRO_SKUS.yearly) return STORE_CAPTURE_YEARLY_RENEWAL_GRACE_MS;
  return STORE_CAPTURE_RENEWAL_GRACE_MS;
}

const PRO_PRODUCT_IDS = new Set<string>(PRO_ENTITLEMENT_PRODUCT_IDS);

/** The grace of a product named by saved data, or null when it is not a Wafra Pro plan. */
export function knownPlanGraceMs(productId: string | undefined): number | null {
  return typeof productId === 'string' && PRO_PRODUCT_IDS.has(productId) ? renewalGraceMs(productId) : null;
}
