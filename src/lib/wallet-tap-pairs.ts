/**
 * One purchase, two alerts.
 *
 * An Android phone's own wallet (Google Wallet, Samsung Wallet) reports the
 * tap: "£4.50 at Tesco with Visa •••• 1234". The bank then reports the same
 * purchase in its own words, from its own app or by text, often under another
 * shop name ("TESCO STORES 3297", "SumUp *Cafe"). Both are right, and together
 * they would count the purchase twice.
 *
 * The rule approved for iPhone taps applies here too: the same card and the
 * same amount within two minutes are one purchase, whatever the shop is
 * called; up to ten minutes apart only when both name the same shop. When the
 * bank's alert prints no card digits and names another shop ("£4.50 to
 * SPOTIFY UK"), it may be a purchase of its own: within two minutes the person
 * is asked. The bank's alert is the fuller record (the charged amount, the
 * account, the balance), so it stays and the tap steps aside, except that a
 * payment the person has edited or confirmed keeps their words. One tap can be
 * told once by the bank's app and once by its text.
 *
 * Two different taps are never taken for each other. The wallet may post its
 * notice again: at the same shop and price within 20 seconds it is one tap. Up
 * to two minutes later it can be that notice once more or a second ticket, so
 * the person is asked (notice-copies.ts). When the bank tells of both they are
 * two payments, and an open question about the second one closes by itself.
 *
 * Runs in memory before the import plan, on rows already read. A ledger and a
 * scan without wallet alerts never get past the first line.
 */
import { isSamePaymentReview, isUniversalReviewAlert, type ReviewEntry } from '@/lib/alert-review-tray';
import { canonicalCaptureSourceKey, noticeAppOf } from '@/lib/capture-source-identity';
import { announcedAmount, isStatementCaptureSource, mergeCaptureInstrument, SAME_TAP_MS, tapOf, validAbsorbedSourceKeys } from '@/lib/dedupe';
import { WALLET_TAP_APPS } from '@/lib/finance-app-identity';
import { originalMoneyOf, type OriginalMoney } from '@/lib/fx';
import { applyHealPatch } from '@/lib/heal';
import type { ImportPlan, ScannedSms } from '@/lib/import-plan';
import { UNASSIGNED_TRANSACTION_ACCOUNT_ID } from '@/lib/ledger';
import { migrateLegacyLedgerMoney } from '@/lib/ledger-money';
import { STRUCTURAL_TITLES } from '@/lib/sms-parser';
import type { AppState, Transaction, TxHealUpdate } from '@/lib/types';

/** Same card, same amount: one purchase, whatever the shop is called. Without the card's digits another shop's name is a question. */
export const WALLET_TAP_PAIR_MS = 2 * 60_000;
/** A bank's text can lag the tap; past two minutes both must name the same shop. */
export const WALLET_TAP_NAMED_PAIR_MS = 10 * 60_000;
/** A tap abroad is priced at the day's rate until the bank states its own; card rates and fees stay within this. */
const CONVERTED_TOLERANCE = 0.05;

interface Alert {
  /** For a bank row that has found its tap, the time of that tap. */
  at: number;
  type: Transaction['type'];
  /** Null while the ledger has no currency of its own yet. */
  currency: string | null;
  amountFils: number;
  original: OriginalMoney | null;
  /** The ledger figure is the app's own conversion, not the bank's. */
  converted: boolean;
  last4: string;
  /** The digits are an account's: they say nothing about which card was tapped. */
  account: boolean;
  shop: string;
  /** A notice, not a text. */
  push: boolean;
  /** Read in this scan, already in the ledger, or an open question about a second tap: one of the three. */
  row?: ScannedSms;
  stored?: Transaction;
  question?: ReviewEntry;
}

export interface WalletTapPairs {
  /** What the import should read: explained taps are gone, and their bank alert remembers the tap. */
  rows: ScannedSms[];
  /** The ledger as the plan should see it: `patches` are in it, and the tap rows a bank alert is about to replace are not. */
  ledger: Transaction[];
  /**
   * Stored bank rows that from now on also stand for a tap, and tap rows the person has edited or confirmed: those stay,
   * and take over the identity of their bank alert.
   */
  patches: TxHealUpdate[];
  /** Taps this scan read the bank's alerts of. Once one is in the ledger the tap's own row leaves, and a question about the tap closes. */
  told: { walletTapTs: number; alerts: ScannedSms[]; id?: string; question?: ReviewEntry }[];
}

const isConverted = (row: Pick<Transaction, 'fxSource'>): boolean => row.fxSource === 'reference' || row.fxSource === 'fallback';
const fromScan = (row: ScannedSms): Alert => ({
  at: row.smsTs!, type: row.type, currency: row.currency, amountFils: row.amountFils, original: originalMoneyOf(row),
  converted: isConverted(row), last4: row.card?.last4 ?? '', account: row.card?.kind === 'account', shop: row.merchant,
  push: row.channel === 'push', row,
});
const fromLedger = (currency: string | null) => (stored: Transaction): Alert => ({
  at: stored.ts!, type: stored.type, currency, amountFils: announcedAmount(stored),
  original: originalMoneyOf(stored), converted: isConverted(stored),
  last4: stored.captureInstrument?.last4 ?? '', account: stored.captureInstrument?.kind === 'account', shop: stored.title,
  push: stored.viaPush === true, stored,
});
/** What the bank says it charged. Its own "€20.00" is no charge yet. */
const chargeOf = (alert: Pick<Transaction, 'amountFils' | 'originalAmountMinor' | 'originalCurrency' | 'originalMinorUnits' |
  'originalExponent' | 'fxRate' | 'fxRateDate' | 'fxSource'>): TxHealUpdate['charge'] => (isConverted(alert) ? undefined : {
  amountFils: alert.amountFils, originalAmountMinor: alert.originalAmountMinor, originalCurrency: alert.originalCurrency,
  originalMinorUnits: alert.originalMinorUnits, originalExponent: alert.originalExponent,
  fxRate: alert.fxRate, fxRateDate: alert.fxRateDate, fxSource: alert.fxSource,
});

const sameOriginal = (a: OriginalMoney, b: OriginalMoney): boolean => a.currency === b.currency &&
  a.minorUnits * 10 ** b.exponent === b.minorUnits * 10 ** a.exponent;
/** Digits both alerts print. A three-digit tail is the end of the four-digit one. */
const sameCard = (a: Alert, b: Alert): boolean => !!a.last4 && !!b.last4 && (a.last4.endsWith(b.last4) || b.last4.endsWith(a.last4));
const sameMoney = (a: Alert, b: Alert, apart: number): boolean => {
  if (a.original && b.original) return sameOriginal(a.original, b.original);
  if (a.amountFils === b.amountFils) return true;
  // "€20.00 at Louvre" on a sterling ledger is an estimate; the bank's "£17.32" is the charge. Two minutes, 5 %, and the
  // same card or, for a bank app that prints no digits, the same shop.
  const estimate = a.original && a.converted ? a : b.original && b.converted ? b : null;
  return !!estimate && apart <= WALLET_TAP_PAIR_MS && (sameCard(a, b) || sameShop(a.shop, b.shop)) &&
    Math.abs(a.amountFils - b.amountFils) <= estimate.amountFils * CONVERTED_TOLERANCE;
};

/** Words that open a shop's name on a card line without naming it. */
const NOT_A_SHOP = /^(?:the|at|sq|sumup|zettle|izettle|paypal|stripe|toast|tst|www|pos|card|purchase|payment|shop|store|chez|le|la|el|il|der|die|das)$/;
const shopWords = (shop: string): string[] => (STRUCTURAL_TITLES.has(shop) ? [] : shop.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 2 && !/^\d+$/.test(word) && !NOT_A_SHOP.test(word)));
const alike = (a: string, b: string): boolean => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));
/** Both name who was paid, and it is the same shop: "Tesco" and "TESCO STORES 3297", "Blue Bottle" and "SQ *BLUE BOTTLE COF". */
export const sameShop = (a: string, b: string): boolean => {
  const first = shopWords(a); const second = shopWords(b);
  return first.length > 0 && second.length > 0 &&
    (second.some((word) => alike(word, first[0])) || first.some((word) => alike(word, second[0])));
};
/** Both name who was paid, and it is not the same shop. */
export const otherShop = (a: string, b: string): boolean => shopWords(a).length > 0 && shopWords(b).length > 0 && !sameShop(a, b);

/** Whether the two alerts can describe one purchase, and how far apart they are. When not `sure`, only the person can say. */
const onePurchase = (tap: Alert, bank: Alert): { apart: number; sure: boolean } | null => {
  const apart = Math.abs(tap.at - bank.at);
  if (apart > WALLET_TAP_NAMED_PAIR_MS || tap.type !== bank.type || tap.currency !== bank.currency || !sameMoney(tap, bank, apart)) return null;
  if (tap.last4 && bank.last4 && !tap.account && !bank.account && !sameCard(tap, bank)) return null;
  if (sameShop(tap.shop, bank.shop)) return { apart, sure: true };
  if (apart > WALLET_TAP_PAIR_MS) return null;
  // "Costa" with Visa 1234, and "£4.50 to SPOTIFY UK" from an account: the same price is all they share.
  return { apart, sure: sameCard(tap, bank) || !otherShop(tap.shop, bank.shop) };
};

const isBankAlert = (row: ScannedSms): boolean => row.kind === 'transaction' && !row.walletTap && !row.transferHint &&
  Number.isFinite(row.smsTs) && !isStatementCaptureSource(row.captureSource);
const captureKey = (row: ScannedSms): string | undefined => (row.sourceEventId
  ? canonicalCaptureSourceKey(`h${row.sourceEventId}`, row.smsTs) : `s${row.smsTs}-${row.amountFils}`);
const isStoredBankAlert = (row: Transaction): boolean => row.source === 'sms' && !row.walletTap && !row.isTransfer &&
  Number.isFinite(row.ts) && !isStatementCaptureSource(row.captureSource);

/** A question about a tap. Confirmed, it still is one that looks for its bank alert. */
export const isWalletTapReview = (item: ReviewEntry): boolean =>
  item.channel === 'push' && item.sourcePackage !== undefined && WALLET_TAP_APPS.has(item.sourcePackage);
/** The wallet's package, for the question about a tap: a scan keeps only its name. */
export const walletPackageOf = (row: Pick<ScannedSms, 'walletTap' | 'sender'>): string | undefined =>
  row.walletTap ? [...WALLET_TAP_APPS].find(([, name]) => name === row.sender)?.[0] : undefined;

type Ledger = Pick<AppState, 'transactions' | 'ledgerMoney' | 'marketId' | 'reviewTray'>;
const slotOf = (at: number): number => Math.floor(at / WALLET_TAP_NAMED_PAIR_MS);

/** Open questions about a tap beside another tap. One beside "Lunch 1.75", typed in, is about something else and is left alone. */
const askedTaps = ({ transactions, reviewTray }: Ledger): Alert[] => (reviewTray?.pending ?? []).flatMap((question) => {
  if (!isSamePaymentReview(question) || !isWalletTapReview(question) || !isUniversalReviewAlert(question)) return [];
  const { amount: { value: money }, direction, instrument: { value: card }, merchant } = question.event;
  const pointed = transactions.find((row) => row.id === question.walletTransactionId || row.smsKey === question.walletTransactionId);
  return !money || (pointed && !tapOf(pointed)) ? [] : [{ at: question.observedAt, type: direction === 'credit' ? 'income' : 'expense',
    currency: money.currency, amountFils: Number(money.minorUnits), original: null, converted: false,
    last4: card?.last4 ?? '', account: card?.kind === 'account', shop: merchant.value ?? '', push: true, question }];
});

/** A tap at the shop of an earlier one. A bank's row does not keep the wallet's name for it, and a title the person typed is none. */
const sameTill = (first: Alert, tap: Alert): boolean =>
  first.stored?.walletTapTs !== undefined || first.stored?.titleEdited === true || !otherShop(first.shop, tap.shop);
/** The bank's app and its text about one purchase: one name of the shop. A row the person edited may have the wallet's instead. */
const toldTwice = (first: Alert, bank: Alert): boolean =>
  !bank.stored && first.push !== bank.push && (first.stored?.userEdited === true || !otherShop(first.shop, bank.shop));

/** Nearest first, one tap to one bank alert of each kind. Null when there is nothing to pair. */
export function pairWalletTaps(parsed: ScannedSms[], state: Ledger): WalletTapPairs | null {
  const read = parsed.filter((row) => row.walletTap && row.kind === 'transaction' && Number.isFinite(row.smsTs)).map(fromScan);
  if (!read.length && !parsed.some(isBankAlert)) return null;
  const { transactions } = state;
  const waiting = transactions.filter((row) => row.walletTap && row.source === 'sms' && Number.isFinite(row.ts));
  const asked = askedTaps(state);
  if (!read.length && !waiting.length && !asked.length) return null;
  const inLedger = fromLedger(migrateLegacyLedgerMoney(state)?.currency ?? null);
  const oldTaps = waiting.map(inLedger);
  // Only what lies near a tap in time is compared, however long the inbox or the ledger is.
  const near = new Set<number>();
  for (const { at } of [...read, ...oldTaps, ...asked]) for (const step of [-1, 0, 1]) near.add(slotOf(at) + step);
  const oldBanks = transactions.filter((row) => isStoredBankAlert(row) && near.has(slotOf(row.ts!))).map(inLedger);
  const paired = oldBanks.flatMap((bank) => (bank.stored!.walletTapTs === undefined ? [] : [{ ...bank, at: bank.stored!.walletTapTs }]));
  // An inbox is read again and again: a text already in the ledger is that row, not a second alert.
  const known = new Set(oldBanks.map((bank) => bank.stored!.smsKey));
  for (const { absorbedSmsKeys } of transactions) if (absorbedSmsKeys) for (const key of validAbsorbedSourceKeys(absorbedSmsKeys)) known.add(key);
  const newBanks = parsed.filter((row) => isBankAlert(row) && near.has(slotOf(row.smsTs!)) && !known.has(captureKey(row))).map(fromScan);

  // The wallet posts its notice again, or the phone hands over one that is still on screen: the same tap.
  const dropped = new Set<ScannedSms>(); const newTaps: Alert[] = [];
  const earlier = [...paired, ...oldTaps, ...asked];
  for (const tap of read.sort((a, b) => a.at - b.at)) {
    const again = (other: Alert): boolean => Math.abs(tap.at - other.at) <= SAME_TAP_MS && onePurchase(tap, other) !== null &&
      (tap.shop === other.shop || sameShop(tap.shop, other.shop) || other.stored?.walletTapTs !== undefined);
    if (earlier.some(again) || newTaps.some(again)) dropped.add(tap.row!); else newTaps.push(tap);
  }
  // A second tap at the same shop and price takes what the first one leaves: one bank alert says nothing of two taps.
  const taps = [...earlier, ...newTaps].sort((a, b) => a.at - b.at); const turn = new Map<Alert, number>();
  taps.forEach((tap, i) => {
    let first = i - 1;
    while (first >= 0 && tap.at - taps[first].at <= WALLET_TAP_PAIR_MS &&
      !(onePurchase(tap, taps[first]) && sameTill(taps[first], tap))) first -= 1;
    turn.set(tap, first >= 0 && tap.at - taps[first].at <= WALLET_TAP_PAIR_MS ? turn.get(taps[first])! + 1 : 0);
  });

  const pairs: { tap: Alert; bank: Alert; apart: number }[] = [];
  const offer = (taps: Alert[], banks: Alert[]): void => {
    const slots = new Map<number, Alert[]>();
    for (const bank of banks) { const slot = slotOf(bank.at); slots.set(slot, [...(slots.get(slot) ?? []), bank]); }
    for (const tap of taps) for (const step of [-1, 0, 1]) for (const bank of slots.get(slotOf(tap.at) + step) ?? []) {
      const one = onePurchase(tap, bank);
      if (one?.sure) pairs.push({ tap, bank, apart: one.apart });
    }
  };
  offer(taps.filter((tap) => !tap.question || turn.get(tap)! > 0), newBanks);
  offer(newTaps, oldBanks.filter((bank) => bank.stored!.walletTapTs === undefined));
  pairs.sort((a, b) => turn.get(a.tap)! - turn.get(b.tap)! || a.apart - b.apart);

  const taken = new Set<Alert>(); const found = new Map<Alert, Alert[]>(paired.map((bank) => [bank, [bank]]));
  for (const { tap, bank } of pairs) {
    const own = found.get(tap) ?? [];
    if (taken.has(bank) || own.some((first) => !toldTwice(first, bank))) continue;
    taken.add(bank); found.set(tap, [...own, bank]);
  }
  const claims = new Map<ScannedSms, number>(); const leaving = new Set<string>();
  const result: WalletTapPairs = { rows: parsed, ledger: transactions, patches: [], told: [] };
  for (const [{ at: walletTapTs, row, stored, question }, banks] of found) {
    if (stored && !stored.walletTap) {
      // A bank row that has its tap needs nothing. The bank's text beside the app's notice is of that tap too, or a text read
      // late would take the row of the next "TfL £1.75", and that one's own text would find none.
      if (stored.viaPush) for (const bank of banks) if (bank.row) claims.set(bank.row, walletTapTs);
      continue;
    }
    if (row) dropped.add(row);
    const bound = banks.find((bank) => bank.stored);
    if (bound) result.patches.push({ id: bound.stored!.id, walletTapTs });
    // The text is the fuller of the two, and the one an inbox shows again.
    const alerts = banks.flatMap((bank) => bank.row ?? []).sort((a, b) => Number(a.channel === 'push') - Number(b.channel === 'push'));
    if (stored && (stored.userEdited || stored.transferDecision || stored.absorbedSmsKeys)) {
      const [alert, ...more] = alerts;
      for (const one of alerts) dropped.add(one);
      result.patches.push({ id: stored.id, walletTapTs, ts: alert.smsTs, smsKey: captureKey(alert), viaPush: alert.channel === 'push',
        ...(alert.channel === 'push' ? { noticeApp: noticeAppOf(alert) } : {}), charge: chargeOf(alert), ...(alert.authorised ? { unbooked: true } : {}),
        // Delivered once more, a notice is known by its time, amount and digits: the bank's account, not the wallet's card.
        ...(alert.card ? { captureInstrument: mergeCaptureInstrument({ last4: alert.card.last4, kind: alert.card.kind }, stored.captureInstrument) } : {}),
        ...(more.length ? { absorbedSmsKeys: more.flatMap((other) => captureKey(other) ?? []) } : {}) });
      continue;
    }
    for (const alert of alerts) claims.set(alert, walletTapTs);
    if (stored) leaving.add(stored.id);
    if (alerts.length && !bound) result.told.push({ walletTapTs, alerts, ...(stored ? { id: stored.id } : {}), ...(question ? { question } : {}) });
  }
  if (!dropped.size && !claims.size) return null;
  // The bank tells of the first tap a second after the next one: its row comes first, for that next tap is asked about beside it.
  const next = new Set(newTaps.flatMap((tap) => (turn.get(tap)! > 0 ? [tap.row] : [])));
  result.rows = [...parsed.filter((row) => !next.has(row)), ...parsed.filter((row) => next.has(row))].filter((row) => !dropped.has(row))
    .map((row) => (claims.has(row) ? { ...row, walletTapTs: claims.get(row) } : row));
  if (leaving.size || result.patches.length) {
    const patches = new Map(result.patches.map((patch) => [patch.id, patch]));
    result.ledger = transactions.filter((row) => !leaving.has(row.id)).map((row) => (patches.has(row.id) ? applyHealPatch(row, patches.get(row.id)!) : row));
  }
  return result;
}

/**
 * The other alert of a purchase the person has just confirmed in Review: the
 * tap beside a bank's alert, or the bank's row beside a tap. The nearest one
 * that is surely the same purchase, otherwise the nearest that may be.
 */
export function otherAlertOf({ transactions }: Pick<Ledger, 'transactions'>, confirmed: Transaction): { row: Transaction; sure: boolean } | null {
  const isTap = confirmed.walletTap === true;
  if (!Number.isFinite(confirmed.ts) || !(isTap ? confirmed.source === 'sms' : isStoredBankAlert(confirmed))) return null;
  const inLedger = fromLedger(null); const alert = inLedger(confirmed);
  let other: { row: Transaction; sure: boolean; apart: number } | null = null;
  for (const row of transactions) {
    if (!(Math.abs((row.ts ?? NaN) - confirmed.ts!) <= WALLET_TAP_NAMED_PAIR_MS) ||
      !(isTap ? isStoredBankAlert(row) && row.walletTapTs === undefined : row.walletTap && row.source === 'sms')) continue;
    const one = isTap ? onePurchase(alert, inLedger(row)) : onePurchase(inLedger(row), alert);
    if (one && (!other || (one.sure === other.sure ? one.apart < other.apart : one.sure))) other = { row, ...one };
  }
  return other;
}

/**
 * A purchase confirmed in Review that surely has its other alert in the ledger
 * is one row with it, exactly as if both had been read by themselves: the
 * bank's identity, amount and account, under the words of the person. `row` is
 * the one that stays and `ledger` all the others.
 */
export function settleConfirmedAlert(state: Pick<Ledger, 'transactions'>, confirmed: Transaction): { row: Transaction; ledger: Transaction[] } {
  const other = otherAlertOf(state, confirmed);
  if (!other?.sure) return { row: confirmed, ledger: state.transactions };
  const { row } = other;
  const ledger = state.transactions.filter(({ id }) => id !== row.id);
  const theirs = row.userEdited || row.transferDecision;
  if (!confirmed.walletTap && !theirs && !row.absorbedSmsKeys) return { row: { ...confirmed, walletTapTs: row.ts }, ledger };
  // The mark "check" and its learned format are settled by the answer, as by "Looks right".
  const { bestEffort: _checked, learnedFormatId: _settled, ...rest } = row;
  const kept: Transaction = { ...rest, ...(confirmed.separatePayment ? { separatePayment: true } : {}),
    ...(row.accountId === UNASSIGNED_TRANSACTION_ACCOUNT_ID ? { accountId: confirmed.accountId } : {}) };
  if (!confirmed.walletTap) {
    return { row: applyHealPatch(kept, { id: row.id, walletTapTs: row.ts, ts: confirmed.ts, smsKey: confirmed.smsKey,
      viaPush: confirmed.viaPush === true, charge: chargeOf(confirmed) }), ledger };
  }
  return { row: { ...kept, walletTapTs: confirmed.ts,
    ...(theirs ? {} : { title: confirmed.title, category: confirmed.category, userEdited: true, titleEdited: true }) }, ledger };
}

/** Adds the outcome to the plan: which stored rows leave, stay with a new identity, or now stand for a tap, and which questions close. */
export function settleWalletTaps(plan: ImportPlan, pairs: WalletTapPairs, state: Ledger): ImportPlan {
  const money = migrateLegacyLedgerMoney(state) ?? undefined;
  const inLedger = fromLedger(money?.currency ?? null);
  const updates = [...(plan.batch.updates ?? [])];
  // The store applies one patch per row, the last that is more than a claim, so a row the plan improves as well gets both. The plan's own is the later one.
  const claimOnly = (existing: TxHealUpdate): boolean => !existing.remove && Object.keys(existing).every((key) => key === 'id' || key === 'absorbedSmsKeys' || key === 'statementOccurrences');
  const patch = (update: TxHealUpdate): void => {
    const own = updates.flatMap((existing, index) => (existing.id === update.id ? [index] : []));
    const at = own.filter((index) => !claimOnly(updates[index])).pop() ?? own[0] ?? -1;
    const absorbedSmsKeys = [...(update.absorbedSmsKeys ?? []), ...(updates[at]?.absorbedSmsKeys ?? [])];
    if (at < 0) updates.push(update);
    else if (!updates[at].remove) updates[at] = { ...update, ...updates[at], ...(absorbedSmsKeys.length ? { absorbedSmsKeys } : {}) };
  };
  pairs.patches.forEach(patch);
  const spoken = new Set(pairs.patches.map(({ id }) => id));
  const transactions = [...plan.batch.transactions];
  const questions = [...(plan.walletNearMatches ?? [])];
  const settled = [...(plan.batch.settledReviews ?? [])];
  for (const { id, walletTapTs, alerts, question } of pairs.told) {
    const keys = new Set(alerts.map(captureKey));
    const isTold = (row: Omit<Transaction, 'id'>): boolean =>
      alerts.some((alert) => onePurchase(fromScan(alert), inLedger({ ...row, id: '' }))?.sure);
    const asked = questions.findIndex((match) => keys.has(match.transaction.smsKey));
    // The bank's app says "Coffee" and its text, in the same scan, "SUMUP *CB 0118": one is the row now, the other is asked about beside it.
    const beside = asked < 0 ? -1 : transactions.findIndex((row) => row.smsKey === questions[asked].walletTransactionId);
    if (beside >= 0) {
      const row = transactions[beside];
      if (row.walletTapTs === undefined && isTold(row)) transactions[beside] = { ...row, walletTapTs };
    // "Lunch 4.50" was typed in beside the tap. The bank's alert is about the tap, so there is nothing new to ask.
    } else if (asked >= 0 && id) transactions.push(...questions.splice(asked, 1).map((match) => match.transaction));
    else if (asked >= 0) continue;
    // Usually the bank's alert is a new row. It may also be the bank's second alert about a row that is already
    // there. And if the person deleted the bank's row before, it does not come back: then the tap is all there is.
    // A text that came first may have made the row: it has the tap already (import-plan.ts).
    else if (!transactions.some((row) => keys.has(row.smsKey) || row.walletTapTs === walletTapTs) && !updates.some((update) => update.walletTapTs === walletTapTs)) {
      const twin = pairs.ledger.find((row) => isStoredBankAlert(row) && row.walletTapTs === undefined && !spoken.has(row.id) && isTold(row));
      if (!twin) continue;
      spoken.add(twin.id); patch({ id: twin.id, walletTapTs });
    }
    if (id) patch({ id, remove: true });
    if (question) settled.push(canonicalCaptureSourceKey(question.sourceKey, question.observedAt));
  }
  // Counted like the plan's own patches: a scan that only teaches a row its tap is saved as well.
  return { ...plan, txCount: plan.txCount + transactions.length - plan.batch.transactions.length, walletNearMatches: questions,
    healedCount: plan.healedCount + updates.length - (plan.batch.updates?.length ?? 0),
    batch: { ...plan.batch, transactions, updates, ...(settled.length ? { settledReviews: [...new Set(settled)] } : {}),
      ...(updates.length ? { importMoney: plan.batch.importMoney ?? money } : {}) } };
}
