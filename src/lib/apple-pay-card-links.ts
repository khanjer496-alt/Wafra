import {
  isIosApplePayReview,
  isProtectedIosCaptureReview,
  isUniversalReviewAlert,
  pruneAlertReviewTray,
  resolveReviewAlert,
  REVIEW_ALERT_CAP,
  usableWalletCardName,
  type ReviewEntry,
  type UniversalReviewAlert,
} from '@/lib/alert-review-tray';
import { categorySupportsType } from '@/lib/categories';
import { APPLE_PAY_REVIEW_SOURCE_KEY, isApplePayWalletRow, saidAmount } from '@/lib/dedupe';
import { toISODate, transactionTime } from '@/lib/format';
import { issuerIdentityForName } from '@/lib/markets';
import { planReviewPromotion } from '@/lib/review-promotion';
import type { Account, AppState, ApplePayCardLink, CategoryId, Transaction } from '@/lib/types';
import { canonicalUniversalSourceKey } from '@/lib/universal-import';
import { suggestUniversalCategory } from '@/lib/universal-categorization';

/**
 * iPhone "Quiet" Apple Pay capture: a Wallet card the user has confirmed once
 * posts its later purchases on its own.
 *
 * The link is Wallet's sanitized "Card or Pass" name → the account the user
 * chose when confirming that card's first captured purchase. It lives only in
 * the encrypted on-device ledger (never in a backup file) and is never
 * logged. Everything here is conservative: an unlinked or ambiguous card, a
 * missing card name, a deleted or archived account, another currency, a full
 * Review lane, or any sign that the purchase might already be in the ledger
 * leaves the purchase in Review exactly as before.
 *
 * One case is settled without asking: a captured bank alert for the same
 * purchase is already in the ledger (on the account the card is linked to,
 * same amount, within two minutes, nothing else like it nearby). The tap is
 * then recorded as already counted and that row remembers the receipt, so no
 * second row is made and no second tap can ever be folded into the same
 * alert. "Same card" always means that linked account: Wallet gives a card
 * name, never the card's digits.
 */

export const MAX_APPLE_PAY_CARD_LINKS = 32;
/**
 * A tap and the bank's alert for it: the same account and amount this close
 * together are one purchase, whatever each of them calls the shop. The same
 * two minutes the import planner uses when the alert arrives second.
 */
const APPLE_PAY_PAIR_MS = 120_000;
/**
 * Bank SMS and bank-app notifications can lag a Wallet tap by minutes; the
 * same window the planner and Review use for a possible Apple Pay duplicate.
 * Inside it the same amount asks, whatever the merchant text says, unless it
 * is the one clean pair above (bankAlertOfTap).
 */
const APPLE_PAY_AUTO_POST_OVERLAP_MS = 10 * 60_000;
/**
 * A bank alert can also arrive hours or days late. Within this window the same
 * amount still asks unless the two merchant texts clearly name different
 * shops. A needless question is cheap; a double count is not.
 */
const APPLE_PAY_LATE_MATCH_MS = 3 * 24 * 60 * 60_000;

const ACCOUNT_ID_RE = /^[A-Za-z0-9_.:-]{1,128}$/;
/** Words that say nothing about which shop it was. */
const GENERIC_MERCHANT_WORDS = new Set([
  'card', 'cards', 'purchase', 'purchases', 'payment', 'payments', 'pay', 'apple', 'pos', 'debit', 'credit',
  'online', 'the', 'and', 'for', 'from', 'with', 'llc', 'ltd', 'inc', 'store', 'shop', 'uae', 'dxb', 'auh',
  'shj', 'dubai', 'riyadh', 'jeddah', 'transaction', 'spent', 'account',
]);

const merchantTokens = (value: string | null | undefined): string[] =>
  (value ?? '').normalize('NFKC').toLocaleLowerCase('en-US').replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ')
    .filter((token) => token.length >= 3 && !/^\d+$/.test(token) && !GENERIC_MERCHANT_WORDS.has(token));

/**
 * True only when both texts name a shop and they share nothing: no common
 * word or word prefix. Missing or generic text ("Card purchase") never
 * conflicts, so it always counts as a possible match.
 */
export function merchantsConflict(left: string | null | undefined, right: string | null | undefined): boolean {
  const a = merchantTokens(left);
  const b = merchantTokens(right);
  if (a.length === 0 || b.length === 0) return false;
  return !a.some((x) => b.some((y) => x.startsWith(y) || y.startsWith(x)));
}

/**
 * Whether a recorded purchase and a new one of the same amount may be the
 * same purchase: any merchant within ten minutes, or a merchant that does not
 * clearly differ within three days.
 */
export function mayBeSamePurchase(
  distanceMs: number,
  leftMerchant: string | null | undefined,
  rightMerchant: string | null | undefined,
): boolean {
  if (!Number.isFinite(distanceMs)) return false;
  const distance = Math.abs(distanceMs);
  if (distance <= APPLE_PAY_AUTO_POST_OVERLAP_MS) return true;
  return distance <= APPLE_PAY_LATE_MATCH_MS && !merchantsConflict(leftMerchant, rightMerchant);
}

/** Matching key: Wallet's own text, canonically composed. Case is kept. */
const cardKey = (cardOrPass: string): string => cardOrPass.normalize('NFC');

/** Drop malformed rows; one link per card (newest wins); bounded. */
export function normalizeApplePayCardLinks(value: unknown): ApplePayCardLink[] {
  if (!Array.isArray(value)) return [];
  const byCard = new Map<string, ApplePayCardLink>();
  for (const row of value) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const { cardOrPass, accountId, linkedAt, ambiguous } = row as Record<string, unknown>;
    if (!usableWalletCardName(cardOrPass) || typeof accountId !== 'string' || !ACCOUNT_ID_RE.test(accountId) ||
      typeof linkedAt !== 'number' || !Number.isSafeInteger(linkedAt) || linkedAt < 0) continue;
    const key = cardKey(cardOrPass);
    const prior = byCard.get(key);
    if (prior && prior.linkedAt > linkedAt) continue;
    byCard.delete(key);
    byCard.set(key, { cardOrPass, accountId, linkedAt, ...(ambiguous === true ? { ambiguous: true as const } : {}) });
  }
  return [...byCard.values()].sort((left, right) => left.linkedAt - right.linkedAt)
    .slice(-MAX_APPLE_PAY_CARD_LINKS);
}

/**
 * Remember one card's account. Wallet names are display names, so two cards
 * can share one ("Visa Debit"). A confirmation that would MOVE an existing
 * link to another account therefore marks the name ambiguous instead: its
 * purchases always ask in Review until the person forgets it. Invalid input
 * changes nothing.
 */
export function rememberApplePayCardLink(
  links: readonly ApplePayCardLink[] | undefined,
  cardOrPass: unknown,
  accountId: string,
  now: number,
): ApplePayCardLink[] {
  const current = normalizeApplePayCardLinks(links);
  if (!usableWalletCardName(cardOrPass) || !ACCOUNT_ID_RE.test(accountId) || !Number.isSafeInteger(now) || now < 0) {
    return current;
  }
  const key = cardKey(cardOrPass);
  const prior = current.find((link) => cardKey(link.cardOrPass) === key);
  const ambiguous = prior?.ambiguous === true || (!!prior && prior.accountId !== accountId);
  return normalizeApplePayCardLinks([
    ...current.filter((link) => cardKey(link.cardOrPass) !== key),
    { cardOrPass, accountId, linkedAt: Math.max(now, ...current.map((link) => link.linkedAt)),
      ...(ambiguous ? { ambiguous: true as const } : {}) },
  ]);
}

/**
 * The links that can still be used: their account exists and is not hidden.
 * A link to an account that was deleted, merged away or hidden (a renewed
 * card's old account) already asks on every purchase; it is dropped before a
 * new confirmation is remembered, so the card gets its new account instead
 * of being marked ambiguous for good.
 */
export function currentApplePayCardLinks(
  state: Pick<AppState, 'accounts' | 'applePayCardLinks'>,
): ApplePayCardLink[] {
  const usable = new Set(state.accounts.filter((account) => account.archived !== true).map((account) => account.id));
  return normalizeApplePayCardLinks(state.applePayCardLinks).filter((link) => usable.has(link.accountId));
}

/** Forget one card. Its next purchase asks in Review again. */
export function forgetApplePayCardLink(
  links: readonly ApplePayCardLink[] | undefined,
  cardOrPass: string,
): ApplePayCardLink[] {
  const key = typeof cardOrPass === 'string' ? cardKey(cardOrPass) : null;
  return normalizeApplePayCardLinks(links).filter((link) => cardKey(link.cardOrPass) !== key);
}

/** The linked account only while it is unambiguous, exists and is not archived. */
export function linkedApplePayAccount(
  state: Pick<AppState, 'accounts' | 'applePayCardLinks'>,
  cardOrPass: unknown,
): Account | null {
  if (!usableWalletCardName(cardOrPass)) return null;
  const key = cardKey(cardOrPass);
  const link = normalizeApplePayCardLinks(state.applePayCardLinks).find((row) => cardKey(row.cardOrPass) === key);
  if (!link || link.ambiguous === true) return null;
  const account = state.accounts.find((row) => row.id === link.accountId);
  return account && account.archived !== true ? account : null;
}

/** The Apple Pay review a confirmation should remember, if any. */
export function applePayCardOfReview(item: ReviewEntry | undefined): string | null {
  if (!item || !isUniversalReviewAlert(item) || !isIosApplePayReview(item)) return null;
  return usableWalletCardName(item.walletCardOrPass) ? item.walletCardOrPass : null;
}

const reviewMoney = (item: ReviewEntry): { currency: string; minorUnits: string } | null => {
  if (isUniversalReviewAlert(item)) {
    const value = item.event.amount.value;
    return value && typeof value.minorUnits === 'string' ? value : null;
  }
  return item.amount ?? null;
};

const reviewMerchant = (item: ReviewEntry): string | null =>
  isUniversalReviewAlert(item) && item.event.merchant.evidence === 'explicit' ? item.event.merchant.value ?? null : null;

/**
 * A row that already stands for one Apple Pay receipt: a Wallet row, a Wallet
 * row bound to its bank Message, or a bank alert a tap was merged into. A new
 * tap is a different receipt, so such a row can only be confused with it
 * while the two are minutes apart.
 */
export const holdsApplePayReceipt = (
  row: Pick<Transaction, 'source' | 'smsKey' | 'walletBound' | 'applePayReceiptKey'>,
): boolean => isApplePayWalletRow(row) || row.walletBound === true || row.applePayReceiptKey !== undefined;

/**
 * Whether this purchase could already be in the ledger or waiting in Review.
 * Deliberately broader than Review's own prompt: any account, any source, and
 * bank rows up to three days apart unless the shops clearly differ. A row
 * that already holds its own Apple Pay receipt is another purchase, so only
 * one within ten minutes asks. A false positive only means the purchase asks
 * first.
 */
function mayAlreadyBeRecorded(
  state: Pick<AppState, 'transactions' | 'reviewTray'>,
  item: UniversalReviewAlert,
  amountFils: number,
  currency: string,
  minorUnits: string,
  merchant: string,
): boolean {
  const day = toISODate(new Date(item.observedAt));
  const ledgerOverlap = state.transactions.some((row) => {
    if (row.type !== 'expense' || !saidAmount(row, amountFils)) return false;
    const time = transactionTime(row)?.getTime();
    if (time === undefined || !Number.isFinite(time)) return row.date === day;
    if (holdsApplePayReceipt(row)) return Math.abs(time - item.observedAt) <= APPLE_PAY_AUTO_POST_OVERLAP_MS;
    return mayBeSamePurchase(time - item.observedAt, row.title, merchant);
  });
  if (ledgerOverlap) return true;
  return (state.reviewTray?.pending ?? []).some((entry) => {
    if (entry.id === item.id) return false;
    const money = reviewMoney(entry);
    return !!money && money.currency === currency && money.minorUnits === minorUnits &&
      mayBeSamePurchase(entry.observedAt - item.observedAt, reviewMerchant(entry), merchant);
  });
}

/**
 * A captured bank alert (a text or a bank-app notification) for an ordinary
 * purchase that no tap has been merged into. A transfer, one leg of a card or
 * bill payment, a statement or e-mailed row and a hand-typed row are not a
 * card purchase's alert, whatever account they sit on.
 */
const isUnpairedBankAlert = (row: Transaction): boolean =>
  row.source === 'sms' && row.isTransfer !== true && !holdsApplePayReceipt(row) &&
  (row.captureSource === undefined || row.captureSource === 'shortcut') &&
  row.transferEvidence === undefined && row.transferDecision === undefined && row.transferMatch === undefined &&
  row.paymentFlowSide === undefined && row.cardPaymentSide === undefined;

/**
 * Whether what the alert itself stated about its card contradicts the account
 * it sits on: another issuer, or credit where the account is a debit card (or
 * the reverse). Only an explicit contradiction counts. Issuers are compared,
 * not brands: Liv is issued by Emirates NBD, and alerts from either sender
 * can sit on one account. The digits are not compared: a bank may print the
 * device number of an Apple Pay card, which the person has pointed at this
 * account.
 */
const alertContradictsAccount = (row: Transaction, account: Account): boolean => {
  const stated = row.captureInstrument;
  if (!stated) return false;
  if ((stated.kind === 'credit' || stated.kind === 'debit') && account.cardType !== undefined &&
    account.cardType !== stated.kind) return true;
  const issuer = issuerIdentityForName(account.bankName);
  const statedIssuer = issuerIdentityForName(stated.bankIdentity);
  return statedIssuer !== undefined && issuer !== undefined && statedIssuer !== issuer;
};

/**
 * The bank alert already in the ledger that this tap repeats: one captured
 * alert on the account the tapped card is linked to, for the same amount,
 * within two minutes (by the time each reached this iPhone). The shop text is
 * ignored on purpose; banks rarely write it the way Wallet does.
 *
 * Null unless that alert is the only sign of this purchase. A second alert
 * that fits, any other row of the same amount within ten minutes (on any
 * account, from any source), a same-day row of that amount without a clock,
 * an alert whose own text contradicts the account, or a review waiting with
 * the same money, and the purchase asks as before. Merging the wrong pair
 * would hide a real purchase, so every doubt asks.
 */
function bankAlertOfTap(
  state: Pick<AppState, 'transactions' | 'reviewTray'>,
  item: UniversalReviewAlert,
  account: Account,
  amountFils: number,
  currency: string,
  minorUnits: string,
): Transaction | null {
  const day = toISODate(new Date(item.observedAt));
  let pair: Transaction | null = null;
  for (const row of state.transactions) {
    if (row.type !== 'expense' || !saidAmount(row, amountFils)) continue;
    const time = transactionTime(row)?.getTime();
    if (time === undefined || !Number.isFinite(time)) {
      if (row.date === day) return null;
      continue;
    }
    const distance = Math.abs(time - item.observedAt);
    if (distance > APPLE_PAY_AUTO_POST_OVERLAP_MS) continue;
    if (pair || distance > APPLE_PAY_PAIR_MS || row.accountId !== account.id || !isUnpairedBankAlert(row) ||
      alertContradictsAccount(row, account)) return null;
    pair = row;
  }
  if (!pair) return null;
  const waiting = (state.reviewTray?.pending ?? []).some((entry) => {
    if (entry.id === item.id) return false;
    const money = reviewMoney(entry);
    return !!money && money.currency === currency && money.minorUnits === minorUnits &&
      Math.abs(entry.observedAt - item.observedAt) <= APPLE_PAY_AUTO_POST_OVERLAP_MS;
  });
  return waiting ? null : pair;
}

/** One bank alert's row and the Apple Pay receipt it now also stands for. */
export interface ApplePayReceiptBinding {
  id: string;
  applePayReceiptKey: string;
}

interface LinkedApplePayPlan {
  /** New ledger rows, one per posted review, newest first. */
  transactions: Transaction[];
  /**
   * The tray with each posted review resolved as 'added' and each merged one
   * as 'duplicate' (their replay barriers).
   */
  reviewTray: AppState['reviewTray'];
  ledgerMoney: AppState['ledgerMoney'];
  /** Review ids that posted; every other item belongs in Review as before. */
  postedIds: string[];
  /**
   * Review ids whose purchase was already in the ledger as the bank's own
   * alert. Nothing is added for them; staging finds each one resolved.
   */
  mergedIds: string[];
  /** The bank alert each merged receipt belongs to, one row per receipt. */
  receiptBindings: ApplePayReceiptBinding[];
}

export interface LinkedApplePayOptions {
  /** Title for a purchase Wallet sent without a merchant (localized by the caller). */
  fallbackTitle?: string;
}

/**
 * Decide which freshly captured Apple Pay reviews may post on their own and
 * build their rows through the same promotion planner a manual confirmation
 * uses, against the authoritative state. Pure: nothing is written.
 */
export function planLinkedApplePayPosts(
  state: AppState,
  items: readonly ReviewEntry[],
  now: number,
  nextTransactionId: () => string,
  options: LinkedApplePayOptions = {},
): LinkedApplePayPlan {
  let working: AppState = state;
  const transactions: Transaction[] = [];
  const postedIds: string[] = [];
  const mergedIds: string[] = [];
  const receiptBindings: ApplePayReceiptBinding[] = [];
  const seen = new Set<string>();
  for (const candidate of items) {
    const card = applePayCardOfReview(candidate);
    if (!card || !isUniversalReviewAlert(candidate) || seen.has(candidate.id)) continue;
    seen.add(candidate.id);
    const item = candidate;
    if (!Number.isSafeInteger(item.observedAt) || !Number.isSafeInteger(item.expiresAt) || item.expiresAt <= now) continue;
    const account = linkedApplePayAccount(working, card);
    if (!account) continue;
    const ledger = working.ledgerMoney;
    const money = item.event.amount.evidence === 'explicit' ? item.event.amount.value : null;
    // Another currency needs a dated rate and the person's eye: Review.
    if (!ledger || !money || money.currency !== ledger.currency || money.exponent !== ledger.exponent ||
      !/^[1-9]\d{0,15}$/.test(money.minorUnits)) continue;
    const amountFils = Number(money.minorUnits);
    if (!Number.isSafeInteger(amountFils)) continue;
    // A replay or an earlier decision for this exact receipt keeps its own path.
    const key = canonicalUniversalSourceKey(item.sourceKey, item.observedAt);
    const tray = pruneAlertReviewTray(working.reviewTray, now);
    if (tray.tombstones.some((entry) => canonicalUniversalSourceKey(entry.sourceKey) === key) ||
      tray.pending.some((entry) => entry.id === item.id ||
        canonicalUniversalSourceKey(entry.sourceKey, entry.observedAt) === key)) continue;
    // Promotion briefly holds the item in the protected lane. At its cap the
    // tray's prune would cut a review without a trace, so a full lane asks.
    if (tray.pending.filter(isProtectedIosCaptureReview).length >= REVIEW_ALERT_CAP) continue;
    const merchant = item.event.merchant.evidence === 'explicit' ? item.event.merchant.value?.trim() ?? '' : '';
    // The bank's own alert for this purchase is already a row: record the
    // receipt as counted and leave that row as it is. The resolved tray must
    // hold exactly the reviews it held before plus this receipt's barrier;
    // anything else and the purchase asks.
    // A row that already carries this very receipt (a restored backup whose
    // tray no longer does) is the same merge; nothing new is marked.
    const holder = APPLE_PAY_REVIEW_SOURCE_KEY.test(key)
      ? working.transactions.find((row) => row.applePayReceiptKey === key) : undefined;
    const alert = holder ?? (APPLE_PAY_REVIEW_SOURCE_KEY.test(key)
      ? bankAlertOfTap(working, item, account, amountFils, money.currency, money.minorUnits) : null);
    if (alert) {
      const resolved = resolveReviewAlert({ ...tray, pending: [...tray.pending, item] }, item.id, 'duplicate', now);
      const before = new Set(tray.pending.map((entry) => entry.id));
      const after = resolved.pending.map((entry) => entry.id);
      if (after.length === before.size && after.every((id) => before.has(id)) &&
        resolved.tombstones.some((entry) => entry.outcome === 'duplicate' &&
          canonicalUniversalSourceKey(entry.sourceKey) === key)) {
        working = {
          ...working,
          reviewTray: resolved,
          transactions: working.transactions.map((row) =>
            row.id === alert.id ? { ...row, applePayReceiptKey: key } : row),
        };
        mergedIds.push(item.id);
        if (!holder) receiptBindings.push({ id: alert.id, applePayReceiptKey: key });
      }
      continue;
    }
    if (mayAlreadyBeRecorded(working, item, amountFils, money.currency, money.minorUnits, merchant)) continue;
    const title = merchant || options.fallbackTitle?.trim() || '';
    if (!title) continue;
    const suggestion = suggestUniversalCategory(item.event, { type: 'expense', overrides: working.merchantOverrides });
    const category: CategoryId = !suggestion.needsReview && categorySupportsType(suggestion.category, 'expense')
      ? suggestion.category : 'other';
    const plan = planReviewPromotion(
      { ...working, reviewTray: { ...tray, pending: [...tray.pending, item] } },
      {
        reviewId: item.id,
        type: 'expense',
        title,
        category,
        accountId: account.id,
        date: toISODate(new Date(item.observedAt)),
        betweenOwnAccounts: false,
        universal: {
          confirmed: true,
          postingStatus: 'posted',
          amount: money,
          expectedSourceKey: item.sourceKey,
          expectedObservedAt: item.observedAt,
        },
      },
      nextTransactionId(),
      now,
      null,
    );
    if (plan.outcome !== 'added') continue;
    const row = plan.transaction;
    if (row.type !== 'expense' || row.accountId !== account.id || row.amountFils !== amountFils) continue;
    // The resolved tray must hold exactly the reviews it held before, plus
    // this receipt's 'added' barrier. Anything else (a review cut, or no
    // barrier to acknowledge the record behind) and the purchase asks.
    const before = new Set(tray.pending.map((entry) => entry.id));
    const after = plan.reviewTray.pending.map((entry) => entry.id);
    if (after.length !== before.size || after.some((id) => !before.has(id)) ||
      !plan.reviewTray.tombstones.some((entry) => entry.outcome === 'added' &&
        canonicalUniversalSourceKey(entry.sourceKey) === key)) continue;
    working = {
      ...working,
      ledgerMoney: plan.ledgerMoney,
      reviewTray: plan.reviewTray,
      transactions: [row, ...working.transactions],
    };
    transactions.unshift(row);
    postedIds.push(item.id);
  }
  return { transactions, reviewTray: working.reviewTray, ledgerMoney: working.ledgerMoney, postedIds, mergedIds,
    receiptBindings };
}

/**
 * Captured bank alerts for an ordinary purchase of this amount, near a tap,
 * that no tap has been merged into yet. An alert that already holds another
 * receipt is another purchase, and is never offered or learned from.
 */
const unpairedBankAlertsNearTap = (
  state: Pick<AppState, 'transactions'>,
  observedAt: number,
  amountFils: number,
  windowMs: number,
): Transaction[] => state.transactions.filter((row) => {
  if (row.type !== 'expense' || !saidAmount(row, amountFils) || !isUnpairedBankAlert(row)) return false;
  const time = transactionTime(row)?.getTime();
  return time !== undefined && Number.isFinite(time) && Math.abs(time - observedAt) <= windowMs;
});

/**
 * The account to offer first when a captured Apple Pay purchase is opened
 * from Review, or null to let the person choose.
 *
 * It is the one account that holds an unpaired bank alert of the same amount
 * within two minutes of the tap (the same closeness the automatic pairing
 * needs), provided the card is not linked somewhere else. With no such alert
 * it is the card's linked account. When the alert and the link disagree, or
 * alerts sit on two accounts, nothing is offered.
 *
 * Only the form's starting choice: the person sees it and can change it, and
 * nothing is written by this. Confirming on it asks "Already recorded?" when
 * that alert is there (review-promotion asks for a bank alert on any account).
 */
export function applePayReviewAccountDefault(
  state: Pick<AppState, 'accounts' | 'applePayCardLinks' | 'ledgerMoney' | 'transactions'>,
  item: ReviewEntry | null | undefined,
): string | null {
  if (!item || !isUniversalReviewAlert(item) || !isIosApplePayReview(item)) return null;
  const linked = linkedApplePayAccount(state, applePayCardOfReview(item));
  const ledger = state.ledgerMoney;
  const money = item.event.amount.evidence === 'explicit' ? item.event.amount.value : null;
  const comparable = !!ledger && !!money && money.currency === ledger.currency && money.exponent === ledger.exponent &&
    /^[1-9]\d{0,15}$/.test(money.minorUnits) && Number.isSafeInteger(item.observedAt);
  const accountIds = comparable ? new Set(unpairedBankAlertsNearTap(
    state, item.observedAt, Number(money!.minorUnits), APPLE_PAY_PAIR_MS).map((row) => row.accountId)) : new Set<string>();
  if (accountIds.size === 0) return linked ? linked.id : null;
  if (accountIds.size !== 1 || (linked && !accountIds.has(linked.id))) return null;
  const account = state.accounts.find((row) => accountIds.has(row.id));
  return account && account.archived !== true ? account.id : null;
}

/**
 * "Already recorded" on a captured Apple Pay purchase: the account its Wallet
 * card should be remembered on, or null.
 *
 * `accountId` is the account on the form when the person said the purchase
 * is the one already recorded: their own choice, or the starting choice
 * above that they left in place. That teaches which account the card pays
 * from only when the ledger agrees: a captured bank alert of the same amount
 * within ten minutes sits on that same account, and no other tap has been
 * merged into it. Without that alert (a hand-typed row, another Wallet tap,
 * an alert that belongs to another tap) nothing is remembered and the next
 * purchase asks again.
 */
export function applePayAccountOfRecordedDuplicate(
  state: Pick<AppState, 'accounts' | 'ledgerMoney' | 'reviewTray' | 'transactions'>,
  reviewId: string,
  accountId: string,
): { cardOrPass: string; accountId: string } | null {
  const item = (state.reviewTray?.pending ?? []).find((entry) => entry.id === reviewId);
  const card = applePayCardOfReview(item);
  if (!item || !card || !isUniversalReviewAlert(item) || !Number.isSafeInteger(item.observedAt)) return null;
  const account = state.accounts.find((row) => row.id === accountId);
  if (!account || account.archived === true || !ACCOUNT_ID_RE.test(account.id)) return null;
  const ledger = state.ledgerMoney;
  const money = item.event.amount.evidence === 'explicit' ? item.event.amount.value : null;
  if (!ledger || !money || money.currency !== ledger.currency || money.exponent !== ledger.exponent ||
    !/^[1-9]\d{0,15}$/.test(money.minorUnits)) return null;
  const amountFils = Number(money.minorUnits);
  const proven = unpairedBankAlertsNearTap(state, item.observedAt, amountFils, APPLE_PAY_AUTO_POST_OVERLAP_MS)
    .some((row) => row.accountId === account.id);
  return proven ? { cardOrPass: card, accountId: account.id } : null;
}

/**
 * "Already recorded" on a captured Apple Pay purchase: the bank alert that
 * answer is about, which then takes this receipt exactly as an automatic
 * merge would have marked it, so a later tap can never be folded into the
 * same alert. Null unless exactly one unpaired captured alert of the same
 * amount sits within ten minutes of the tap, on any account: the question
 * was asked because of it, whichever account was on the form.
 */
export function applePayReceiptOfRecordedDuplicate(
  state: Pick<AppState, 'ledgerMoney' | 'reviewTray' | 'transactions'>,
  reviewId: string,
): ApplePayReceiptBinding | null {
  const item = (state.reviewTray?.pending ?? []).find((entry) => entry.id === reviewId);
  if (!item || !isUniversalReviewAlert(item) || !isIosApplePayReview(item) || !Number.isSafeInteger(item.observedAt)) return null;
  const ledger = state.ledgerMoney;
  const money = item.event.amount.evidence === 'explicit' ? item.event.amount.value : null;
  if (!ledger || !money || money.currency !== ledger.currency || money.exponent !== ledger.exponent ||
    !/^[1-9]\d{0,15}$/.test(money.minorUnits)) return null;
  const key = canonicalUniversalSourceKey(item.sourceKey, item.observedAt);
  if (!APPLE_PAY_REVIEW_SOURCE_KEY.test(key)) return null;
  const alerts = unpairedBankAlertsNearTap(state, item.observedAt, Number(money.minorUnits), APPLE_PAY_AUTO_POST_OVERLAP_MS);
  return alerts.length === 1 ? { id: alerts[0].id, applePayReceiptKey: key } : null;
}
