import { knownPlanGraceMs } from '@/lib/renewal-grace';

/**
 * Curated Android bank-app identities used as strong issuer/market evidence.
 * Native capture separately admits financial-looking notifications from other
 * Google Play-installed apps. Unknown packages do not inherit this map's trust:
 * they enter the same parser under weaker issuer evidence. Only parser-confirmed
 * posted events auto-import; uncertain shapes remain review-only.
 * Keep the curated map aligned with native; contracts.test.js enforces it.
 */
export const TRUSTED_BANK_NOTIFICATION_PACKAGES = {
  'com.emiratesnbd.android': 'AE',
  'com.adcb.nexgen': 'AE',
  'com.adcb.bank': 'AE',
  'com.fab.personalbanking': 'AE',
  'com.vipera.ts.starter.MashreqAE': 'AE',
  'io.wio.retail': 'AE',
  'ae.wio.personal': 'AE',
  'ae.hsbc.hsbcuae': 'AE',
  'com.alrajhiretailapp': 'SA',
  'com.BankAlBilad': 'SA',
  'com.bankalbilad.NewRMB': 'SA',
  'com.riyadbank.digitalmobile': 'SA',
  'com.AamalTech.alinmaBank': 'SA',
  'net.bnpparibas.mescomptes': 'FR',
  'com.barclays.android.barclaysmobilebanking': 'GB',
  'com.hdfcbank.android.now': 'IN',
} as const;

type TrustedBankNotificationMarket =
  typeof TRUSTED_BANK_NOTIFICATION_PACKAGES[keyof typeof TRUSTED_BANK_NOTIFICATION_PACKAGES];

/** Native availability never replaces Android notification-access consent. */
export const isBankNotificationCaptureAvailable = (nativeAvailable: boolean): boolean =>
  nativeAvailable === true;

const LOCAL_TRIAL_MS = 3 * 86_400_000;
/** All a cached Pro flag earns by itself. */
const STORE_ENTITLEMENT_LEASE_MS = 25 * 60 * 60 * 1000;

interface CaptureAdmissionState {
  pro: boolean;
  proProductId?: string;
  proConfirmedAt?: number;
  founderPro?: boolean;
  complimentaryIssuedAt?: number;
  trialStartTs: number;
}

/**
 * Native listener admission must expire on its own while the JS app is closed.
 * Founder access is lifetime. The local trial uses its exact deadline.
 *
 * Google Play says that a plan is active, never when it ends. So a purchased
 * plan is measured from the last time Play itself said so, for the grace the
 * iPhone rule gives that plan: Android can never outlast iPhone, and opening
 * Wafra offline does not start the grace again. The cached Pro flag itself only
 * ever earns 25 hours from each opening, which prevents an old flag from
 * authorizing capture forever after a subscription later expires.
 */
export const bankNotificationAdmissionExpiresAt = (
  state: CaptureAdmissionState,
  nowMs: number = Date.now(),
): number => {
  if (state.founderPro === true) return Number.MAX_SAFE_INTEGER;
  if (state.pro === true) {
    const cachedFlagOnly = nowMs + STORE_ENTITLEMENT_LEASE_MS;
    const graceMs = knownPlanGraceMs(state.proProductId);
    const confirmedAt = state.proConfirmedAt;
    if (graceMs === null || typeof confirmedAt !== 'number' || !Number.isFinite(confirmedAt) || confirmedAt <= 0) {
      return cachedFlagOnly;
    }
    // A clock that was moved back leaves the answer in the future: it counts as now.
    return Math.max(cachedFlagOnly, Math.min(confirmedAt, nowMs) + graceMs);
  }
  if (!Number.isFinite(state.trialStartTs) || state.trialStartTs <= 0) return 0;
  const expiresAt = state.trialStartTs + LOCAL_TRIAL_MS;
  return Number.isFinite(expiresAt) && expiresAt > nowMs ? expiresAt : 0;
};

/**
 * Whether a background wake should ask Play again: a purchased plan whose
 * window is still open with less than half of it left. A plan Play has not
 * confirmed on this phone yet is measured against the 25 hours it was given,
 * so an updated Wafra that was not opened since is renewed too.
 */
export const captureWindowRenewalDue = (
  state: CaptureAdmissionState,
  expiresAtMs: number,
  nowMs: number = Date.now(),
): boolean => {
  if (state.pro !== true || state.founderPro === true) return false;
  const leftMs = expiresAtMs - nowMs;
  return leftMs > 0 && leftMs < (knownPlanGraceMs(state.proProductId) ?? STORE_ENTITLEMENT_LEASE_MS) / 2;
};

export const trustedBankNotificationMarket = (
  packageName: string,
): TrustedBankNotificationMarket | null =>
  Object.prototype.hasOwnProperty.call(TRUSTED_BANK_NOTIFICATION_PACKAGES, packageName)
    ? TRUSTED_BANK_NOTIFICATION_PACKAGES[
        packageName as keyof typeof TRUSTED_BANK_NOTIFICATION_PACKAGES
      ]
    : null;

/**
 * Canonical issuer header used only after the native listener has verified the
 * exact Play-installed package. It lets the review grammar use package
 * identity without treating a notification title/body as issuer proof.
 */
const TRUSTED_NOTIFICATION_SENDERS: Partial<
  Record<keyof typeof TRUSTED_BANK_NOTIFICATION_PACKAGES, string>
> = {
  'com.emiratesnbd.android': 'Emirates NBD',
  'com.adcb.nexgen': 'ADCB',
  'com.adcb.bank': 'ADCB',
  'com.fab.personalbanking': 'FAB',
  'com.vipera.ts.starter.MashreqAE': 'Mashreq',
  'io.wio.retail': 'Wio',
  'ae.wio.personal': 'Wio',
  'ae.hsbc.hsbcuae': 'HSBC',
  'com.alrajhiretailapp': 'Al Rajhi',
  'com.BankAlBilad': 'Bank AlBilad',
  'com.bankalbilad.NewRMB': 'Bank AlBilad',
  'com.riyadbank.digitalmobile': 'Riyad Bank',
  'com.AamalTech.alinmaBank': 'Alinma',
  'net.bnpparibas.mescomptes': 'BNPPARIBAS',
  'com.barclays.android.barclaysmobilebanking': 'BARCLAYS',
  'com.hdfcbank.android.now': 'HDFCBK',
};

export const trustedBankNotificationSender = (packageName: string): string | null =>
  Object.prototype.hasOwnProperty.call(TRUSTED_NOTIFICATION_SENDERS, packageName)
    ? TRUSTED_NOTIFICATION_SENDERS[
        packageName as keyof typeof TRUSTED_NOTIFICATION_SENDERS
      ] ?? null
    : null;
