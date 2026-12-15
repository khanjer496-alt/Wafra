import type { Account, AppState, Transaction } from './types';
import { reconcileTransfers } from '@/lib/transfer-reconciliation';

/**
 * The two slices of state a balance is a function of.
 *
 * Named rather than taking the whole AppState because the card diagnostic
 * builds its report from a narrowed state, and "net worth needs the accounts
 * and the transactions" is worth saying in the type rather than leaving a
 * caller to discover it by passing the wrong thing.
 */
type BalanceState = Pick<AppState, 'accounts' | 'transactions'>;

interface NetWorthBreakdown {
  /** Known positive balances in exact ledger minor units. */
  balanceFils: number;
  /** Absolute value of known negative balances, including card amounts owed. */
  debtFils: number;
  /** `balanceFils - debtFils`. */
  totalFils: number;
  activeAccountCount: number;
  knownAccountCount: number;
  unknownAccountCount: number;
  /** The same reliable figure used by the headline, keyed for Wallet rows. */
  balanceByAccountId: Readonly<Record<string, number | null>>;
}

let netWorthBreakdownCache: {
  accounts: Account[];
  transactions: AppState['transactions'];
  value: NetWorthBreakdown;
} | null = null;

/**
 * Whether a row came from the bank rather than the user. Rows captured before
 * the explicit `source: 'sms'` field existed carry only their durable
 * `smsKey`; they are bank rows all the same. One predicate, so "does Wafra
 * hear about this account from the bank" has one answer everywhere: the
 * balance shown here and "Set today's balance" in the store.
 */
export function isCapturedRow(t: Pick<Transaction, 'source' | 'smsKey'>): boolean {
  return t.source === 'sms' || Boolean(t.smsKey);
}

/**
 * Opening balance plus entries recorded directly on this account.
 * Set balance uses this sum to rebase the opening figure. Cross-account
 * payments are covered by that confirmation and must stay out of the rebase.
 */
export function accountBalanceFils(state: BalanceState, accountId: string): number {
  const account = state.accounts.find((a) => a.id === accountId);
  let balance = account?.openingFils ?? 0;
  // Corroborating rows are a bank-capture concept. A fully manual account can
  // never own one, so rebuilding the complete transfer graph just to add its
  // own entries is pure render-path cost. This matters because reliableBalance
  // uses this function for manual accounts and Wallet/Card lists can call it on
  // first paint. Keep the exact reconciliation path for any account that has
  // captured-bank evidence; skip it only where it provably cannot affect the
  // answer.
  const hasCapturedRows = state.transactions.some(
    (t) => t.accountId === accountId && isCapturedRow(t),
  );
  const secondary = hasCapturedRows
    ? reconcileTransfers(state.transactions, state.accounts).corroboratingIds
    : null;
  for (const t of state.transactions) {
    if (t.accountId !== accountId || secondary?.has(t.id)) continue;
    balance += t.type === 'income' ? t.amountFils : -t.amountFils;
  }
  return balance;
}

/** A saved link from a payment notification or an identified bank Message. */
export function hasLinkedCardDebit(row: Transaction): boolean {
  if (!row.cashOutAccountId) return false;
  if (row.cardPaymentNotifications) return true;
  return !!row.cashOutDate && row.source === 'sms' && !row.viaPush && !row.captureSource &&
    !!(row.smsKey || row.messageObservationId) && row.captureInstrument?.kind === 'credit' &&
    !!row.cardPaymentSide && row.isTransfer === true && row.type === 'income' &&
    !row.bestEffort && !row.originalCurrency && !row.fxSource;
}

/**
 * A verified alert may record a bank debit only on the paid card.
 * A receipt can arrive on a later day, so compare the funding day first.
 * On the same day we need an actual clock to order the two observations.
 */
function afterBalance(row: Transaction, checkedAt: number | undefined): boolean | null {
  if (!row.cashOutDate || !/^\d{4}-\d{2}-\d{2}$/.test(row.cashOutDate)) return null;
  const day = new Date(`${row.cashOutDate}T00:00:00`);
  if (day.getDate() !== Number(row.cashOutDate.slice(8))) return null;
  const debit = row.cashOutTs;
  if (debit !== undefined && (!Number.isSafeInteger(debit) || debit <= 0)) return null;
  if (checkedAt === undefined) return true;
  if (!Number.isSafeInteger(checkedAt) || checkedAt <= 0) return null;
  // The first observation can be the issuer's receipt. Once the bank has
  // supplied its own clock, it takes precedence regardless of delivery order.
  const time = debit ?? row.textClock ?? row.ts;
  // A bank's stated date can be ahead of a travelling phone's local date.
  if (time && time > 0 && Number.isSafeInteger(time) && time <= checkedAt) return false;
  if (checkedAt < day.getTime()) return true;
  day.setDate(day.getDate() + 1);
  if (checkedAt >= day.getTime()) return false;
  if (debit !== undefined) return true;
  if (row.date !== row.cashOutDate || !time || !Number.isSafeInteger(time)) return null;
  // A later receipt alone cannot establish when the bank was debited.
  return row.cardPaymentSide === 'debit' ? true : null;
}

/**
 * Net debits still to apply to individual manual bank balances. A null
 * entry withholds the figure until the bank or the person confirms it.
 * Never infer a bank from the issuer, amount or other transactions.
 */
function linkedCardDebits(state: BalanceState, links: Transaction[]): Map<string, number | null> {
  const result = new Map<string, number | null>();
  if (!links.length) return result;
  const accounts = new Map(state.accounts.map(account => [account.id, account]));
  const observed = new Map<string, string>();
  const instalments = new Map<string, { side: string; evidence: Set<string> }>();
  const pending = new Set<string>();
  const key = (id: string, date: string, amount: number) => `${id}|${date}|${amount}`;
  for (const row of links) {
    const bank = accounts.get(row.cashOutAccountId!);
    if (!bank || bank.archived || bank.kind !== 'bank' || bank.cardType) continue;
    const quoted = bank.snapshotKind === 'balance';
    const checked = quoted ? bank.snapshotTs : bank.runningBalanceCheckedAt;
    const after = afterBalance(row, checked);
    if (after === false) continue;
    const payment = row.cardPaymentNotifications;
    const card = accounts.get(row.accountId);
    if (after !== true || quoted || card?.cardType !== 'credit' || card.kind !== 'card' ||
      !isCapturedRow(row) || !row.isTransfer || row.type !== 'income' ||
      (row.cardPaymentSide !== 'debit' && row.cardPaymentSide !== 'receipt') ||
      row.paymentFlowSide || row.transferDecision || !row.cashOutDate ||
      (row.captureInstrument?.kind === 'credit' && card.last4 && row.captureInstrument.last4 !== card.last4) ||
      (payment && ((!payment.debit && !payment.receipt) || payment.amountFils !== row.amountFils)) ||
      !Number.isSafeInteger(row.amountFils) || row.amountFils <= 0) {
      result.set(bank.id, null);
      continue;
    }
    const movement = key(bank.id, row.cashOutDate, row.amountFils);
    // The importer keeps both notice ids on one row. Conflicting restored
    // copies or a second matching bank entry cannot be spent a second time.
    for (const id of [payment?.debit, payment?.receipt, row.messageObservationId ?? row.smsKey]) {
      if (!id) continue;
      const previous = observed.get(id);
      if (previous) {
        result.set(previous, null);
        result.set(bank.id, null);
      }
      observed.set(id, bank.id);
    }
    // Equal instalments require different bank references from the same
    // side and separate clocks. Different delivery ids alone are insufficient.
    const group = `${movement}|${card.id}`;
    const side = payment?.debitRef ? 'debit' : 'receipt';
    const ref = payment?.debitRef ?? payment?.receiptRef;
    const clock = side === 'debit' ? row.cashOutTs : row.cardPaymentSide === 'receipt' ? row.textClock ?? row.ts : undefined;
    const seen = instalments.get(group);
    if (seen && (seen.side !== side || !ref || !clock || seen.evidence.has(ref) || seen.evidence.has(String(clock)))) {
      result.set(bank.id, null);
    } else if (seen && ref && clock) {
      seen.evidence.add(ref).add(String(clock));
    } else {
      instalments.set(group, { side: ref && clock ? side : '', evidence: new Set([ref ?? '', String(clock)]) });
    }
    pending.add(movement);
    const prior = result.get(bank.id);
    if (prior !== null) result.set(bank.id, (prior ?? 0) + row.amountFils);
  }
  if (pending.size) {
    for (const row of state.transactions) {
      if (row.type === 'expense' && result.has(row.accountId) && pending.has(key(row.accountId, row.date, row.amountFils))) {
        result.set(row.accountId, null);
      }
    }
  }
  return result;
}

/**
 * The balance we can actually STAND BEHIND for an account, or null when we
 * can't know it. SMS history is partial by nature (missed messages, deleted
 * threads, pre-history balances), so a derived running balance on an
 * SMS-fed account is fiction — only the bank's own quoted figures count:
 * - credit cards: the bank's "outstanding" snapshot (as a negative);
 * - debit/bank accounts: the bank's "balance" snapshot;
 * - manual accounts (no SMS rows): opening balance + manual entries, which
 *   the user controls fully.
 */
export function reliableBalanceFils(state: BalanceState, account: Account): number | null {
  // Bank detail and Wallet share the same projection, including the debit
  // recorded on a credit card when only one settlement row is retained.
  if (account.kind === 'bank' && !account.archived && state.accounts.some(a => a.id === account.id)) {
    return netWorthBreakdown(state).balanceByAccountId[account.id] ?? null;
  }
  if (account.cardType === 'credit') {
    return account.snapshotKind === 'outstanding' && account.snapshotFils !== undefined
      ? -account.snapshotFils
      : null;
  }
  if (account.snapshotKind === 'balance' && account.snapshotFils !== undefined) {
    return account.snapshotFils;
  }
  const hasSmsRows = state.transactions.some(
    (t) => t.accountId === account.id && isCapturedRow(t),
  );
  return hasSmsRows ? null : accountBalanceFils(state, account.id);
}

export function netWorthFils(state: BalanceState): number {
  return netWorthBreakdown(state).totalFils;
}

/**
 * The auditable version of Wallet's headline.
 *
 * This projection exists so the UI can show the equation behind its estimate,
 * not merely the final number. It also avoids calling `reliableBalanceFils`
 * once per account (and scanning every transaction each time) on a screen that
 * can contain dozens of discovered cards. Transactions are indexed once, then
 * the exact same reliability rules are applied to each active account.
 */
export function netWorthBreakdown(state: BalanceState): NetWorthBreakdown {
  if (netWorthBreakdownCache?.accounts === state.accounts &&
      netWorthBreakdownCache.transactions === state.transactions) {
    return netWorthBreakdownCache.value;
  }
  const runningByAccount = new Map<string, number>();
  const smsAccountIds = new Set<string>();
  const linkedPayments: Transaction[] = [];

  for (const account of state.accounts) {
    if (!account.archived) runningByAccount.set(account.id, account.openingFils ?? 0);
  }
  for (const transaction of state.transactions) {
    if (hasLinkedCardDebit(transaction)) linkedPayments.push(transaction);
    if (!runningByAccount.has(transaction.accountId)) continue;
    // `balanceByAccountId` consumes this running sum only for accounts with no
    // SMS history. Corroborating transfer alerts are bank-captured SMS rows, so
    // any account on which they could change the sum is marked unknown below
    // (or replaced by the bank's own snapshot) and the sum is never read. The
    // old unconditional reconcileTransfers() therefore spent seconds rebuilding
    // a 10k+ row transfer graph on the first Accounts paint for a result that
    // could not affect the value shown.
    if (isCapturedRow(transaction)) smsAccountIds.add(transaction.accountId);
    runningByAccount.set(
      transaction.accountId,
      (runningByAccount.get(transaction.accountId) ?? 0) +
        (transaction.type === 'income' ? transaction.amountFils : -transaction.amountFils),
    );
  }

  const debits = linkedCardDebits(state, linkedPayments);
  let balanceFils = 0;
  let debtFils = 0;
  let knownAccountCount = 0;
  let unknownAccountCount = 0;
  const balanceByAccountId: Record<string, number | null> = {};

  for (const account of state.accounts) {
    if (account.archived) continue;

    let reliable: number | null;
    if (account.cardType === 'credit') {
      reliable =
        account.snapshotKind === 'outstanding' && account.snapshotFils !== undefined
          ? -account.snapshotFils
          : null;
    } else if (account.snapshotKind === 'balance' && account.snapshotFils !== undefined) {
      reliable = account.snapshotFils;
    } else if (smsAccountIds.has(account.id)) {
      reliable = null;
    } else {
      reliable = runningByAccount.get(account.id) ?? 0;
    }

    const debit = debits.get(account.id);
    if (debit !== undefined && reliable !== null) {
      reliable = debit !== null && Number.isSafeInteger(reliable) && Number.isSafeInteger(debit) && Number.isSafeInteger(reliable - debit)
        ? reliable - debit : null;
    }
    if (reliable === null) {
      balanceByAccountId[account.id] = null;
      unknownAccountCount += 1;
      continue;
    }

    balanceByAccountId[account.id] = reliable;
    knownAccountCount += 1;
    if (reliable < 0) debtFils += Math.abs(reliable);
    else balanceFils += reliable;
  }

  const value = {
    balanceFils,
    debtFils,
    totalFils: balanceFils - debtFils,
    activeAccountCount: knownAccountCount + unknownAccountCount,
    knownAccountCount,
    unknownAccountCount,
    balanceByAccountId,
  };
  netWorthBreakdownCache = { accounts: state.accounts, transactions: state.transactions, value };
  return value;
}
