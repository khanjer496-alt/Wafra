import { toISODate } from '@/lib/format';
import { iosCaptureHealthMode, isCaptureTimestamp, type IosCaptureHealth } from '@/lib/ios-capture-health';
import type { Account, Transaction } from '@/lib/types';

/**
 * The legacy 'working' value describes only recent queue processing. An
 * ordinary message or a duplicate also advances this clock. Never present
 * it as a successful financial capture or proof of a Shortcuts trigger.
 */
export const CAPTURE_WORKING_WINDOW_MS = 72 * 60 * 60 * 1000;

type CaptureHealthStatus =
  | { kind: 'working'; lastHandledAt: number }
  | { kind: 'quiet'; lastHandledAt: number }
  | { kind: 'never' }
  | { kind: 'off' | 'paused' | 'attention' | 'unknown' };

export function captureHealthStatus(health: IosCaptureHealth | null, now: number): CaptureHealthStatus {
  const mode = iosCaptureHealthMode(health);
  if (!health || mode === 'unknown') return { kind: 'unknown' };
  if (mode === 'off' || mode === 'paused' || mode === 'attention') return { kind: mode };
  const at = health.lastHandledAt;
  if (!isCaptureTimestamp(at)) return { kind: 'never' };
  // A clock set backwards reads as recent, not as a fault.
  return now - at <= CAPTURE_WORKING_WINDOW_MS
    ? { kind: 'working', lastHandledAt: at }
    : { kind: 'quiet', lastHandledAt: at };
}

const isAlertEntry = (tx: Transaction): boolean => tx.source === 'sms' &&
  tx.captureSource !== 'pdf' && tx.captureSource !== 'csv' && tx.statementImportId === undefined;

/**
 * An alert entry can come from a history import, Wallet or another channel.
 * Its civil date is the transaction date, never a delivery or processing
 * timestamp. Do not project any merchant, amount or source text here.
 */
export function captureLedgerActivity(transactions: readonly Transaction[], calendarMonth: string) {
  let latestEntryDate: string | null = null;
  let thisMonth = 0;
  for (const tx of transactions) {
    if (!isAlertEntry(tx)) continue;
    if (latestEntryDate === null || tx.date > latestEntryDate) latestEntryDate = tx.date;
    if (tx.date.slice(0, 7) === calendarMonth) thisMonth += 1;
  }
  return { latestEntryDate, thisMonth };
}

/** Calendar month, independent of any salary-day budget period. */
export function capturedThisMonth(transactions: readonly Transaction[], today: Date = new Date()): number {
  return captureLedgerActivity(transactions, toISODate(today).slice(0, 7)).thisMonth;
}

/**
 * Bank names on accounts that have at least one entry recorded from a bank
 * alert — evidence that Wafra has read that bank, not a list of senders it
 * listens to (the automation is not per sender) and not a coverage claim.
 */
export function banksSeenInAlerts(accounts: readonly Account[], transactions: readonly Transaction[]): string[] {
  const captured = new Set<string>();
  for (const tx of transactions) if (isAlertEntry(tx)) captured.add(tx.accountId);
  const names = new Map<string, string>();
  for (const account of accounts) {
    const name = account.bankName?.trim();
    if (!name || account.archived || !captured.has(account.id)) continue;
    const key = name.toLowerCase();
    if (!names.has(key)) names.set(key, name);
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}
