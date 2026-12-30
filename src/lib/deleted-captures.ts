/**
 * What the person deleted, remembered so that Wafra does not bring it back by
 * itself.
 *
 * After an update with a newer message reader, Android reads recent messages
 * again (capture.ts), and a deleted payment's message is still in the inbox.
 * The planner looks at this list only for such a read of Wafra's own
 * (`automaticReread`, import-plan.ts). A full re-read the person asks for
 * ignores it and brings everything back: that is the only way to recover a
 * card deleted by mistake. What comes back is taken off the list.
 *
 * An entry names one message exactly, never a shop and an amount, so a new
 * payment that looks the same is never held back. A card or a bill has many
 * messages, so its entry covers all that came before it was deleted. Entries do
 * not expire, because an update can also read the whole inbox again, years
 * back. The caps keep the saved ledger small; the newest are kept.
 */
import { sameReminder } from '@/lib/bills';
import { canonicalCaptureSourceKey } from '@/lib/capture-source-identity';
import { announcedAmount, isApplePayWalletRow, isStatementCaptureSource, validAbsorbedSourceKeys } from '@/lib/dedupe';
import type { Account, Bill, DeletedAccount, DeletedBill, DeletedCaptures, Transaction } from '@/lib/types';

export const DELETED_ALERT_LIMIT = 2_000;
export const DELETED_ACCOUNT_LIMIT = 100;
export const DELETED_BILL_LIMIT = 100;
const UNBOOKED_LIMIT = 100;
/** The PARSER_VERSION of the first release that keeps this list. Whatever an older one deleted is not on it (AppState.deletionsUnknownUntil). */
export const DELETIONS_KEPT_SINCE_PARSER = 77;

/** How an inbox message is named: row id and time, or time and amount on rows older versions saved. */
const INBOX_ALERT = /^(?:ha\d{1,40}t\d{1,16}|s\d{1,16}-\d{1,16})$/;

/** The row's own alert. Apple Pay's is no message, and the bank's text about the same payment may still come: it goes by time and amount. */
const ownAlert = (row: Transaction): string =>
  isApplePayWalletRow(row) ? `s${row.ts}-${announcedAmount(row)}` : row.source === 'sms' ? canonicalCaptureSourceKey(row.smsKey ?? '', row.ts) : '';
/** Every inbox message a stored row stands for, named the way a later read will name it. One typed in by hand remembers its message too. */
const alertsOf = (row: Transaction): string[] =>
  isStatementCaptureSource(row.captureSource)
    ? []
    : [ownAlert(row), ...validAbsorbedSourceKeys(row.absorbedSmsKeys)].filter((key) => INBOX_ALERT.test(key));

/** `rows` are newest first, as the ledger holds them. Returns `existing` when there is nothing to remember. */
export function rememberDeletedCaptures(
  existing: DeletedCaptures | undefined,
  rows: readonly Transaction[],
  accounts: readonly Pick<Account, 'kind' | 'cardType' | 'bankName' | 'last4'>[],
  at: number,
  bills: readonly Bill[] = [],
): DeletedCaptures | undefined {
  // Oldest payment first, so a very large card keeps its newest payments.
  const deletedAlerts = [...rows].reverse().flatMap(alertsOf);
  const deletedAccounts = accounts.filter(({ last4, bankName }) => last4 || bankName)
    .map(({ kind, cardType, bankName, last4 }): DeletedAccount => ({
      kind, ...(cardType ? { cardType } : {}), ...(bankName ? { bankName } : {}), ...(last4 ? { last4 } : {}), at,
    }));
  // Only a bill a reminder made can be made again by one. The name of a person Wafra saw paid every month is not kept.
  const deletedBills = bills.filter((bill) => bill.autoDetected && bill.logoScope !== 'on-device')
    .map(({ title, importIdentity }): DeletedBill => ({ title, ...(importIdentity ? { importIdentity } : {}), at }));
  if (deletedAlerts.length === 0 && deletedAccounts.length === 0 && deletedBills.length === 0) return existing;
  const alerts = new Map(Object.entries(existing?.alerts ?? {}));
  for (const key of deletedAlerts) {
    alerts.delete(key);
    alerts.set(key, at);
  }
  const unbooked = [...existing?.unbooked ?? [], ...[...rows].reverse().filter((row) => row.unbooked).flatMap(alertsOf)];
  const before = (existing?.accounts ?? []).filter((old) => !deletedAccounts.some((account) => sameAccount(old, account)));
  const billsBefore = (existing?.bills ?? []).filter((old) => !deletedBills.some((bill) => sameReminder(old, bill)));
  return listed(
    [...alerts].slice(-DELETED_ALERT_LIMIT),
    [...before, ...deletedAccounts].slice(-DELETED_ACCOUNT_LIMIT),
    [...billsBefore, ...deletedBills].slice(-DELETED_BILL_LIMIT),
    unbooked,
  );
}

/**
 * Whether an alert may tell of a payment the person has deleted: the bank's
 * alert a minute after another app's notice, or the booking of what PayPal said
 * two days ago. Only a deleted notice, an Apple Pay purchase and an iPhone's
 * text are known here by their time and amount. The person is asked, for they
 * may have deleted the one row to keep the other. What went with its card is
 * not asked about one by one: reading everything again brings the card back.
 */
export function tellsOfDeleted(deleted: DeletedCaptures | undefined, withinMs: number, bookedWithinMs: number): (alert: { at: number; amountFils: number }) => boolean {
  const waited = new Set(deleted?.unbooked);
  const withItsCard = new Set(deleted?.accounts.map(({ at }) => at));
  const notices = new Map<number, { at: number; unbooked: boolean }[]>();
  for (const [key, deletedAt] of Object.entries(deleted?.alerts ?? {})) {
    const said = withItsCard.has(deletedAt) ? null : /^s(\d+)-(\d+)$/.exec(key);
    if (said) notices.set(Number(said[2]), [...(notices.get(Number(said[2])) ?? []), { at: Number(said[1]), unbooked: waited.has(key) }]);
  }
  return ({ at, amountFils }) => (notices.get(amountFils) ?? []).some((gone) =>
    Math.abs(at - gone.at) <= withinMs || (gone.unbooked && at > gone.at && at - gone.at <= bookedWithinMs));
}

/** What is in the ledger again is not deleted any more. Returns `existing` when nothing was on the list. */
export function forgetDeletedCaptures(
  existing: DeletedCaptures | undefined,
  rows: readonly Transaction[],
  accounts: readonly Account[] = [],
  bills: readonly Pick<Bill, 'title' | 'importIdentity'>[] = [],
): DeletedCaptures | undefined {
  if (!existing) return existing;
  const back = new Set(rows.flatMap(alertsOf).filter((key) => Object.hasOwn(existing.alerts, key)));
  const stillDeleted = existing.accounts.filter((gone) => !accounts.some((account) => sameAccount(gone, account)));
  const goneBills = existing.bills ?? [];
  const billsStillDeleted = goneBills.filter((gone) => !bills.some((bill) => sameReminder(gone, bill)));
  if (back.size === 0 && stillDeleted.length === existing.accounts.length && billsStillDeleted.length === goneBills.length) return existing;
  return listed(Object.entries(existing.alerts).filter(([key]) => !back.has(key)), stillDeleted, billsStillDeleted, existing.unbooked);
}

/** From a saved ledger or a backup file. A damaged entry is dropped: this list must never be why a file is refused. */
export function normalizeDeletedCaptures(value: unknown): DeletedCaptures | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { alerts, accounts, bills, unbooked } = value as { alerts?: unknown; accounts?: unknown; bills?: unknown; unbooked?: unknown };
  return listed(
    Object.entries(alerts && typeof alerts === 'object' ? alerts : {})
      .filter((entry): entry is [string, number] => INBOX_ALERT.test(entry[0]) && isTime(entry[1]))
      .slice(-DELETED_ALERT_LIMIT),
    (Array.isArray(accounts) ? accounts : []).filter(isDeletedAccount).slice(-DELETED_ACCOUNT_LIMIT),
    (Array.isArray(bills) ? bills : []).filter(isDeletedBill).slice(-DELETED_BILL_LIMIT),
    (Array.isArray(unbooked) ? unbooked : []).filter((key) => typeof key === 'string'),
  );
}

const listed = (alerts: [string, number][], accounts: DeletedAccount[], bills: DeletedBill[], waited: readonly string[] = []): DeletedCaptures | undefined => {
  if (!alerts.length && !accounts.length && !bills.length) return undefined;
  const known = new Set(alerts.map(([key]) => key));
  const unbooked = [...new Set(waited)].filter((key) => known.has(key)).slice(-UNBOOKED_LIMIT);
  return { alerts: Object.fromEntries(alerts), accounts, ...(bills.length ? { bills } : {}), ...(unbooked.length ? { unbooked } : {}) };
};

/** The same card: a bank or card type only one side knows is not a difference. */
const sameAccount = (a: Omit<DeletedAccount, 'at'>, b: Omit<DeletedAccount, 'at'>): boolean =>
  a.last4 === b.last4 && a.kind === b.kind &&
  (!a.bankName || !b.bankName || a.bankName === b.bankName) &&
  (!a.cardType || !b.cardType || a.cardType === b.cardType);

const isTime = (at: unknown): at is number => typeof at === 'number' && Number.isSafeInteger(at) && at >= 0;

const isDeletedBill = (value: unknown): value is DeletedBill => {
  if (!value || typeof value !== 'object') return false;
  const { title, importIdentity, at } = value as Partial<Record<keyof DeletedBill, unknown>>;
  return typeof title === 'string' && isTime(at) && (importIdentity === undefined || typeof importIdentity === 'string');
};

const isDeletedAccount = (value: unknown): value is DeletedAccount => {
  if (!value || typeof value !== 'object') return false;
  const { kind, last4, cardType, bankName, at } = value as Partial<Record<keyof DeletedAccount, unknown>>;
  return typeof kind === 'string' && isTime(at) &&
    (cardType === undefined || cardType === 'credit' || cardType === 'debit') &&
    [last4, bankName].every((name) => name === undefined || typeof name === 'string');
};
