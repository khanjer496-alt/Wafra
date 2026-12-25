import { knownBankLogo } from '@/lib/bank-logo-resolver';
import { reviewedMerchantLogo } from '@/lib/merchant-logo-resolver';
import { brandfetchRequestHeaders, logoImageSource } from '@/lib/verified-logo-identities';

/**
 * The logo addresses the home-screen widgets load, for the same shop or bank
 * the app draws on that row in Bills. The snapshot is stored, so only addresses
 * built from the reviewed lists on the phone may enter it: Brandfetch's terms
 * forbid storing anything its name search answers, so a shop known only from a
 * search keeps its letter on the widget. The image is never stored either; the
 * widget loads it from the address each time, with the ordinary HTTP cache.
 * Local-only mode writes no snapshot at all (widget-ledger.ts).
 */
export interface WidgetLogo {
  url: string;
  /** Tried when the first has no image, as the app's own tile does. */
  fallbackUrl?: string;
}

export interface WidgetLogoRequest {
  /** The shop, or the card's own name. */
  title: string;
  /** Present for a card's payment: its bank ('' when the account names none). Its tile is the bank's, never a shop's. */
  bankName?: string;
  /** Amounts are hidden: the logo may say no more than the title beside it. */
  titleOnly?: boolean;
}

/** The widgets' tile in points; the app's image source picks the pixels that suit it. */
const WIDGET_TILE_POINTS = 28;

/**
 * A card's tile is its bank's. "Everyday card" doesn't say whose card it is, so
 * while amounts are hidden neither does its tile; "FAB Credit Card" already does.
 */
function cardLogo(title: string, bankName: string, titleOnly = false) {
  const bank = knownBankLogo(bankName);
  return titleOnly && reviewedMerchantLogo(title)?.domain !== bank?.domain ? null : bank;
}

export function widgetBillLogo({ title, bankName, titleOnly }: WidgetLogoRequest): WidgetLogo | null {
  const logo = bankName === undefined ? reviewedMerchantLogo(title) : cardLogo(title, bankName, titleOnly);
  if (!logo) return null;
  return {
    url: logoImageSource(logo.logoUrl, WIDGET_TILE_POINTS).uri,
    ...(logo.fallbackLogoUrl ? { fallbackUrl: logoImageSource(logo.fallbackLogoUrl, WIDGET_TILE_POINTS).uri } : {}),
  };
}

/** The Referer the app sends its logo host, so the widgets send the same one; null when no public site is configured. */
export function widgetLogoReferer(): string | null {
  return brandfetchRequestHeaders().Referer ?? null;
}
