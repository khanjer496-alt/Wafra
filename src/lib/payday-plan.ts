import { QUIET_AFTER_DAYS, snapshotOrigin } from '@/lib/account-freshness';
import { hasLinkedCardDebit, netWorthBreakdown } from '@/lib/balances';
import { billsForMonth } from '@/lib/bills';
import { cardStatementView, openDues } from '@/lib/cards';
import { daysBetweenISO, daysInMonth, monthKey, monthStartISO, shiftMonthKey, toISODate, transactionTime } from '@/lib/format';
import { historyImportIncomplete } from '@/lib/history-import';
import { internalTransferIdsForState, liveAccountIds } from '@/lib/ledger';
import { isLedgerMoneySpec } from '@/lib/ledger-money';
import { bankIdentityForName } from '@/lib/markets';
import { isAccountDetailTarget, isNonCreditCard } from '@/lib/money-places';
import type { Account, AppState, Transaction } from '@/lib/types';

/**
 * For a conservative cash estimate, check every bank balance the debit may
 * have affected. A missing name does not prove that a bank is unrelated.
 * This evidence never selects an owner or moves the transaction.
 */
function possibleDebitBanks(card: Account, accounts: readonly Account[]): Account[] {
  if (card.archived || !isNonCreditCard(card)) return [];
  const bank = bankIdentityForName(card.bankName);
  return accounts.filter(account => {
    const name = bankIdentityForName(account.bankName);
    return !account.archived && account.kind === 'bank' && account.cardType === undefined &&
      (!bank || !name || name === bank);
  });
}

// Store.makeId records when a manual row entered Wafra. Use this only to
// invalidate a potentially stale balance, never as the bank's purchase time.
function enteredLater(tx: Transaction, checkedAt: number): boolean {
  if (tx.source === 'sms' || tx.smsKey) return false;
  const match = /^tx-(\d{13})-\d+-\d+$/.exec(tx.id);
  return !!match && Number(match[1]) > checkedAt;
}

type PlanState = Pick<AppState, 'accounts' | 'transactions' | 'bills' | 'cardDues' | 'hydrated' |
  'ledgerMoney' | 'historyImport' | 'transferInternalIds' | 'transferNormalizationVersion'>;

export interface PaydayPlanInput {
  today: Date;
  paydayDay: number;
  reserveFils?: number;
  purchaseFils?: number;
}

export interface PaydayCommitment {
  kind: 'bill' | 'card';
  id: string;
  title: string;
  dueISO: string;
  amountFils: number;
}

export type PaydayPlanReason = 'no-cash-account' | 'missing-account' | 'missing-balance' | 'stale-balance' |
  'stale-due' | 'invalid-data' | 'invalid-input';

interface PlanTotals {
  paydayISO: string;
  days: number;
  cashFils: number;
  billsFils: number;
  cardsFils: number;
  commitments: PaydayCommitment[];
}

export type PaydayPlan = { ready: false; reason: PaydayPlanReason } | (PlanTotals & {
  ready: true;
  reserveFils: number;
  purchaseFils: number;
  remainingFils: number;
  dailyFils: number;
});

const unsigned = (n: number) => Number.isSafeInteger(n) && n >= 0;
const validDay = (day: number) => Number.isInteger(day) && day >= 1 && day <= 31;
const validDate = (date: string) => typeof date === 'string' &&
  /^[1-9]\d{3}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/u.test(date) &&
  (Number(date.slice(8)) <= 28 || Number(date.slice(8)) <= daysInMonth(date.slice(0, 7)));
const blocked = (reason: PaydayPlanReason): PaydayPlan => ({ ready: false, reason });

/** The next payday is strictly after today, clamped to the last local day of a short month. */
export function nextPayday(todayISO: string, day: number): string {
  if (!validDate(todayISO) || !validDay(day)) return '';
  const inMonth = (key: string) => `${key}-${String(Math.min(day, daysInMonth(key))).padStart(2, '0')}`;
  const current = todayISO.slice(0, 7);
  const candidate = inMonth(current);
  const next = candidate > todayISO ? candidate : inMonth(shiftMonthKey(current, 1));
  return validDate(next) ? next : '';
}

function price(totals: PlanTotals, reserveFils: number, purchaseFils: number): PaydayPlan {
  const deductions = totals.billsFils + totals.cardsFils + reserveFils + purchaseFils;
  const remainingFils = totals.cashFils - deductions;
  if (!unsigned(deductions) || !Number.isSafeInteger(remainingFils)) return blocked('invalid-data');
  return { ...totals, ready: true, reserveFils, purchaseFils, remainingFils,
    dailyFils: Math.max(0, Math.floor(remainingFils / totals.days)) };
}

/** Reuse an unchanged balance and schedule when testing a different purchase or reserve. */
export function repricePaydayPlan(plan: PaydayPlan, reserveFils: number, purchaseFils: number): PaydayPlan {
  if (!unsigned(reserveFils) || !unsigned(purchaseFils)) return blocked('invalid-input');
  return plan.ready ? price(plan, reserveFils, purchaseFils) : plan;
}

/**
 * One occurrence per money month. Recurring schedules have no creation date,
 * so only an explicit past notice can establish arrears before this month.
 * The same paid flags, payment matches and yearly anchors as Bills apply.
 */
function billCommitments(state: PlanState, todayISO: string, paydayISO: string): PaydayCommitment[] {
  if (!state.bills.length) return [];
  const live = liveAccountIds(state.accounts);
  const internal = internalTransferIdsForState(state);
  const current = monthKey(todayISO);
  const last = monthKey(paydayISO);
  // The next payday is at most one money month away.
  const keys = new Set([current, last]);
  for (const { statedDueDate } of state.bills) {
    if (statedDueDate && statedDueDate < todayISO) keys.add(monthKey(statedDueDate));
  }
  const result: PaydayCommitment[] = [];
  for (const key of keys) {
    const at = new Date(`${monthStartISO(key)}T12:00:00`);
    for (const { bill, status, dueISO } of billsForMonth(state.bills, state.transactions, at, live, internal)) {
      if (status === 'paid' || dueISO > paydayISO ||
        (key < current && dueISO !== bill.statedDueDate) ||
        (bill.statedDueDate && dueISO < bill.statedDueDate)) continue;
      result.push({ kind: 'bill', id: bill.id, title: bill.title, dueISO, amountFils: bill.amountFils });
    }
  }
  return result;
}

/**
 * An estimate from current bank/cash balances and scheduled commitments only.
 * No salary is assumed. Reserve commitments due on payday before counting
 * spending days from today through the day before payday.
 */
export function calculatePaydayPlan(state: PlanState, input: PaydayPlanInput): PaydayPlan {
  const { today, paydayDay, reserveFils = 0, purchaseFils = 0 } = input;
  if (!(today instanceof Date) ||
    !unsigned(reserveFils) || !unsigned(purchaseFils)) return blocked('invalid-input');
  const todayISO = toISODate(today);
  const paydayISO = nextPayday(todayISO, paydayDay);
  if (!paydayISO) return blocked('invalid-input');
  const days = daysBetweenISO(todayISO, paydayISO);

  if (!state.hydrated || historyImportIncomplete(state.historyImport)) return blocked('invalid-data');
  for (const rows of [state.accounts, state.transactions, state.bills, state.cardDues]) {
    if (!Array.isArray(rows)) return blocked('invalid-data');
    const ids = new Set<string>();
    for (const row of rows) {
      if (!row || typeof row.id !== 'string' || !row.id.trim() || ids.has(row.id)) return blocked('invalid-data');
      ids.add(row.id);
    }
  }
  const accounts = new Map(state.accounts.map(account => [account.id, account]));
  const debitFunding = new Map(state.accounts.filter(isNonCreditCard)
    .map(account => [account.id, possibleDebitBanks(account, state.accounts)]));
  const cashAccounts = state.accounts.filter(account => !account.archived && isAccountDetailTarget(account));
  if (!cashAccounts.length) return blocked('no-cash-account');
  if (!state.ledgerMoney) return blocked('missing-balance');
  if (!isLedgerMoneySpec(state.ledgerMoney)) return blocked('invalid-data');

  const snapshots = new Map<string, { day: string; ts: number }>();
  let gross = 0;
  for (const account of cashAccounts) {
    if (!['bank', 'cash'].includes(account.kind) || !Number.isSafeInteger(account.openingFils)) return blocked('invalid-data');
    if (account.snapshotKind !== undefined || account.snapshotFils !== undefined || account.snapshotTs !== undefined) {
      const { snapshotTs: ts } = account;
      if (account.snapshotKind !== 'balance' || account.snapshotFils === undefined || !ts) return blocked('missing-balance');
      if (!Number.isSafeInteger(ts) || ts < 0 || !Number.isSafeInteger(account.snapshotFils)) return blocked('invalid-data');
      const day = toISODate(new Date(ts));
      if (!validDate(day) || day > todayISO || daysBetweenISO(day, todayISO) >= QUIET_AFTER_DAYS) {
        return blocked('stale-balance');
      }
      snapshots.set(account.id, { day, ts });
    }
    gross += Math.abs(account.openingFils);
  }
  // Gross bounds every intermediate running sum, including when opposing
  // entries would hide an unsafe intermediate total through cancellation.
  for (const tx of state.transactions) {
    if (!unsigned(tx.amountFils) || !validDate(tx.date) || tx.date > todayISO ||
      (tx.cashOutDate !== undefined && (!validDate(tx.cashOutDate) || tx.cashOutDate > todayISO)) ||
      (tx.cashOutTs !== undefined && (!unsigned(tx.cashOutTs) || tx.cashOutTs === 0)) ||
      (tx.ts !== undefined && !unsigned(tx.ts)) || (tx.smsKey !== undefined && typeof tx.smsKey !== 'string') ||
      (tx.type !== 'expense' && tx.type !== 'income') || typeof tx.title !== 'string') return blocked('invalid-data');
    gross += tx.amountFils;
    const account = accounts.get(tx.cashOutAccountId ?? tx.accountId);
    const outflow = tx.type === 'expense' || tx.cashOutAccountId !== undefined;
    // Unassigned income contributes no available cash. An unassigned debit
    // could leave an otherwise plausible balance overstated.
    if (!account) {
      if (outflow) return blocked('missing-account');
      continue;
    }
    if (account.archived) continue;
    const banks = debitFunding.get(account.id);
    // If the bank has two accounts, neither is safe to count at a pre-debit
    // balance. Check both without assigning the purchase to either one.
    for (const funding of banks ?? [account]) {
      const snapshot = snapshots.get(funding.id);
      const date = tx.cashOutDate ?? tx.date;
      const time = tx.cashOutTs ?? (date === tx.date ? transactionTime(tx)?.getTime() : undefined);
      if (!snapshot) {
        if (!outflow || funding.id === tx.accountId) continue;
        // Wallet already deducts a verified linked card payment from a
        // manual bank balance, or returns null if its evidence conflicts.
        // Other card movements still need a later balance confirmation.
        const linked = tx.cashOutAccountId === funding.id && funding.kind === 'bank' && hasLinkedCardDebit(tx);
        const checked = funding.runningBalanceCheckedAt;
        if (linked && checked === undefined) continue;
        if (!checked || !unsigned(checked)) return blocked('missing-balance');
        const checkDay = toISODate(new Date(checked));
        if (!validDate(checkDay) || checkDay > todayISO || daysBetweenISO(checkDay, todayISO) >= QUIET_AFTER_DAYS ||
          (!linked && (date > checkDay || (time !== undefined && time > checked) || enteredLater(tx, checked)))) {
          return blocked('stale-balance');
        }
        continue;
      }
      if (date > snapshot.day || (time !== undefined && time > snapshot.ts) || (outflow && enteredLater(tx, snapshot.ts))) return blocked('stale-balance');
      // Without a timestamp the order of two same-day events is uncertain.
      // A balance the user confirmed or the debit itself quoted resolves it.
      if (outflow && date === snapshot.day && !time && snapshotOrigin(funding) !== 'manual' &&
        (funding.id !== tx.accountId || tx.statedBalanceFils !== funding.snapshotFils)) return blocked('stale-balance');
    }
  }
  if (!Number.isSafeInteger(gross)) return blocked('invalid-data');

  // A debit card draws on a bank account. Neither a card snapshot nor its
  // credit limit is a second pool of cash. Keep overdrafts signed.
  const { balanceByAccountId } = netWorthBreakdown(state);
  let cashFils = 0;
  for (const account of cashAccounts) {
    const balance = balanceByAccountId[account.id];
    if (balance == null) return blocked('missing-balance');
    cashFils += balance;
    if (!Number.isSafeInteger(cashFils)) return blocked('invalid-data');
  }

  for (const bill of state.bills) {
    if (!validDay(bill.dueDay) || !unsigned(bill.amountFils) || !Array.isArray(bill.paidMonths) ||
      typeof bill.title !== 'string') return blocked('invalid-data');
    for (const date of [bill.statedDueDate, bill.yearlyOnISO]) {
      if (date !== undefined && (!validDate(date) || Number(date.slice(8)) !== bill.dueDay)) return blocked('invalid-data');
    }
    if (bill.yearlyOnISO && bill.statedDueDate &&
      bill.yearlyOnISO.slice(5) !== bill.statedDueDate.slice(5)) return blocked('invalid-data');
  }
  const hiddenCards = new Set<string>();
  for (const due of state.cardDues) {
    const account = accounts.get(due.accountId);
    if (account?.cardType !== 'credit' || !validDate(due.dueDate) ||
      !unsigned(due.totalDueFils) || !unsigned(due.paidFils) || !unsigned(due.minDueFils) ||
      (!due.minDueEstimated && due.minDueFils > due.totalDueFils)) return blocked('invalid-data');
    if (account.archived && due.dueDate <= paydayISO) hiddenCards.add(account.id);
  }
  // Hiding a card does not settle its statement. Avoid overstating cash
  // without leaking a hidden account into the visible commitment list.
  for (const id of hiddenCards) {
    if (cardStatementView(state, id).open.some(due => due.dueDate <= paydayISO)) return blocked('invalid-data');
  }
  const commitments = billCommitments(state, todayISO, paydayISO);
  let billsFils = 0, cardsFils = 0;
  for (const bill of commitments) {
    if (!unsigned(bill.amountFils) || bill.amountFils === 0) return blocked('invalid-data');
    if (daysBetweenISO(bill.dueISO, todayISO) > 30) return blocked('stale-due');
    billsFils += bill.amountFils;
  }
  // One current statement per card. Its remaining amount already credits
  // allocated payments, including matching bank and card observations.
  for (const { due, remainingFils, stale } of openDues(state, today)) {
    if (due.dueDate > paydayISO) continue;
    if (stale) return blocked('stale-due');
    if (!unsigned(remainingFils)) return blocked('invalid-data');
    cardsFils += remainingFils;
    commitments.push({ kind: 'card', id: due.id, title: accounts.get(due.accountId)!.name,
      dueISO: due.dueDate, amountFils: remainingFils });
  }
  commitments.sort((a, b) => a.dueISO.localeCompare(b.dueISO) || a.id.localeCompare(b.id));
  return price({ paydayISO, days, cashFils, billsFils, cardsFils, commitments }, reserveFils, purchaseFils);
}
