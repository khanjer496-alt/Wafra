import { CARD_PAYMENT_PAIR_MS, SAME_EVENT_MS, sameOrAdjacentDate } from '@/lib/dedupe';
import { daysBetweenISO, toISODate } from '@/lib/format';
import type { ImportPlan, ScannedSms } from '@/lib/import-plan';
import type { IosRepaymentEvidence } from '@/lib/ios-repayment-evidence';
import { isLedgerMoneySpec, ledgerMoneyMatchesCurrentMetadata } from '@/lib/ledger-money';
import { bankIdentityForName } from '@/lib/markets';
import type { Account, AppState, Transaction } from '@/lib/types';

export type NotificationRepayment = IosRepaymentEvidence & {
  id: string;
  observedAt: number;
  date: string;
  currency: string;
  amountFils: number;
};

type Row = Omit<Transaction, 'id'> & { id?: string };
type Match = { card: Account; bank?: Account };
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

/**
 * Match the two roles independently. A funding-bank notification cannot
 * identify a credit-card issuer. Count archived and unnamed ties before
 * checking eligibility, so hiding an account cannot create a false match.
 */
export function resolveRepaymentAccounts(payment: IosRepaymentEvidence, accounts: readonly Account[]): Match | null {
  const find = (kind: 'card' | 'bank', last4: string, name?: string) => {
    const identity = bankIdentityForName(name);
    if (!/^\d{4}$/.test(last4) || (name && !identity)) return;
    const matches = accounts.filter(account => {
      if (account.last4 !== last4 || account.kind !== kind) return false;
      if (kind === 'card' && account.cardType === 'debit') return false;
      const own = bankIdentityForName(account.bankName);
      return !identity || !own || identity === own;
    });
    const account = matches[0];
    if (matches.length !== 1 || account.archived || !account.id || /^\d+$/.test(account.id) ||
        (identity && !bankIdentityForName(account.bankName))) return;
    return account;
  };
  const card = find('card', payment.cardLast4, payment.issuer);
  if (!card || card.cardType !== 'credit' || (payment.side === 'receipt' && !payment.issuer)) return null;
  if (!payment.fundingLast4) return payment.side === 'receipt' ? { card } : null;
  const bank = find('bank', payment.fundingLast4, payment.fundingBank);
  if (!bank || bank.cardType || bank.id === card.id || (payment.side === 'debit' && !payment.fundingBank)) return null;
  return { card, bank };
}

const stamp = (row: Row) => row.textClock ?? row.ts;
const near = (a: number | undefined, b: number) =>
  a !== undefined && Number.isSafeInteger(a) && Math.abs(a - b) <= CARD_PAYMENT_PAIR_MS;

/**
 * A delayed Message can miss the planner's normal time window. Withhold
 * plausible repeats until the user can distinguish them. Only a matching
 * reference from the same bank side can extend the automatic match.
 */
export function createRepaymentMessageCheck(transactions: readonly Transaction[]) {
  let byCard: Map<string, Transaction[]> | undefined;
  return (sms: ScannedSms) => {
    if (sms.kind !== 'cardPayment' || !sms.cardPaymentSide || sms.card?.kind !== 'credit' ||
        !sms.date || !sms.smsTs || sms.channel === 'push') return false;
    if (!byCard) {
      byCard = new Map();
      for (const row of transactions) {
        if (!row.cardPaymentNotifications || !row.viaPush || row.smsKey || !row.captureInstrument) continue;
        const tail = row.captureInstrument.last4;
        const rows = byCard.get(tail) ?? [];
        rows.push(row);
        byCard.set(tail, rows);
      }
    }
    const issuer = bankIdentityForName(sms.bankHint);
    let matches = 0;
    let exact = 0;
    let uncertain = false;
    for (const row of byCard.get(sms.card.last4) ?? []) {
      const ids = row.cardPaymentNotifications!;
      const ref = sms.cardPaymentSide === 'debit' ? ids.debitRef : ids.receiptRef;
      const proved = !!ref && ref === sms.repaymentReference;
      if (issuer && row.captureInstrument?.bankIdentity && row.captureInstrument.bankIdentity !== issuer) continue;
      if (row.amountFils !== sms.amountFils && ids.amountFils !== sms.amountFils) {
        if (proved) return true;
        continue;
      }
      if (!sameOrAdjacentDate(row.date, sms.date)) {
        if (proved || Math.abs(daysBetweenISO(row.date, sms.date)) <= 3) return true;
        continue;
      }
      const gap = Math.abs((stamp(row) ?? NaN) - sms.smsTs);
      if (sms.repaymentFundingId && row.cashOutAccountId && sms.repaymentFundingId !== row.cashOutAccountId) {
        if (proved) return true;
        continue;
      }
      matches++;
      if (proved && gap <= 36 * 60 * 60 * 1000) exact++;
      const window = row.cardPaymentSide === sms.cardPaymentSide ? SAME_EVENT_MS : CARD_PAYMENT_PAIR_MS;
      if (!(gap <= window) || (ref && sms.repaymentReference && !proved)) uncertain = true;
    }
    return exact ? exact !== 1 : uncertain || matches > 1;
  };
}

function receipts(payment: NotificationRepayment): NonNullable<Transaction['cardPaymentNotifications']> {
  const { id, side, reference, amountFils } = payment;
  return side === 'debit'
    ? { amountFils, debit: id, ...(reference ? { debitRef: reference } : {}) }
    : { amountFils, receipt: id, ...(reference ? { receiptRef: reference } : {}) };
}

/**
 * Add only proven settlements to the ordinary import batch. The queued
 * alternative for every unmatched observation is a non-posting Review item.
 * Called after SMS planning, so both delivery orders see the same evidence.
 * The returned ids still require a durable transaction before native ACK.
 */
export function planNotificationRepayments(
  payments: readonly NotificationRepayment[], state: AppState, plan: ImportPlan,
): Set<string> {
  const accepted = new Set<string>();
  if (!payments.length || !state.hydrated) return accepted;
  const { batch } = plan;
  const money = state.ledgerMoney;
  if (!isLedgerMoneySpec(money) || !ledgerMoneyMatchesCurrentMetadata(money) ||
      (batch.importMoney && batch.importMoney.currency !== money.currency)) return accepted;

  const byAmount = new Map<number, Row[]>();
  const wanted = new Set(payments.map(payment => payment.amountFils));
  const references = new Map<string, Set<Row>>();
  const noteReference = (row: Row, ref?: string) => {
    if (!ref) return;
    const hits = references.get(ref) ?? new Set<Row>();
    hits.add(row);
    references.set(ref, hits);
  };
  const add = (row: Row) => {
    const ids = row.cardPaymentNotifications;
    if (!(row.isTransfer || row.cardPaymentSide || ids || row.transferEvidence?.counterparty)) return;
    noteReference(row, ids?.debitRef);
    noteReference(row, ids?.receiptRef);
    for (const amount of new Set([row.amountFils, ids?.amountFils])) {
      if (amount === undefined || !wanted.has(amount)) continue;
      const bucket = byAmount.get(amount) ?? [];
      bucket.push(row);
      byAmount.set(amount, bucket);
    }
  };
  for (const row of state.transactions) add(row);
  for (const row of batch.transactions) add(row);
  const touched = new Set(batch.updates?.map(update => update.id));
  // Work on copies of matched existing rows. Multiple observations in this
  // page append to the same patch and never mutate the live ledger.
  const changes = new Map<string, Row>();
  const ordered = [...payments].sort((a, b) =>
    Number(a.side === 'receipt') - Number(b.side === 'receipt') || a.observedAt - b.observedAt);
  for (const payment of ordered) {
    const { id, currency, amountFils, date, observedAt, side, reference } = payment;
    if (!UUID.test(id) || accepted.has(id) || currency !== money.currency ||
        !Number.isSafeInteger(amountFils) || amountFils <= 0 || !Number.isSafeInteger(observedAt) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > toISODate(new Date(observedAt + 86400000))) continue;
    const resolved = resolveRepaymentAccounts(payment, state.accounts);
    if (!resolved) continue;
    const { card, bank } = resolved;
    const eventTime = payment.eventTs ?? observedAt;
    // An identical bank reference with a changed amount is a conflict,
    // even if the amount bucket itself would look empty.
    if (reference && [...references.get(reference) ?? []].some(row => row.accountId === card.id &&
        (row.amountFils !== amountFils || row.cardPaymentNotifications?.amountFils !== amountFils))) continue;
    const rows = (byAmount.get(amountFils) ?? []).map(row => row.id ? changes.get(row.id) ?? row : row);
    // A legacy bank-side debit already moves cash. Never add another cash
    // movement or replace its funding account using a coincidental amount.
    if (rows.some(row => {
      if (row.accountId === card.id || Math.abs(daysBetweenISO(row.date, date)) > 3 ||
          !state.accounts.some(account => account.kind === 'bank' && account.id === row.accountId)) return false;
      const target = row.transferEvidence?.counterparty ??
        (row.captureInstrument?.kind === 'credit' ? row.captureInstrument : undefined);
      return target ? (target.kind === 'credit' || target.kind === 'unknown') && target.last4 === payment.cardLast4
        : row.cardPaymentSide === 'debit';
    })) continue;
    const candidates = rows.filter(row => {
        if (row.accountId !== card.id) return false;
        const ids = row.cardPaymentNotifications;
        if (reference && (ids?.debitRef === reference || ids?.receiptRef === reference)) return true;
        // Two distinct references on the same bank side and separate clocks
        // can prove two equal instalments. Never compare unrelated bank refs.
        const sameSideRef = side === 'debit' ? ids?.debitRef : ids?.receiptRef;
        if (reference && sameSideRef && !row.userEdited && !row.reviewConfirmed &&
            (side === 'receipt' || row.cashOutAccountId === bank?.id) &&
            Math.abs((stamp(row) ?? eventTime) - eventTime) > SAME_EVENT_MS) return false;
        // Do not use an amount and date to join rows. They are grounds to
        // withhold a potentially repeated payment when no stronger proof exists.
        const lag = Math.abs(daysBetweenISO(row.date, date));
        return sameOrAdjacentDate(row.date, date) || near(stamp(row), eventTime) ||
          (row.source === 'manual' && lag <= 7) ||
          (row.cardPaymentSide && row.cardPaymentSide !== side && lag <= 3);
      });
    const exact = reference ? candidates.filter(row => row.cardPaymentNotifications?.debitRef === reference ||
      row.cardPaymentNotifications?.receiptRef === reference) : [];
    if (exact.length > 1 || (!exact.length && candidates.length > 1)) continue;
    const prior = exact[0] ?? candidates[0];
    if (prior) {
      const ids = prior.cardPaymentNotifications;
      if (prior.userEdited || prior.reviewConfirmed || prior.transferDecision || prior.bestEffort ||
          prior.source !== 'sms' || !prior.isTransfer || prior.type !== 'income' || !prior.cardPaymentSide ||
          prior.originalCurrency || prior.fxSource || prior.captureSource === 'pdf' || prior.captureSource === 'csv' ||
          (prior.id && touched.has(prior.id)) ||
          (prior.captureInstrument && prior.captureInstrument.last4 !== payment.cardLast4) ||
          (bank && prior.cashOutAccountId && prior.cashOutAccountId !== bank.id)) continue;
      const sameRef = reference && (ids?.debitRef === reference || ids?.receiptRef === reference);
      const otherRef = side === 'debit' ? ids?.receiptRef : ids?.debitRef;
      // A fresh UUID on the same side might be a real second payment.
      // Keep it in Review. A reference conflict cannot bind two banks.
      if (ids?.[side] || (reference && otherRef && !sameRef)) continue;
      // A bank can reuse a reference in a later cycle. Even a reference
      // match is confined to a plausible debit-to-receipt interval.
      const lag = side === 'receipt' ? daysBetweenISO(prior.date, date) : daysBetweenISO(date, prior.date);
      if (sameRef ? lag < -1 || lag > 3 || !Number.isFinite(lag)
        : !near(stamp(prior), eventTime) || !sameOrAdjacentDate(prior.date, date)) continue;
      // Without a receipt on the other side, only an existing, close SMS
      // observation of the very same leg can account for this notification.
      if (prior.cardPaymentSide === side && !sameRef &&
          (prior.viaPush || Math.abs(stamp(prior)! - eventTime) > SAME_EVENT_MS)) continue;
      const next = prior.id ? { ...prior } : prior;
      next.cardPaymentNotifications = { ...ids, ...receipts(payment) };
      noteReference(next, reference);
      if (bank && (side === 'debit' || !next.cashOutAccountId)) {
        next.cashOutAccountId = bank.id;
        next.cashOutDate = date;
        if (side === 'debit') next.cashOutTs = next.cashOutTs ?? eventTime;
      }
      if (prior.id) changes.set(prior.id, next);
    } else {
      const issuer = bankIdentityForName(card.bankName);
      const row: Row = {
        accountId: card.id, type: 'income', isTransfer: true, amountFils, category: 'other',
        title: `Card •${payment.cardLast4} payment`, date, ts: observedAt, source: 'sms', viaPush: true,
        ...(payment.eventTs !== undefined ? { textClock: payment.eventTs } : {}),
        notificationObservationId: id, cardPaymentNotifications: receipts(payment),
        cardPaymentSide: side,
        captureInstrument: { kind: 'credit', last4: payment.cardLast4, ...(issuer ? { bankIdentity: issuer } : {}) },
        ...(bank ? { cashOutAccountId: bank.id, cashOutDate: date,
          ...(side === 'debit' ? { cashOutTs: eventTime } : {}) } : {}),
      };
      batch.transactions.push(row);
      add(row);
      plan.txCount++;
    }
    batch.importMoney = money;
    accepted.add(id);
  }
  for (const [id, row] of changes) {
    (batch.updates ??= []).push({ id, repaymentLink: {
      cardId: row.accountId, amountFils: row.amountFils, notifications: row.cardPaymentNotifications!,
      ...(row.cashOutAccountId ? { cashOutAccountId: row.cashOutAccountId, cashOutDate: row.cashOutDate, cashOutTs: row.cashOutTs } : {}),
    } });
    plan.healedCount++;
  }
  return accepted;
}

export function savedRepaymentIds(transactions: readonly Transaction[]): Set<string> {
  const saved = new Set<string>();
  for (const row of transactions) {
    if (row.cardPaymentNotifications?.debit) saved.add(row.cardPaymentNotifications.debit);
    if (row.cardPaymentNotifications?.receipt) saved.add(row.cardPaymentNotifications.receipt);
  }
  return saved;
}
