/**
 * What a tap on one of Wafra's notifications opens. Pure: the component that
 * acts on a tap is `components/notification-tap-owner.tsx`.
 *
 * A notification carries one word from the list below and, for a card payment,
 * the card's account id: the same opaque id the Cards page takes in its link.
 * Never an amount, a shop or any part of a message, because the phone keeps
 * this beside the notification. A tap is read against the same list, so an
 * older or damaged notification only opens Wafra, as every tap used to.
 *
 * Android's banners are posted by native code, and a tap on one reaches
 * JavaScript only as a link: `wafra://open?to=<place>&tap=<random>`.
 */
import type { Href } from 'expo-router';

import type { PaymentReminder } from '@/lib/reminders';

/** Places are named by meaning, so a page can change without touching a notification already waiting on a phone. */
const PAGES = {
  bills: '/bills?view=upcoming',
  card: '/cards',
  today: '/transactions',
  transactions: '/transactions',
  review: '/review-alerts',
  capture: '/settings?section=imports',
  pro: '/pro',
} as const satisfies Record<string, Href>;

export type NotificationPlace = keyof typeof PAGES;
export const NOTIFICATION_PLACES = Object.keys(PAGES) as NotificationPlace[];

export interface NotificationTarget {
  place: NotificationPlace;
  /** Only with `card`. */
  cardAccountId?: string;
  /** Only with `today`: the day the summary was about, so that one opened the next morning still shows it. */
  day?: string;
}

/** One tap by the person, whichever way the phone reports it. */
export interface NotificationTap {
  /** Names this tap: the phone can report the same one more than once. */
  key: string;
  /** What to remember so a later run of the app knows the tap is spent, or null where no phone repeats it. */
  mark: string | null;
  target: NotificationTarget;
  receivedAt: number;
}

const MAX_CARD_ID = 200;
const isPlace = (value: unknown): value is NotificationPlace =>
  NOTIFICATION_PLACES.includes(value as NotificationPlace);

export function reminderTarget({ kind, cardAccountId }: Pick<PaymentReminder, 'kind' | 'cardAccountId'>): NotificationTarget {
  if (kind !== 'card') return { place: 'bills' };
  return cardAccountId ? { place: 'card', cardAccountId } : { place: 'card' };
}

/** The `data` of a notification Wafra posts. */
export function notificationData({ place, cardAccountId }: NotificationTarget): Record<string, string> {
  return place === 'card' && cardAccountId ? { wafraOpen: place, wafraCard: cardAccountId } : { wafraOpen: place };
}

export function readNotificationData(data: unknown): NotificationTarget | null {
  if (typeof data !== 'object' || data === null) return null;
  const { wafraOpen: place, wafraCard: card } = data as { wafraOpen?: unknown; wafraCard?: unknown };
  if (!isPlace(place)) return null;
  const known = place === 'card' && typeof card === 'string' && card.length > 0 && card.length <= MAX_CARD_ID;
  return known ? { place, cardAccountId: card } : { place };
}

/** The page for a target. A card is opened only while the ledger still has it. */
export function notificationHref(target: NotificationTarget, accounts: readonly { id: string }[]): Href {
  if (target.place === 'today' && target.day) return `/transactions?day=${target.day}`;
  const card = target.cardAccountId;
  return target.place === 'card' && card !== undefined && accounts.some((account) => account.id === card)
    ? `/cards?card=${encodeURIComponent(card)}`
    : PAGES[target.place];
}

/** Any link of the banners' kind, readable or not: none of them is a page of the app. */
export function isNotificationLink(url: unknown): url is string {
  return typeof url === 'string' && /^wafra:\/\/open(?=[/?#]|$)/i.test(url);
}

export function tapFromLink(url: unknown, receivedAt: number): NotificationTap | null {
  if (!isNotificationLink(url)) return null;
  const [, place, mark] = /^wafra:\/\/open\/?\?to=([a-z]+)&tap=([A-Za-z0-9-]{8,64})$/.exec(url) ?? [];
  return isPlace(place) ? { key: mark, mark, target: { place }, receivedAt } : null;
}

/** The phone's own calendar day of a posting time, which iOS gives in seconds on some versions. */
function localDay(time: number): string {
  const at = new Date(time < 1e11 ? time * 1000 : time);
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
}

/** Tells apart two notifications posted in the same moment, and is too short to say which shop a reminder was for. */
function checksum(text: string): number {
  let sum = 0;
  for (let i = 0; i < text.length; i += 1) sum = (sum * 31 + text.charCodeAt(i)) % 4093;
  return sum;
}

/**
 * A tap the phone reports through expo-notifications. The posting time is part
 * of its name because the nightly summary uses one identifier every evening.
 * Android can report the tap that started the app again after a reload, so
 * that one also gets a mark.
 */
export function tapFromResponse(
  response: { identifier: string; date: number; data: unknown },
  os: string,
  receivedAt: number,
): NotificationTap | null {
  const told = readNotificationData(response.data);
  if (!told) return null;
  const target = told.place === 'today' ? { ...told, day: localDay(response.date) } : told;
  if (os !== 'android') return { key: `${response.identifier}|${response.date}`, mark: null, target, receivedAt };
  const mark = `${response.date}-${checksum(response.identifier)}`;
  return { key: mark, mark, target, receivedAt };
}

/** The place that is a tab. Reaching a tab closes every page above it. */
const TAB_PLACE: NotificationPlace = 'bills';
/**
 * Pages that only show things. Any other may hold something typed, chosen or
 * half done (a new payment, a statement being checked, a purchase), and must
 * not be closed by a reminder.
 */
const ONLY_SHOWN: ReadonlySet<string> = new Set([
  '(tabs)', 'accuracy', 'capture-health', 'cards', 'merchant', 'merchants', 'recap', 'settings', 'stats', 'transactions', 'transfers', 'trusted-devices', 'widgets',
]);

/** A tap that still waits after this is forgotten: nobody expects an old one to move them when they unlock later. */
export const TAP_LIFETIME_MS = 2 * 60_000;

export interface TapConditions {
  /** The ledger could not be opened, so the recovery screen is showing. */
  recovering: boolean;
  hydrated: boolean;
  onboarded: boolean;
  /** Set-up still covers the pages, which its last screens do after `onboarded`. */
  settingUp: boolean;
  /** Wafra is in front, with no lock or privacy cover over it. */
  visible: boolean;
  /** The pages exist and can be moved between. */
  pagesMounted: boolean;
  /** The page in front by its route, or null where the navigator cannot say. */
  page: string | null;
}

/**
 * Whether a tap may open its page now, should wait, or means nothing here.
 * It waits for the lock instead of opening beneath it: a card's page opens a
 * sheet, and a sheet is drawn over everything, the lock included. A tap whose
 * place is a tab also waits while the page in front may hold unsaved work.
 */
export function tapDecision(
  tap: Pick<NotificationTap, 'receivedAt' | 'target'>,
  { recovering, hydrated, onboarded, settingUp, visible, pagesMounted, page }: TapConditions,
  now: number,
): 'open' | 'wait' | 'drop' {
  if (recovering || Math.abs(now - tap.receivedAt) > TAP_LIFETIME_MS) return 'drop';
  if (hydrated && (!onboarded || settingUp)) return 'drop';
  const closesWork = tap.target.place === TAB_PLACE && page !== null && !ONLY_SHOWN.has(page);
  return hydrated && visible && pagesMounted && !closesWork ? 'open' : 'wait';
}
