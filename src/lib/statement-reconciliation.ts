import { isStatementCaptureSource, statementRowKey } from '@/lib/dedupe';
import type { Account, Transaction } from '@/lib/types';

type Claim = NonNullable<Transaction['statementOccurrences']>[number];
export type StatementGroup = 'check' | 'matched' | 'imported';
export type StatementIssue = 'shared' | 'money' | 'account' | 'incomplete' | 'date';

export interface StatementComparison {
  transaction: Transaction;
  account?: Account;
  issue?: StatementIssue;
  /** A retained statement observation, never a reconstructed or guessed value. */
  comparison?: Required<Pick<Claim, 'date' | 'type' | 'amountFils'>>;
}

function validCalendarDate(value?: string): boolean {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const hasFacts = (claim: Claim): claim is Claim & NonNullable<StatementComparison['comparison']> =>
  validCalendarDate(claim.date) &&
  Number.isSafeInteger(claim.amountFils) && claim.amountFils! > 0 &&
  (claim.type === 'expense' || claim.type === 'income');

/**
 * Compare only the statement occurrences actually attached by the importer.
 * A similar merchant, a similar amount or an observed date range cannot
 * attach another entry. Count one saved transaction once across all uploads.
 * A primary file row has no independent facts until another file links to it.
 */
export function compareStatements(
  transactions: readonly Transaction[],
  accounts: readonly Account[],
): Record<StatementGroup, StatementComparison[]> {
  const byAccount = new Map(accounts.map(account => [account.id, account]));
  const seen = new Map<string, StatementComparison>();
  const results: StatementComparison[] = [];

  for (const transaction of transactions) {
    const fromFile = isStatementCaptureSource(transaction.captureSource);
    const claims = transaction.statementOccurrences ?? [];
    if (!fromFile && !claims.length) continue;
    const item: StatementComparison = { transaction, account: byAccount.get(transaction.accountId) };
    results.push(item);
    // An upload's individual row can belong to only one saved transaction.
    // Two different offsets from a single upload are two transactions too.
    const files = new Set<string>();
    const register = (key: string, file: string) => {
      const prior = seen.get(key);
      if (prior) {
        prior.issue = 'shared';
        delete prior.comparison;
      }
      if (prior || files.has(file)) {
        item.issue = 'shared';
        delete item.comparison;
      }
      seen.set(key, item);
      files.add(file);
    };
    const primary = statementRowKey(transaction);
    if (primary) register(primary, transaction.statementImportId!);
    let incomplete = false;
    for (const claim of claims) {
      const key = statementRowKey({ captureSource: 'pdf', statementImportId: claim.importId, statementRowIndex: claim.rowIndex });
      if (key) register(key, claim.importId);
      if (!key || !hasFacts(claim)) {
        incomplete = true;
        continue;
      }
      const differentMoney = claim.type !== transaction.type || claim.amountFils !== transaction.amountFils;
      const differentDate = claim.date !== transaction.date;
      if (item.issue === 'shared' || item.issue === 'money') continue;
      if (differentMoney || differentDate) {
        item.issue = differentMoney ? 'money' : 'date';
        item.comparison = { date: claim.date, type: claim.type, amountFils: claim.amountFils };
      }
    }
    if (!item.account) item.issue ??= 'account';
    if (incomplete) item.issue ??= 'incomplete';
  }

  const groups: Record<StatementGroup, StatementComparison[]> = { check: [], matched: [], imported: [] };
  // A later row can reveal a reused reference on an earlier row. Classify
  // only once every reference has been checked.
  for (const item of results) {
    const group = item.issue ? 'check' : item.transaction.statementOccurrences?.length ? 'matched' : 'imported';
    groups[group].push(item);
  }
  for (const group of Object.values(groups)) {
    group.sort((a, b) => a.transaction.date < b.transaction.date ? 1 : a.transaction.date > b.transaction.date ? -1 : 0);
  }
  return groups;
}
