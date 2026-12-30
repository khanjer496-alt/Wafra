/**
 * The one notification tap waiting for its page, taken once however often the
 * phone reports it: the router and the app both read the link that started
 * Wafra, and Android hands that link over again when it rebuilds an app it had
 * closed. Marks of taken taps are kept in a small list beside the other screen
 * preferences: a random value or a time, nothing about the person's money.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { NotificationTap } from '@/lib/notification-tap';

const STORAGE_KEY = 'wafra/ui/notification-taps/v1';
const MARKS_KEPT = 20;

let pending: NotificationTap | null = null;
/** Taps are numbered as they arrive, so one that is still being checked cannot replace a later one. */
let arrived = 0;
let newest = 0;
let settingUp = false;
let savedMarks: Promise<string[]> | null = null;
const taken = new Set<string>();
const listeners = new Set<() => void>();

function change(tap: NotificationTap | null): void {
  pending = tap;
  for (const listener of [...listeners]) listener();
}

async function readMarks(): Promise<string[]> {
  try {
    const saved: unknown = JSON.parse((await AsyncStorage.getItem(STORAGE_KEY)) ?? '[]');
    return Array.isArray(saved) ? saved.filter((mark): mark is string => typeof mark === 'string') : [];
  } catch {
    // Unreadable: opening a page once too often is better than losing a tap.
    return [];
  }
}

/** Never rejects. The mark is saved before the page opens, so a page that crashes cannot bring its own tap back. */
export async function offerNotificationTap(tap: NotificationTap): Promise<void> {
  if (taken.has(tap.key)) return;
  taken.add(tap.key);
  const turn = ++arrived;
  if (tap.mark !== null) {
    const marks = await (savedMarks ??= readMarks());
    if (marks.includes(tap.mark)) return;
    marks.push(tap.mark);
    marks.splice(0, marks.length - MARKS_KEPT);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(marks)).catch(() => {});
  }
  if (turn < newest) return;
  newest = turn;
  change(tap);
}

export const pendingNotificationTap = (): NotificationTap | null => pending;

/** This tap opened its page or was let go. A later one stays. */
export function settleNotificationTap(tap: NotificationTap): void {
  if (pending === tap) change(null);
}

export function subscribeNotificationTaps(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Told by the onboarding gate, which alone knows when set-up covers the pages. */
export function setNotificationSetupShowing(showing: boolean): void {
  settingUp = showing;
}
export const notificationSetupShowing = (): boolean => settingUp;
