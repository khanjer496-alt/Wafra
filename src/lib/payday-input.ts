import { parseAmountWithMoneySpec } from '@/lib/format';
import type { LedgerMoneySpec } from '@/lib/ledger-money';
import type { Transaction } from '@/lib/types';

/** The planner never strips a sign or joins two amounts pasted together. */
export function planAmount(text: string, money: LedgerMoneySpec): number | null {
  const value = text.trim();
  if (!value) return 0;
  if (!/^[0-9٠-٩۰-۹.,٫٬]+$/u.test(value)) return null;
  const zeros = /^[0٠۰]+(?:[.,٫]([0٠۰]+))?$/u.exec(value);
  if (zeros) return (zeros[1]?.length ?? 0) <= money.exponent ? 0 : null;
  return parseAmountWithMoneySpec(value, money);
}

/** A shortcut the user may choose, never an assumption about future pay. */
export function lastSalaryDate(rows: readonly Transaction[], today: string, active: ReadonlySet<string>): string | null {
  let latest: string | null = null;
  for (const row of rows) {
    if (row.type !== 'income' || row.category !== 'salary' || row.isTransfer || row.bestEffort ||
        !active.has(row.accountId) || !(row.amountFils > 0) || row.date > today ||
        !/^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(row.date)) continue;
    const date = new Date(row.date + 'T00:00:00Z');
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== row.date) continue;
    if (latest === null || row.date > latest) latest = row.date;
  }
  return latest;
}
