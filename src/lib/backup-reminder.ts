/**
 * When to mention a backup.
 *
 * The ledger is on this phone only and its key never leaves it, so a backup
 * file is the one way to a new phone. Home may say so, quietly, to someone with
 * something to lose:
 * - 30 payments of their own, about a month of light use and more than anyone
 *   would type in again;
 * - or two weeks of use with any payment of their own: a small ledger kept that
 *   long is kept on purpose, often by hand.
 * Not in the first three days. A first import finds hundreds of payments in
 * minutes, and all of them are still in the phone's messages.
 */
import type { AppState } from '@/lib/types';

const DAY = 86_400_000;
export const BACKUP_REMINDER_PAYMENTS = 30;
export const BACKUP_REMINDER_USE_DAYS = 14;
export const BACKUP_REMINDER_FIRST_DAYS = 3;
/** How long a backup counts as recent, and how long "Not now" lasts. */
export const BACKUP_REMINDER_EVERY_DAYS = 30;

/** `first`: there has never been a backup. `again`: the last one is a month old. */
export function backupReminder(
  state: Pick<AppState, 'transactions' | 'trialStartTs' | 'lastBackupAt' | 'backupReminderDismissedAt'>,
  now = Date.now(),
): 'first' | 'again' | null {
  // A time in the future came from a wrong clock and must not silence this for good.
  const recent = (at?: number) => at !== undefined && at <= now && now - at < BACKUP_REMINDER_EVERY_DAYS * DAY;
  if (recent(state.lastBackupAt) || recent(state.backupReminderDismissedAt)) return null;
  // `trialStartTs` is when Wafra was first opened on this phone; no restore, demo or erase changes it.
  const daysUsed = state.trialStartTs > 0 ? (now - state.trialStartTs) / DAY : 0;
  if (daysUsed < BACKUP_REMINDER_FIRST_DAYS) return null;
  let needed = daysUsed < BACKUP_REMINDER_USE_DAYS ? BACKUP_REMINDER_PAYMENTS : 1;
  for (const { id } of state.transactions) {
    // Demo payments (seed.ts) are nobody's.
    if (!id.startsWith('seed-') && --needed === 0) return state.lastBackupAt === undefined ? 'first' : 'again';
  }
  return null;
}

/** Restoring a file proves the person has a backup from the day it was made. */
export function backupFileTime(exportedAt: unknown, now = Date.now()): number | undefined {
  const at = typeof exportedAt === 'string' ? Date.parse(exportedAt) : NaN;
  return at > 0 ? Math.min(at, now) : undefined;
}
