import type { LedgerMoneySpec } from '@/lib/ledger-money';
import type { AlertReviewTrayState } from '@/lib/alert-review-tray';
import type { HistoryImportProgress } from '@/lib/history-import';
import type { InboxCatchUp, InboxCatchUpChange } from '@/lib/inbox-catch-up';
import type { TransferEvidence, TransferDecision, TransferMatch } from '@/lib/transfer-reconciliation-types';

export type TransactionType = 'expense' | 'income';

/** How an automatically captured bank event reached the parser. */
export type CaptureSource = 'shortcut' | 'email' | 'pdf' | 'csv';

export type CustomCategoryId = `custom:${TransactionType}:${string}`;
export interface CustomCategory { id: CustomCategoryId; name: string; type: TransactionType }

export type CategoryId =
  | CustomCategoryId
  | 'groceries'
  | 'dining'
  | 'transport'
  /** Cash taken from an ATM. The later use of that cash is not inferred. */
  | 'cash-withdrawal'
  | 'utilities'
  | 'telecom'
  | 'rent'
  | 'shopping'
  | 'health'
  /** Salons, barbers, spa, nails, laundry — spend on yourself, not on a shop. */
  | 'personal-care'
  /** Cleaning, maintenance, the maid, moving, pest control — work on the home. */
  | 'home-services'
  | 'education'
  | 'travel'
  | 'entertainment'
  /**
   * Software and online tooling billed per seat or per month — AI assistants,
   * design and document tools, domains, hosting, mailbox add-ons.
   *
   * These had no home, so the vocabulary parked them in `entertainment`, and
   * the file said so in a comment. A domain renewal is not a night out: a user
   * capping "fun money" was capping their work tools, and the two habits move
   * for completely unrelated reasons.
   */
  | 'software'
  /**
   * Money moved into a brokerage, a crypto on-ramp or a savings certificate.
   *
   * NOT consumption — this is wealth changing shape, not leaving. It used to be
   * mapped to `other` for exactly that reason, but `other` is also what the
   * parser says when it failed, and the user cannot tell those apart on screen:
   * thirty-odd eToro rows read as "the app could not understand this".
   */
  | 'investing'
  | 'charity'
  | 'government'
  /** Loan and finance instalments, usually paid by direct debit to a bank. */
  | 'loan'
  | 'salary'
  | 'business'
  | 'other';

export type AccountKind = 'bank' | 'card' | 'cash';

export interface Account {
  id: string;
  name: string;
  kind: AccountKind;
  /** Opening balance in fils (1 AED = 100 fils). Current balance is derived from transactions. */
  openingFils: number;
  color: string;
  /** Last 4 digits of the card/account number, when known from SMS. */
  last4?: string;
  /** Bank this card/account belongs to, learned from the SMS sender ID. */
  bankName?: string;
  /** For kind 'card': whether it's a credit or debit card. */
  cardType?: 'credit' | 'debit';
  /** Latest balance/limit figure the bank itself quoted in an SMS. */
  snapshotFils?: number;
  snapshotKind?: 'balance' | 'limit' | 'outstanding';
  /**
   * Total credit limit, entered by the user. Banks quote headroom ("Avl Cr.
   * limit") but never the limit itself, and some redact the figure entirely
   * ("Avl Bal AED ····9235.93"), which we refuse to read because the leading
   * digits are gone. Knowing the limit recovers headroom for those cards:
   * limit − outstanding, with no guessing. A card statement that prints the
   * limit also sets it (see importedCreditLimit).
   */
  creditLimitFils?: number;
  /**
   * The limit a card statement last set, and its receipt clock. A newer
   * statement may replace `creditLimitFils` only while it still equals this
   * figure: once the person edits the limit, statements never overwrite it.
   */
  importedCreditLimit?: { fils: number; ts: number };
  /** Timestamp (ms) of the SMS the snapshot came from — newest wins. */
  snapshotTs?: number;
  /**
   * The `snapshotTs` of a balance the user typed in themselves ("Set today's
   * balance"), so the figure is labelled as theirs and never as a bank alert.
   *
   * Stored as a timestamp rather than an origin flag on purpose: the snapshot
   * is the user's own only while `snapshotTs` still equals this value. A newer
   * bank alert replaces `snapshotTs` through the import path, which knows
   * nothing about this field, and the figure then reads as the bank's again
   * without any writer having to remember to clear a flag. Absent on every
   * account written before this existed, which is exactly "bank-reported".
   */
  manualSnapshotTs?: number;
  /** Last user confirmation of a manual running bank balance. Later entries still move it. */
  runningBalanceCheckedAt?: number;
  /** Hidden from lists (expired/unused card). Data stays; a new charge keeps it hidden until unhidden. */
  archived?: boolean;
  /**
   * The account id this card replaced, when the bank reissued it with new
   * digits. Set once the user confirms the link, so the app stops asking and
   * can still show where the history came from.
   *
   * Also set to the row's OWN id to mean "asked and answered — these are
   * different cards", which is the only way to stop offering a merge the
   * user has already declined.
   */
  renewedFrom?: string;
}

/** Instrument stated by the source alert, independent of editable account routing. */
export interface CaptureInstrument {
  last4: string;
  kind: 'credit' | 'debit' | 'account' | 'unknown';
  bankIdentity?: string;
}

/**
 * Every way a row can be added from an unproven format: the first part of
 * `BestEffortMarker.format`. The writers and the backup check both read this
 * list. When they each had their own, two new names made every backup holding
 * such a row impossible to restore. `ai` has no writer now, but older ledgers
 * hold it.
 */
export const BEST_EFFORT_FORMAT_PREFIXES = ['universal', 'semantic', 'world', 'ai', 'balance', 'checking'] as const;
export type BestEffortFormatPrefix = (typeof BEST_EFFORT_FORMAT_PREFIXES)[number];

/**
 * Provenance of a row added automatically from an UNPROVEN bank-alert format
 * (anything other than the UAE/Saudi launch grammar or a certified template).
 * Code-owned identifiers only; never message text. Cleared when the person
 * confirms the row ("Looks right"). See best-effort-autopost.ts.
 */
export interface BestEffortMarker {
  v: 1;
  /** e.g. `universal:purchase:debit` or `semantic:refund:credit`. */
  format: `${BestEffortFormatPrefix}:${string}`;
  /** Routed market or the user's country (ISO 3166-1 alpha-2), `ZZ` if unknown. */
  market: string;
}

export interface StatementOccurrence {
  importId: string;
  rowIndex: number;
  /** Original statement facts may differ from the live alert's posting facts. */
  date?: string;
  amountFils?: number;
  type?: TransactionType;
  title?: string;
  /** Facts printed by this file, which can be absent from the matched alert. */
  captureInstrument?: CaptureInstrument;
  statedBalanceFils?: number;
  transferEvidence?: TransferEvidence;
}

/** A payment service that charges a card on behalf of the payee named after its star. */
export type PaymentProcessor = 'paypal' | 'ziina' | 'mamo';

export interface Transaction {
  /** Bounded bank evidence and explicit user choices, persisted with the encrypted row. */
  transferEvidence?: TransferEvidence;
  transferDecision?: TransferDecision;
  transferMatch?: TransferMatch;
  /**
   * Wafra stopped asking about this transfer: it went unanswered for 30
   * days of bank activity (normalizeTransferLinks writes it). It still stays
   * out of the totals until the person answers. Not an answer: any
   * transferDecision outranks it.
   */
  transferAnswerLapsed?: true;
  id: string;
  type: TransactionType;
  /** Amount in fils, always positive. */
  amountFils: number;
  /**
   * What the message said, once the person has changed `amountFils`: its other
   * copies, and the tap of the same purchase, still say this.
   */
  announcedFils?: number;
  /**
   * Original amount when the charge was denominated outside the ledger
   * currency, ALWAYS as two-decimal minor units (major × 100) whatever the
   * currency — the legacy representation. Omitted on new rows whose exact
   * amount it cannot hold (KWD 12.345). Read through fx.ts originalMoneyOf.
   */
  originalAmountMinor?: number;
  /** ISO 4217 code of the original amount (for example USD or EUR). */
  originalCurrency?: string;
  /** Exact original amount in `originalExponent` minor units (JPY 1500 = 1500). */
  originalMinorUnits?: number;
  /**
   * ISO exponent of `originalMinorUnits`. Its absence marks a legacy row whose
   * only original figure is the two-decimal `originalAmountMinor`.
   */
  originalExponent?: 0 | 2 | 3;
  /** Ledger-currency units per one unit of the original currency. */
  fxRate?: number;
  /** Effective date of a fetched reference rate. */
  fxRateDate?: string;
  /**
   * `bank`: the alert stated the charged ledger-currency amount itself;
   * `reference`: a dated public rate was fetched; `fallback`: parser used its
   * offline approximation (AED/SAR parser only, revalued later).
   */
  fxSource?: 'bank' | 'reference' | 'fallback';
  category: CategoryId;
  accountId: string;
  title: string;
  note?: string;
  /** ISO date string, e.g. 2026-07-18 */
  date: string;
  /**
   * When the bank said it happened, to the minute (epoch ms).
   *
   * `date` alone cannot answer "which of these two coffees was this?", and a
   * bank SMS always carries a clock. Optional because rows imported before
   * this existed have none — `transactionTime` recovers those from the SMS
   * fingerprint, which has always had the timestamp baked into it.
   */
  ts?: number;
  /**
   * The second-precision event clock the alert TEXT stated (epoch ms), when it
   * stated exactly one — see capture-source-identity.ts alertTextClock.
   *
   * Unlike `ts`, which may be a provider/post time bound into an SMS source
   * identity, this is the event's own identity: every re-post of one bank
   * notification carries the same value, and two genuine identical purchases
   * carry two. Absent on rows captured before it existed and on alerts that
   * state no seconds; nothing may be inferred from its absence.
   */
  textClock?: number;
  /**
   * The account balance the alert itself stated AFTER this movement, in the
   * ledger's minor units ("Your available account balance is AED 3,120.00").
   * Evidence only: transfer reconciliation pairs two own-account legs when
   * both balances moved by exactly the amount. Absent when the alert stated
   * none, on card limits, and on rows imported before it existed.
   */
  statedBalanceFils?: number;
  /** Where this entry came from. Undefined = manual (pre-v2 data). */
  source?: 'sms' | 'manual';
  /** Explicit claim created by Mark paid; removed when its expense is undone. */
  billPayment?: { billId: string; month: string };
  /**
   * Fingerprint of the source SMS (timestamp + amount). Parser updates change
   * titles/accounts, so re-scans dedupe on this instead of parsed fields.
   */
  smsKey?: string;
  /**
   * Captured from a bank app's push notification rather than an SMS.
   *
   * A notification and the SMS about the same charge are a race, and the
   * notification is the poorer read — different wording, often truncated. The
   * flag lets the SMS replace this row when it arrives instead of landing
   * beside it as a second charge.
   */
  viaPush?: boolean;
  /**
   * The app whose notice told of this payment ("PayPal"), so that the bank's
   * alert about it can name the app. Each other app that told of it follows,
   * "PhonePe · HDFC Bank": an app tells of a payment once (dedupe.ts). Absent
   * on older rows, and where the text of a UAE or Saudi bank took the row over.
   */
  noticeApp?: string;
  /**
   * The row came from an Android phone wallet's own alert (Google Wallet,
   * Samsung Wallet), and no bank alert has reported the purchase yet. When one
   * does, it takes this row's place. See wallet-tap-pairs.ts.
   */
  walletTap?: true;
  /** The phone-wallet tap this bank alert's row also stands for (epoch ms). */
  walletTapTs?: number;
  /**
   * The bank only authorised this payment, or an app that takes the money later
   * made it. The bank's booking may still come, and then it is this row's.
   * See booked-payments.ts.
   */
  unbooked?: true;
  /**
   * The person answered "Add as a separate payment" in Review. Two payments of
   * one price in one minute look like two copies of one, so no repair of the
   * ledger folds this row into another.
   */
  separatePayment?: true;
  /** Local notification queue receipt, never a bank-event/deduplication identity. */
  notificationObservationId?: string;
  /** One queue receipt per side of a matched card payment. No message text or bank reference. */
  cardPaymentNotifications?: {
    /** Original minor units for replay checks even after the person edits the amount. */
    amountFils: number;
    debit?: string;
    receipt?: string;
    debitRef?: string;
    receiptRef?: string;
  };
  /**
   * Opaque digest of the bank event the alert text stated to the second
   * (dedupe.ts captureEventIdentity: bank, card, direction, amount, explicit
   * clock with seconds, remaining money figures). Lets a re-posted bank-app
   * notification, or the SMS about it, be recognised as the same event
   * whenever it arrives. Absent on rows whose alert stated no such clock and
   * on every row imported before it existed.
   */
  captureEventIdentity?: string;
  /** Local comparison only. Distinguishes otherwise identical alerts reporting
   * different balances. Never a transaction identity or a balance snapshot. */
  captureBalanceKey?: string;
  /**
   * An Apple Pay (Wallet) row the user confirmed ("Already recorded") is the
   * same purchase as a bank Message, whose identity it now carries. It stays
   * in the ten-minute possible-duplicate net for that purchase's other alerts
   * and is never folded by amount/time heuristics.
   */
  walletBound?: true;
  /**
   * The Apple Pay (Wallet) receipt this bank alert's row also stands for. The
   * tap was captured after the alert and was resolved as already recorded:
   * automatically (same linked account and amount within two minutes), or by
   * the person's own "Already recorded" with the alert on the account they
   * chose, up to ten minutes away (apple-pay-card-links.ts). One row carries
   * at most one receipt: a second tap is never folded into the same alert.
   * The row stays an ordinary bank alert for every other rule.
   */
  applePayReceiptKey?: string;
  /**
   * iOS live-queue UUID of a Message captured without Apple's GUID. Never a
   * bank-event identity: it records that this row is one delivered Message,
   * so dedupe never folds another live Message into it and binds it to at
   * most one History copy.
   */
  messageObservationId?: string;
  /**
   * The parser version that read such a live Message. Another version may give
   * its History copy a different title, so the title is then no proof that the
   * two are different payments. Absent on rows saved before it existed.
   */
  readByParser?: number;
  /**
   * Structured ingest provenance. PDF/CSV identify statement rows whose event
   * time and merchant wording are intentionally coarser than a live capture.
   */
  captureSource?: CaptureSource;
  /**
   * Opaque relay id of the statement upload a PDF/CSV row came from (32 hex,
   * random per upload, carries no content). Two rows of one upload are never
   * duplicates of each other; rows of different uploads are matched
   * one-to-one by day, amount, direction and account.
   */
  statementImportId?: string;
  /** Stable occurrence within the source file, independent of delivery time. */
  statementRowIndex?: number;
  /** Durable one-to-one overlaps with other statement file occurrences (max 64). */
  statementOccurrences?: StatementOccurrence[];
  /**
   * Canonical identities of other Messages this row already accounts for: the
   * second alert of a transfer the bank texted twice (dedupe.ts
   * transferAlerts), dropped at import, or the message that told of a payment
   * typed in by hand ("s1763100000000-2500" for one with no id of its own).
   * Technical identity only (max 8); a re-read of that Message stays dropped
   * however the row is later edited.
   */
  absorbedSmsKeys?: string[];
  /** Canonical issuer stated by a PDF/CSV, retained even without account digits. */
  statementBank?: string;
  captureInstrument?: CaptureInstrument;
  /** Auto-added from an unproven alert format; shown as "Auto-added — check". */
  bestEffort?: BestEffortMarker;
  /**
   * Added by a bank format the person taught in Review (device-keyed id, see
   * private-alert-formats.ts). Device-only: backups drop it. While the row is
   * still marked "Auto-added — check", undoing, deleting or correcting its
   * amount or direction un-learns the format; "Looks right" drops the link.
   * Also on the row a question's answer made, when that answer taught a
   * layout: taking the answer back takes the lesson back.
   */
  learnedFormatId?: string;
  /**
   * A card settlement can generate two bank alerts: money leaving the current
   * account and the card acknowledging receipt. Keeping the side lets import
   * collapse that pair without collapsing two genuine equal payments.
   */
  cardPaymentSide?: 'debit' | 'receipt';
  /** Linked consumer-bill flow: internal funding or named biller receipt. */
  paymentFlowSide?: 'funding' | 'receipt';
  /**
   * Privacy-safe identity of the bill account named by a payment alert.
   *
   * Only a closed label and masked last four digits are stored. This lets a
   * bank's "consumer number" payment confirmation settle a provider reminder
   * that calls the same obligation an account or party ID, without retaining
   * the full customer number or guessing from amount/title alone.
   */
  billIdentity?: string;
  /**
   * Last four of the BILLER's customer number named by a settlement ("We have
   * received AED 350.00 towards your Etisalat account 9876" → "9876").
   *
   * Deliberately NOT a bill identity. A reminder may key the same obligation
   * on another number (e&'s Party-ID), and bills.ts refuses a payment whose
   * identity tail differs from the reminder's, so this must never be read by
   * bill, subscription or alias matching. Its only reader is payment-flow's
   * biller-receipt fold, where a different stated account proves a different
   * bill and stops a receipt for another account being folded away.
   */
  billerAccountTail?: string;
  /**
   * The payment service the card was charged through when its descriptor put
   * the payee after a star ("PAYPAL *FARHANAUSMA", "ZIINA*JOHN SMITH"). The
   * service's prefix is removed from the title, and what is left is as often
   * a person as a shop, so such a row's logo comes from the reviewed catalogue
   * on the phone only, never from a search.
   */
  viaProcessor?: PaymentProcessor;
  /**
   * The bank's message was a card or point-of-sale purchase and nothing else
   * (PARSER_VERSION 76+): purchase wording, no transfer or payee wording, no
   * payment service. Only such a row's name may be searched for a logo; every
   * other row (an older one, a hand-entered one, a statement line, a transfer)
   * uses the reviewed on-device catalogue, as 1.0.2 did. Set by the parser and
   * by a re-read, never cleared; ignored once the person retitles the row.
   */
  cardPurchase?: true;
  /**
   * Why the account shown for a named biller receipt is trustworthy.
   *
   * Receipt alerts that omit a card still need a ledger account, so import
   * attaches them to a fallback. That routing choice must never be presented
   * as "paid with" evidence. `alert` means the message stated an instrument;
   * `user` means the person explicitly changed the receipt's account.
   */
  paymentInstrumentSource?: 'alert' | 'user';
  /**
   * Date cash left the funding account for a card settlement.
   *
   * The card can acknowledge receipt after midnight or after a weekend. Its
   * row is the richer canonical settlement record, but reporting Cash out on
   * the receipt date moves the payment into the wrong month. Set only while
   * reconciling an independently observed debit-side alert.
   */
  cashOutDate?: string;
  /** Bank debit clock, independent of the receiving card’s acknowledgement. */
  cashOutTs?: number;
  /** Funding account used for Cash out when the canonical row is a card receipt/manual claim. */
  cashOutAccountId?: string;
  /** Statement selected when recording a manual card payment, including a partial payment. */
  manualStatementDueDate?: string;
  /** Credit-card payments etc — excluded from spending/income analytics. */
  isTransfer?: boolean;
  /**
   * The user changed this row by hand. Re-parsing on launch and on rescan
   * must leave it alone: a correction that gets overwritten by the next
   * launch is worse than no correction at all, because the user cannot tell
   * their edit was undone.
   */
  userEdited?: boolean;
  /**
   * The user replaced the parser's shop name by hand.
   *
   * Narrower than `userEdited` on purpose, and the narrowness is the whole
   * point. `userEdited` says "something on this row was decided by a human" —
   * an amount, a date, an account, or a bulk merchant rule that stamped
   * hundreds of rows the user never opened. Parser-coverage measurement needs
   * a different question: did the parser get this merchant's NAME right? A
   * hand-typed name must never be scored as a parser success, and a row whose
   * date was corrected must not be dropped from the measurement for it.
   *
   * Set only by the `editTransaction` reducer, and only when the patch carries
   * a title that differs from the row's current one. Once true it stays true.
   *
   * Optional and additive: every row written before this existed reads as
   * absent, which is the correct answer for them — nobody retyped their title.
   */
  titleEdited?: boolean;
  /**
   * The title came from confirming a Review item (the person accepted what
   * the alert said), not from typing over a parsed title. Duplicate matching
   * then does not treat the row as renamed.
   */
  reviewConfirmed?: boolean;
  /**
   * Raw SMS body, kept ONLY when the parser wasn't confident (generic title
   * or fallback category) so the user can report unrecognized formats from
   * Settings → Improve accuracy. Never leaves the device unless shared.
   */
  raw?: string;
  /**
   * One charge that belongs to several categories — the Carrefour receipt that
   * is mostly groceries and partly a phone charger. The parts must sum to
   * amountFils exactly; see src/lib/splits.ts, which owns that invariant and
   * is the only thing analytics should read categories through.
   *
   * `category` stays populated on a split row and holds the largest part, so
   * every reader that has not been taught about splits still shows something
   * defensible rather than nothing.
   */
  splits?: TransactionSplit[];
}

export interface TransactionSplit {
  category: CategoryId;
  /** Fils, always positive. The parts sum to the parent's amountFils. */
  amountFils: number;
  note?: string;
}

export interface Budget {
  /** One budget per expense category, applies monthly. */
  category: CategoryId;
  limitFils: number;
}

export interface Bill {
  id: string;
  title: string;
  category: CategoryId;
  /**
   * Optional non-secret provider/account discriminator learned from an alert.
   * It contains only a closed kind plus masked tail (never a full account or
   * transaction reference) and keeps two accounts at one utility distinct.
   */
  importIdentity?: string;
  /**
   * 'on-device': a reminder made from detected charges that could not be
   * searched themselves (paid to a person, typed or renamed). It keeps the
   * identity above for matching, but its name never leaves the phone. Absent —
   * every reminder written before this field existed — leaves it to
   * `importIdentity` (see billLogoScope).
   */
  logoScope?: 'on-device';
  /** Expected amount in fils. */
  amountFils: number;
  /** A notice stated this total for this due date; other cycles remain estimates. */
  statedDueDate?: string;
  /** Original source observation time used to order corrections within a cycle. */
  noticeObservedAt?: number;
  /** Day of month the bill is due (1–31). */
  dueDay: number;
  /**
   * A bill that falls due ONCE A YEAR, on this date's month and day.
   *
   * Absent — which is every bill written before this field existed — means the
   * ordinary thing: monthly, on `dueDay`. `dueDay` stays populated either way
   * and always equals this date's day, so every reader that predates yearly
   * bills still shows a defensible figure.
   *
   * One nullable field rather than a `cadence` enum plus a separate anchor,
   * because two fields have an invalid combination — `cadence: 'yearly'` with
   * no anchor — and there is no honest thing to do with such a record. A bill
   * with no anniversary cannot be placed in a year, and one placed in every
   * month is the defect this exists to fix: a yearly Amazon Prime charge of
   * AED 310 was filed as a MONTHLY reminder at AED 310, twelve times the money,
   * in the Reminders list and in every notification derived from it.
   *
   * Weekly is deliberately not representable. `paidMonths` is keyed by money
   * month and `billsForMonth` returns one row per bill, so a bill that falls
   * due four times a month has nowhere to live; the screens that create bills
   * therefore do not offer to make one.
   */
  yearlyOnISO?: string;
  accountId?: string;
  /** True when created from a detected SMS/recurring pattern. */
  autoDetected?: boolean;
  /** Month keys (YYYY-MM) already marked as paid. */
  paidMonths: string[];
}

/** A user-confirmed display/category for one registered bank bill-pay identity. */
export interface BillAlias {
  title: string;
  category: CategoryId;
}

/** A credit-card statement obligation parsed from SMS (or entered manually). */
export interface CardDue {
  id: string;
  accountId: string;
  totalDueFils: number;
  minDueFils: number;
  /**
   * True when no minimum was stated in the SMS and `minDueFils` is either a
   * market-specific fallback estimate or zero when no honest estimate exists.
   * The bank's terms decide the real minimum; without one quoted, the app must
   * not tell the user it knows what theirs is.
   */
  minDueEstimated?: boolean;
  /** ISO date the payment is due by. */
  dueDate: string;
  /** Fils paid toward this due so far. */
  paidFils: number;
  /** User-recorded payment time; allocation evidence, never proof that the current total is paid. */
  settledAt?: string;
  /** The manual receipt owning settledAt, when that time was recorded with a transaction. */
  settledByTransactionId?: string;
  /** The bank-stated statement ISSUE date, when the SMS stated one. */
  statementDate?: string;
  /** Epoch ms the statement alert was first observed; bounds the issue date from above. */
  observedAt?: number;
}

export interface Goal {
  id: string;
  title: string;
  emoji: string;
  targetFils: number;
  savedFils: number;
}

/**
 * Currency-free choices collected during first-run setup.
 *
 * They deliberately do not contain money. A fresh install has not yet proved
 * whether its ledger is AED or SAR, so the matching budgets and goal targets
 * are materialised only after the first real money entry pins that fact.
 */
export interface OnboardingPlanPreferences {
  goalIds: ('emergency' | 'travel' | 'home')[];
  budgetId: 'essentials' | 'balanced' | 'flexible';
}

/**
 * What the person asked Wafra to do (onboarding E3, "What should Wafra do?").
 * Not savings goals — those are `Goal`. No money, no provider identity: only
 * these five code-owned ids. They shape the personal pattern and may order
 * Home; nothing else reads them.
 */
export type GoalId = 'salary' | 'bills' | 'subscriptions' | 'spend-less' | 'cash-cards';
export const GOAL_IDS: readonly GoalId[] = ['salary', 'bills', 'subscriptions', 'spend-less', 'cash-cards'];

/** Known ids only, once each, in canonical order; anything else is dropped. */
export function sanitizeGoalIds(value: unknown): GoalId[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const chosen = new Set(value.filter((item): item is GoalId =>
    typeof item === 'string' && (GOAL_IDS as readonly string[]).includes(item)));
  return GOAL_IDS.filter((id) => chosen.has(id));
}

/** What the person wants Wafra to make clearer first. No financial data. */
export type OnboardingFocus = 'spending' | 'bills' | 'cashflow' | 'overview';

/** How the person tracked money before Wafra. No provider/account identity. */
export type OnboardingTracking = 'none' | 'bank-apps' | 'spreadsheet' | 'finance-app';

/**
 * How the person's main bank tells them a payment happened.
 *
 * This is the one answer Wafra cannot infer before it has read anything: a
 * bank that only pushes an app notification leaves no retrievable history,
 * because Android hands over the notifications that are on screen now and
 * never the ones from last March. SMS is the opposite — the inbox IS the
 * archive. So the answer decides whether the first run owes the user a
 * statement import to fill the past, not whether Wafra can follow the future.
 *
 * Deliberately about delivery, never about which bank: no provider identity.
 */
export type OnboardingAlertDelivery = 'sms' | 'notifications' | 'neither' | 'unsure';

/** Android capture sources are independently user-selectable after onboarding. */
export interface AndroidCaptureSources {
  sms: boolean;
  notifications: boolean;
}

/** The personal outcome the user wants Wafra to help them feel first. */
export type OnboardingIntention =
  | 'control'
  | 'spend-intentionally'
  | 'stay-ahead'
  | 'build-buffer';

/** Durable first-run position so an interrupted setup resumes instead of restarting. */
export type OnboardingJourneyStage =
  | 'welcome'
  | 'focus'
  | 'tracking'
  | 'alerts'
  | 'intention'
  | 'preview'
  | 'remote-handoff'
  | 'privacy'
  | 'capture'
  | 'complete';

export interface OnboardingProfile {
  v: 1;
  stage: OnboardingJourneyStage;
  focus: OnboardingFocus | null;
  tracking: OnboardingTracking | null;
  /** Optional for ledgers created before the visual-intention step existed. */
  intention?: OnboardingIntention | null;
  /** Optional for ledgers created before the alert-delivery step existed. */
  alerts?: OnboardingAlertDelivery | null;
  /**
   * The country the user picked while onboarding, as an ISO 3166-1 alpha-2
   * code, kept so an interrupted setup resumes showing the same examples.
   *
   * The authoritative setting is `AppState.country`, which the same picker
   * writes. This copy never pins `ledgerCurrency` and never moves an AED/SAR
   * ledger off its Gulf pack; alert evidence still decides which launch
   * grammar reads a message.
   *
   * Absent means nobody has said, and the device locale is still the guess.
   */
  country?: string | null;
  /**
   * iPhone only: the statement step ("Bring in your past spending") is behind
   * the user — they chose Later or opened the importer. That step and live
   * capture share the `capture` stage, so without this a relaunch replayed
   * the statement offer. Absent on older ledgers and on every other platform.
   */
  statementStepDone?: boolean;
  startedAt: number;
}

export const LOCAL_CAPTURE_QUALIFICATION_VERSION = 1 as const;
const LOCAL_CAPTURE_QUALIFICATION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const LOCAL_CAPTURE_QUALIFICATION_CAP = 2_000;

export interface LocalCaptureQualificationCandidate {
  id: string;
  kind: 'review' | 'decline';
  observedAt: number;
}

export interface LocalCaptureReviewQualificationCandidate {
  reviewId: string;
  qualification: LocalCaptureQualificationCandidate & { kind: 'review' };
}

export interface LocalCaptureDeclineQualificationMapping {
  qualification: LocalCaptureQualificationCandidate & { kind: 'decline' };
  removedTransactionId: string;
}

export interface LocalCaptureQualificationReceipt {
  v: typeof LOCAL_CAPTURE_QUALIFICATION_VERSION;
  id: string;
  kind: LocalCaptureQualificationCandidate['kind'];
  observedAt: number;
  expiresAt: number;
}

/** Source-free evidence that the native live-capture queue needs attention. */
export interface IosCaptureWarningState {
  dropped: number;
  corrupt: boolean;
  recordedAt: number;
  /** Opaque native compare-and-clear generation; never contains Message data. */
  nativeWarningId: string | null;
}

const IOS_CAPTURE_WARNING_ID_RE =
  /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/;

export const normalizeIosCaptureWarningState = (
  value: unknown,
): IosCaptureWarningState | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  const keys = Object.keys(candidate).sort();
  const legacy = keys.length === 3 && keys[0] === 'corrupt' && keys[1] === 'dropped' &&
    keys[2] === 'recordedAt';
  const current = keys.length === 4 && keys[0] === 'corrupt' && keys[1] === 'dropped' &&
    keys[2] === 'nativeWarningId' && keys[3] === 'recordedAt';
  if ((!legacy && !current) || typeof candidate.corrupt !== 'boolean' ||
    !Number.isSafeInteger(candidate.dropped) || (candidate.dropped as number) < 0 ||
    !Number.isSafeInteger(candidate.recordedAt) || (candidate.recordedAt as number) < 0) {
    return null;
  }
  const nativeWarningId = legacy ? null : candidate.nativeWarningId;
  if (nativeWarningId !== null &&
    (typeof nativeWarningId !== 'string' || !IOS_CAPTURE_WARNING_ID_RE.test(nativeWarningId))) {
    return null;
  }
  return {
    dropped: candidate.dropped as number,
    corrupt: candidate.corrupt,
    recordedAt: candidate.recordedAt as number,
    nativeWarningId: nativeWarningId as string | null,
  };
};

/**
 * Merge observations without counting one native counter twice.
 *
 * Several mounted surfaces may read the same dropped counter before its
 * durable acknowledgement completes. `max`, rather than addition, makes
 * those concurrent observations idempotent while never reducing an older
 * warning. Corruption remains sticky until Erase Everything clears the state.
 */
export const mergeIosCaptureWarningState = (
  current: unknown,
  observed: IosCaptureWarningState,
): IosCaptureWarningState => {
  const normalizedObserved = normalizeIosCaptureWarningState(observed);
  if (!normalizedObserved) {
    throw new Error('iOS capture warning is invalid');
  }
  const normalizedCurrent = normalizeIosCaptureWarningState(current);
  if (!normalizedCurrent) return normalizedObserved;
  return {
    dropped: Math.max(normalizedCurrent.dropped, normalizedObserved.dropped),
    corrupt: normalizedCurrent.corrupt || normalizedObserved.corrupt,
    recordedAt: Math.max(normalizedCurrent.recordedAt, normalizedObserved.recordedAt),
    nativeWarningId: normalizedObserved.nativeWarningId ?? normalizedCurrent.nativeWarningId,
  };
};

const LOCAL_CAPTURE_LEGACY_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOCAL_CAPTURE_SHA256_EVENT_ID_RE = /^[0-9a-f]{64}$/;
const isLocalCaptureEventId = (value: unknown): value is string =>
  typeof value === 'string' && (
    LOCAL_CAPTURE_LEGACY_UUID_RE.test(value) ||
    LOCAL_CAPTURE_SHA256_EVENT_ID_RE.test(value)
  );
const LOCAL_CAPTURE_RECEIPT_KEYS = ['expiresAt', 'id', 'kind', 'observedAt', 'v'];

const compareLocalCaptureReceiptAge = (
  left: LocalCaptureQualificationReceipt,
  right: LocalCaptureQualificationReceipt,
): number => left.expiresAt - right.expiresAt ||
  left.observedAt - right.observedAt || left.id.localeCompare(right.id, 'en-US');

const exactLocalCaptureReceipt = (
  value: unknown,
  now: number,
): value is LocalCaptureQualificationReceipt => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  const keys = Object.keys(candidate).sort();
  return keys.length === LOCAL_CAPTURE_RECEIPT_KEYS.length &&
    keys.every((key, index) => key === LOCAL_CAPTURE_RECEIPT_KEYS[index]) &&
    candidate.v === LOCAL_CAPTURE_QUALIFICATION_VERSION &&
    isLocalCaptureEventId(candidate.id) &&
    (candidate.kind === 'review' || candidate.kind === 'decline') &&
    Number.isSafeInteger(candidate.observedAt) && (candidate.observedAt as number) >= 0 &&
    Number.isSafeInteger(candidate.expiresAt) &&
    (candidate.expiresAt as number) > now &&
    (candidate.expiresAt as number) <= now + LOCAL_CAPTURE_QUALIFICATION_TTL_MS;
};

export const isLocalCaptureQualificationCandidate = (
  value: unknown,
): value is LocalCaptureQualificationCandidate => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  const keys = Object.keys(candidate).sort();
  return keys.length === 3 && keys[0] === 'id' && keys[1] === 'kind' &&
    keys[2] === 'observedAt' && isLocalCaptureEventId(candidate.id) &&
    (candidate.kind === 'review' || candidate.kind === 'decline') &&
    Number.isSafeInteger(candidate.observedAt) && (candidate.observedAt as number) >= 0;
};

/** Drop expired/malformed/ambiguous receipts and keep the newest bounded set. */
export function normalizeLocalCaptureQualifications(
  value: unknown,
  now: number = Date.now(),
): LocalCaptureQualificationReceipt[] {
  if (!Number.isSafeInteger(now) || now < 0 || !Array.isArray(value)) return [];
  const exact = value.filter((entry) => exactLocalCaptureReceipt(entry, now));
  const counts = new Map<string, number>();
  for (const entry of exact) counts.set(entry.id, (counts.get(entry.id) ?? 0) + 1);
  return exact
    .filter((entry) => counts.get(entry.id) === 1)
    .sort(compareLocalCaptureReceiptAge)
    .slice(-LOCAL_CAPTURE_QUALIFICATION_CAP);
}

/** Merge validated replay evidence without ever storing alert attributes. */
export function mergeLocalCaptureQualifications(
  current: unknown,
  candidates: readonly LocalCaptureQualificationCandidate[],
  now: number = Date.now(),
): LocalCaptureQualificationReceipt[] {
  if (!Number.isSafeInteger(now) || now < 0) {
    throw new Error('Local capture qualification clock is invalid');
  }
  if (candidates.length > LOCAL_CAPTURE_QUALIFICATION_CAP) {
    throw new Error('Local capture qualification capacity is exceeded');
  }
  const ids = new Set<string>();
  for (const candidate of candidates) {
    if (!isLocalCaptureQualificationCandidate(candidate) || ids.has(candidate.id)) {
      throw new Error('Local capture qualification identity is invalid');
    }
    ids.add(candidate.id);
  }
  const prior = new Map(
    normalizeLocalCaptureQualifications(current, now).map((receipt) => [receipt.id, receipt]),
  );
  const incoming: LocalCaptureQualificationReceipt[] = [];
  for (const candidate of candidates) {
    const existing = prior.get(candidate.id);
    if (existing && (existing.kind !== candidate.kind ||
      existing.observedAt !== candidate.observedAt)) {
      throw new Error('Local capture qualification identity conflicts');
    }
    incoming.push(existing ?? {
      v: LOCAL_CAPTURE_QUALIFICATION_VERSION,
      ...candidate,
      expiresAt: now + LOCAL_CAPTURE_QUALIFICATION_TTL_MS,
    });
    prior.delete(candidate.id);
  }
  const priorCapacity = LOCAL_CAPTURE_QUALIFICATION_CAP - incoming.length;
  const retainedPrior = priorCapacity === 0
    ? []
    : [...prior.values()]
        .sort(compareLocalCaptureReceiptAge)
        .slice(-priorCapacity);
  const result = [...retainedPrior, ...incoming].sort(compareLocalCaptureReceiptAge);
  if (incoming.some((receipt) =>
    result.filter((candidate) => candidate.id === receipt.id).length !== 1)) {
    throw new Error('Local capture qualification capacity reservation failed');
  }
  return result;
}


export interface StatementCoverageEntry {
  id: string;
  /** Stable, privacy-safe source bucket, e.g. card:credit:1234. */
  sourceKey: string;
  /** Human label derived only from masked instrument evidence. */
  label: string;
  startDate: string;
  endDate: string;
  importedAt: number;
  format: 'pdf' | 'csv';
}

/** One remembered Wallet card → account choice (see AppState.applePayCardLinks). */
export interface ApplePayCardLink {
  /** Wallet's sanitized "Card or Pass" name, exactly as captured. */
  cardOrPass: string;
  accountId: string;
  linkedAt: number;
  /**
   * Confirmed on two different accounts: Wallet names are not unique, so this
   * card's purchases always ask in Review until the person forgets it.
   */
  ambiguous?: true;
}

/** Google Play saying a plan is active: which product, and when it said so. */
export interface ProConfirmation {
  productId: string;
  confirmedAt: number;
}

export interface AppState {
  /** Device-keyed source-free learned formats; only encrypted local state retains them. */
  privateAlertFormats?: import('@/lib/private-alert-formats').PrivateAlertFormatStore;
  /**
   * Balance-chain template induction evidence: keyed digests, proof counts and
   * each account's last figures. Never message text; never in a backup.
   */
  templateInduction?: import('@/lib/template-induction').TemplateInductionStore;
  /** Legacy opt-out used only during migration. A legacy true never authorizes an upload. */
  shareAlertFormats?: boolean;
  /** Explicit response to the bank-wording disclosure. Undefined means no choice. */
  shareAlertFormatsV1?: boolean;
  /** Public bank-format shapes downloaded from the relay (re-validated on load; not backed up). */
  sharedAlertFormats?: import('@/lib/shared-alert-format-sync').SharedAlertFormatState;
  /**
   * Anonymous usage counts (usage-counts.ts): per-day counts waiting to be
   * sent, and the ids of recently auto-added rows. Device only; never in a backup.
   */
  usageCounts?: import('@/lib/usage-counts').UsageCountsStore;
  /** "Share anonymous usage counts". Undefined means on (the default). */
  shareUsageCounts?: boolean;
  /** Optional Superwall activity sharing. Only an explicit grant on this phone enables it. */
  shareProductActivity?: boolean;
  /**
   * Shared format library (docs/design/shared-format-library.md): this phone's
   * proved public skeletons, downloaded patterns, demotions. No message text;
   * never in a backup.
   */
  formatLibrary?: import('@/lib/format-library').FormatLibraryStore;
  /** "Share anonymous message patterns". Undefined means on (the default). */
  shareMessagePatterns?: boolean;
  /** Private, ledger-local names; IDs contain no user text. */
  customCategories?: CustomCategory[];
  hydrated: boolean;
  /** Accounting currency/exponent for every legacy `*Fils` integer; null only until one is chosen or imported. */
  ledgerMoney: LedgerMoneySpec | null;
  /** Encrypted, structured global alerts awaiting an explicit user decision. */
  reviewTray: AlertReviewTrayState;
  /** Source-free replay evidence for durable local review/decline qualification. */
  localCaptureQualifications?: LocalCaptureQualificationReceipt[];
  /** Durable, source-free native queue health evidence. */
  iosCaptureWarning: IosCaptureWarningState | null;
  accounts: Account[];
  transactions: Transaction[];
  budgets: Budget[];
  bills: Bill[];
  cardDues: CardDue[];
  /** Structured statement date ranges already imported; files/passwords are never retained. */
  statementCoverage: StatementCoverageEntry[];
  goals: Goal[];
  /**
   * What the person asked Wafra to do (`GoalId`), from onboarding. Named apart
   * from `goals`, which are savings goals with money in them. Optional: absent
   * on every ledger written before it existed, and nothing requires it.
   */
  wafraGoals?: GoalId[];
  /** First-run plan waiting for a real ledger currency before activation. */
  onboardingPlan: OnboardingPlanPreferences | null;
  /** Source-free first-run choices and resume position. */
  onboardingProfile: OnboardingProfile | null;
  /** Local currency explicitly observed in an imported bank alert. */
  /** ISO currency proven by captured money before deferred onboarding finalizes. */
  onboardingCurrencyEvidence: string | null;
  /** Learned merchant → category corrections, keyed by lowercased merchant. */
  merchantOverrides: Record<string, CategoryId>;
  /**
   * User-confirmed bill-pay nickname corrections. Keys combine the privacy-safe
   * bill identity with the original bank nickname, so a real merchant sharing
   * that nickname is never relabelled.
   */
  billAliases: Record<string, BillAlias>;
  /** Card/account last4 → accountId, learned from SMS. */
  accountHints: Record<string, string>;
  /** User-confirmed Google Play packages learned from notification Review. */
  trustedNotificationPackages: string[];
  /**
   * iPhone Apple Pay: Wallet "Card or Pass" name → the account the user chose
   * when confirming that card's first captured purchase. On device only:
   * never exported in a backup. Optional so older ledgers need no migration.
   */
  applePayCardLinks?: ApplePayCardLink[];
  /** Legacy provider or scoped service keys marked as NOT recurring. */
  notSubscriptions: string[];
  /**
   * Subscriptions the user told Wafra they cancelled: provider/service key →
   * the ISO date they said so. Different from `notSubscriptions` (which says
   * the pattern was never a subscription): a cancelled one IS a subscription
   * that stopped, so it leaves upcoming renewals and monthly totals but keeps
   * its history. A charge dated after the cancellation brings it back, since
   * the bank then says it is still being paid. Optional so ledgers written
   * before it existed need no migration.
   * A scoped null overrides an inherited provider-wide cancellation for just
   * that service. Legacy provider-wide keys keep their existing semantics.
   */
  cancelledSubscriptions?: Record<string, string | null>;
  /** Epoch ms of the newest SMS already scanned. */
  lastScanTs: number;
  /** Body-free, resumable progress for Android's first full history import. */
  historyImport: HistoryImportProgress | null;
  /**
   * Historical parser-repair receipt.
   *
   * This intentionally tracks PARSER_BACKFILL_VERSION, not the ordinary runtime
   * parser revision. A grammar release does not imply that years of retained SMS
   * must be re-read; only an explicit backfill-version bump does.
   */
  parserVersion?: number;
  /**
   * Recent-window re-read receipt: the PARSER_VERSION whose bounded Android
   * inbox re-read (capture.ts PARSER_RECOVERY_WINDOW_MS) completed.
   *
   * The routine scan starts after lastScanTs, so a message an older parser
   * sent to Review or refused — and that Review then lost — was never read
   * again, even by the parser that now reads it. Unlike parserVersion this is
   * never a full-inbox migration: it re-evaluates only the last two weeks
   * through the normal import pipeline, once per parser release.
   */
  recentRereadParserVersion?: number;
  /**
   * Android: the messages that are still to be read, or read again, behind the
   * scenes (inbox-catch-up.ts). Times, never a word of a message.
   */
  inboxCatchUp?: InboxCatchUp;
  /**
   * The ledger came from a file of 1.0.8 or older, which does not say what was
   * answered in Review or deleted. For messages up to this time (epoch ms) a
   * re-read of Wafra's own asks about a payment it does not find here instead
   * of adding it: the person may have said it is none.
   */
  answersUnknownUntil?: number;
  /**
   * This phone's ledger comes from 1.0.8 or older, which kept no list of what
   * was deleted. For messages up to this time (epoch ms), the last one that
   * version read, a re-read of Wafra's own asks about a payment that version
   * would have added and that is not here: the person may have deleted it.
   */
  deletionsUnknownUntil?: number;
  /**
   * Only in a backup file: the person's own answers in Review, without a word
   * of the messages. A restore moves them into Review (reviewAfterRestore).
   */
  reviewAnswers?: AlertReviewTrayState['tombstones'];
  /** Local saved-SMS repair receipt; separate from full-inbox parserVersion. */
  hydrationReparseKey?: string;
  /**
   * Receipt proving launch-only declined-row cleanup plus persisted capture/payment
   * reconciliation completed under the current hydration finalizer. This is
   * deliberately separate from parser and transfer receipts so routine relaunches
   * do not walk the entire ledger for maintenance that already persisted.
   */
  hydrationFinalizeVersion?: number;
  /**
   * Receipt for the one-time repair of stored rows a body-wide BNPL keyword
   * filed as Loan (bnpl-category-repair.ts). Hydration trusts it; a backup
   * restore always re-runs the idempotent repair instead.
   */
  bnplCategoryRepairVersion?: number;
  /**
   * Receipt proving the persisted transaction/account graph was normalized by
   * the current transfer matcher before it was saved. Missing/older values
   * fail safe by rebuilding once on hydration.
   */
  transferNormalizationVersion?: number;
  /** Exact reconciled internal-transfer ids for the matching normalization receipt. */
  transferInternalIds?: string[];
  /** Whether the first-run onboarding has completed. */
  onboarded: boolean;
  userName: string;
  appLock: boolean;
  /** Legacy answer from the 1.0.2 (431) logo prompt. Kept so old states parse; never read: logos are on by default. */
  artworkConsentV1?: boolean;
  /** Legacy backup marker. Does not authorize artwork requests. */
  onlineLogosEnabled?: boolean;
  /** With App Lock enabled, omit widget amounts even on the unlocked Home Screen. Missing means on. */
  hideWidgetAmountsWhenLocked?: boolean;
  /** Day of month the reporting month begins (salary day). 1 = calendar months. */
  monthStartDay: number;
  /** The planner never changes reporting periods or remembers hypothetical purchases. */
  paydayPlan?: { day: number; reserveFils: number; currency: string };
  /** Cached Wafra Pro entitlement supplied by the platform stores via Superwall. */
  pro: boolean;
  /**
   * Android: the product Play last confirmed as active, and when. They set how
   * long capture runs while Wafra is closed (bankNotificationAdmissionExpiresAt)
   * and are cleared with `pro`. This phone's own facts: never exported or imported.
   */
  proProductId?: string;
  proConfirmedAt?: number;
  /** Start of a bounded server grant, local to this installation; never imported or exported. */
  complimentaryIssuedAt?: number;
  /** Durable local founder grant, available only from explicitly enabled test builds. */
  founderPro: boolean;
  /**
   * Strict local-only posture. Enabling it removes every retained diagnostic
   * message body and prevents future imports from keeping raw text.
   *
   * Android capture is already local. On iOS the settings flow also disconnects
   * the Shortcuts relay, because an HTTP Shortcut cannot be called "local-only".
   */
  privateMode: boolean;
  /**
   * Explicit automatic-capture opt-out. This is separate from Private Mode:
   * on Android, Private Mode may still parse structured alerts locally while
   * dropping raw diagnostic text, whereas this flag forbids inbox collection
   * even when the OS still holds a previously granted SMS permission.
   */
  captureOptOut: boolean;
  /**
   * "Auto-add alerts from unverified bank formats". Undefined = ON (product
   * default). OFF restores review-first for every unproven format; the
   * UAE/Saudi launch grammar and certified templates are unaffected.
   */
  bestEffortAutoPost?: boolean;
  /**
   * Identities (smsKey / `t{timestamp}`) of auto-added rows the person undid.
   * Bounded; rescans and history re-reads never re-add these alerts.
   */
  bestEffortUndone?: string[];
  /** What the person deleted; see DeletedCaptures. */
  deletedCaptures?: DeletedCaptures;
  /** When the backup the person has was made: one they saved here, or the file they restored. This phone's own. */
  lastBackupAt?: number;
  /** When they put the backup reminder away ("Not now"). This phone's own. */
  backupReminderDismissedAt?: number;
  /** Rows removed because the bank contradicted them, until the person reads the notice. Device only, at most 20. */
  checkingCorrections?: CheckingCorrection[];
  /**
   * Android source selection. Optional for legacy ledgers: absence means the
   * historical behavior (both sources allowed whenever captureOptOut=false).
   */
  androidCaptureSources?: AndroidCaptureSources;
  /**
   * The nightly spend digest. Off until asked for: it is an interruption, the
   * same standing as the per-charge banner, and a finance app that pushes
   * uninvited is a finance app that gets muted along with its bill reminders.
   */
  dailySummary: boolean;
  /** Epoch ms when the free Pro trial started (first launch). */
  trialStartTs: number;
  /**
   * Parser market pack: 'AE' or 'SA' (launch-tested grammars with bank
   * registries) or 'ZZ' (the neutral pack every other country uses). NOT the
   * user's country — see `country`. Follows the country, except that an
   * AED/SAR ledger always keeps its Gulf pack, and alert evidence may move it
   * between AE and SA.
   */
  marketId: string;
  /**
   * The user's country (ISO 3166-1 alpha-2), or 'ZZ' when unknown. Defaults
   * from the device Region; changeable in onboarding and Settings. Decides
   * country conventions such as numeric date order. Optional only for ledgers
   * written before it existed; hydration always fills it.
   */
  country?: string;
  /** UI language ('en' | 'ar'). Auto-detected on first launch. */
  language: string;
  /** Whether UI language follows the OS/app locale or is explicitly pinned. */
  languagePreference?: 'system' | 'en' | 'ar';
  /** Palette choice: 'system' follows the OS, 'light'/'dark' pin it. */
  themePreference: string;
  /**
   * The banks the user said text them, by market-pack name. Optional for
   * legacy ledgers; empty means not asked or skipped. With exactly one entry
   * it names accounts that neither a sender nor an alert body could.
   */
  knownBanks?: string[];
}

/**
 * A correction a rescan makes to a row already imported. Only the fields that
 * genuinely changed are present; an absent field is left alone.
 */
export interface TxHealUpdate {
  /** Retain a live iOS Message identity when it corroborates a notification. */
  messageObservationId?: string;
  /** A source-free notification can complete an existing settlement without another ledger row. */
  repaymentLink?: {
    cardId: string;
    amountFils: number;
    notifications?: NonNullable<Transaction['cardPaymentNotifications']>;
    cashOutAccountId?: string;
    cashOutDate?: string;
    cashOutTs?: number;
  };
  /** Technical source claims; never replaces a user-facing financial field. */
  statementOccurrences?: StatementOccurrence[];
  /** Technical, appended (see Transaction.absorbedSmsKeys); applies to edited rows too. */
  absorbedSmsKeys?: string[];
  /** Exact original Message proof for the reproduced transposed receipt date. */
  sourceDateCorrection?: {
    from: string;
    to: string;
    sourceKey: string;
    observedAt: number;
    amountFils: number;
    accountId: string;
    instrument: Pick<CaptureInstrument, 'last4' | 'kind' | 'bankIdentity'>;
  };
  transferEvidence?: TransferEvidence;
  clearTransferEvidence?: true;
  /**
   * A newer reading of the same charge replaced the row: its logo markers
   * (viaProcessor, cardPurchase) are exactly that reading's, so drop the old
   * ones before this patch's own are applied.
   */
  clearLogoMarkers?: true;
  /** A proven reading of the same alert replaced the best-effort one. */
  clearBestEffort?: true;
  id: string;
  title?: string;
  category?: CategoryId;
  /**
   * The DIRECTION, when a rescan proves the old one wrong.
   *
   * A card payment imported before the parser recognized its wording landed as
   * an expense carrying a transfer hint. Healing set the hint and stopped
   * there, so the row stayed an expense — and `allocatePayments` credits
   * income-side transfers only, which meant a card the user had actually paid
   * stayed open forever. The message can never be re-imported either, because
   * its fingerprint is already known. Only a direction correction reaches it.
   */
  type?: TransactionType;
  isTransfer?: boolean;
  /** Authoritative account/card learned from the fuller SMS after a push. */
  accountId?: string;
  /** Replace the push clock/fingerprint with the bank SMS identity. */
  ts?: number;
  /** The replacing alert's own stated event clock; identity-only, like ts. */
  textClock?: number;
  /** Replacement evidence on an authoritative re-read or a push supersession. */
  captureBalanceKey?: string;
  smsKey?: string;
  viaPush?: boolean;
  /** One more app that told of this payment, see Transaction.noticeApp. Identity-only. */
  noticeApp?: string;
  /** Set by the strict Wallet binding: identity-only, like smsKey/ts. */
  walletBound?: true;
  /** This row now stands on a bank's alert and for the tap made then: clears `walletTap`. Identity-only. */
  walletTapTs?: number;
  /** See Transaction.unbooked. False clears it. Identity-only. */
  unbooked?: boolean;
  /** What the bank charged, for a tap abroad that was priced at the day's rate. Never replaces an amount the person set. */
  charge?: Pick<Transaction, 'amountFils' | 'originalAmountMinor' | 'originalCurrency' | 'originalMinorUnits' | 'originalExponent' |
    'fxRate' | 'fxRateDate' | 'fxSource'>;
  captureInstrument?: CaptureInstrument;
  cardPaymentSide?: 'debit' | 'receipt';
  paymentFlowSide?: 'funding' | 'receipt';
  billIdentity?: string;
  /** Fold guard only; see Transaction.billerAccountTail. */
  billerAccountTail?: string;
  /** See Transaction.viaProcessor. */
  viaProcessor?: PaymentProcessor;
  /** See Transaction.cardPurchase. */
  cardPurchase?: true;
  paymentInstrumentSource?: 'alert' | 'user';
  /** A source-proven ordinary credit was previously misclassified as a card payment. */
  clearCardPaymentRole?: true;
  /**
   * The stored source text, or `null` to CLEAR it.
   *
   * Clearing matters as much as setting. Source text is kept only so the
   * accuracy report can show formats the parser cannot read; once a rescan
   * reads one properly, leaving the text behind means the report goes on
   * listing a format that now works. Without a clear, that count can only ever
   * grow, and every parser improvement makes the report look worse.
   */
  raw?: string | null;
  /** The message no longer parses as a transaction (e.g. it's a statement reminder) — drop the row. */
  remove?: boolean;
  /**
   * With `remove`: a row Wafra added ("Checking", or balance-proven) that a
   * decline of the same money or a later balance contradicted. It is
   * tombstoned so no rescan adds it again, and the person is told
   * (AppState.checkingCorrections).
   */
  contradicted?: true;
}

/**
 * Payments, cards and bill reminders the person deleted, so that an inbox read
 * Wafra starts by itself does not bring them back (deleted-captures.ts).
 * Message identities and times, a bank and last digits, the company a bill is
 * from; never message text.
 */
export interface DeletedCaptures {
  /** Message identity (a row's `smsKey`) to the time it was deleted, oldest first. */
  alerts: Record<string, number>;
  /** Cards and accounts deleted whole: a message from before then must not create one again. */
  accounts: DeletedAccount[];
  /** Bills Wafra had made from a reminder: one that came before then must not make it again. */
  bills?: DeletedBill[];
  /** Those of `alerts` whose payment the bank had not booked yet. Its booking comes days later, and Wafra asks about it. */
  unbooked?: string[];
}
export type DeletedAccount = Pick<Account, 'kind' | 'cardType' | 'bankName' | 'last4'> & { at: number };
export type DeletedBill = Pick<Bill, 'title' | 'importIdentity'> & { at: number };

/** A row Wafra removed by itself because the bank contradicted it, shown once in plain words. */
export interface CheckingCorrection {
  /** When it was removed. */
  at: number;
  title: string;
  amountFils: number;
  type: TransactionType;
  date: string;
}

/**
 * One import scan, as a single applyable batch.
 *
 * Lives here rather than in store.tsx because the code that BUILDS it must be
 * testable, and store.tsx is a React module the test harness cannot transpile.
 */
export interface ImportBatchInput {
  /** Exact currency and minor-unit scale validated when this batch was planned. */
  importMoney?: LedgerMoneySpec;
  transactions: Omit<Transaction, 'id'>[];
  newAccounts: Omit<Account, 'id'>[];
  /** last4 → index into newAccounts OR existing accountId. */
  newHints: Record<string, string>;
  newDues: Omit<CardDue, 'id'>[];
  /** Fresh utility/telecom reminders learned by this same durable scan. */
  newBills?: Omit<Bill, 'id' | 'paidMonths'>[];
  /** accountRef → newest bank-quoted balance/limit figure from the scan. */
  snapshots: Record<string, { fils: number; kind: 'balance' | 'limit' | 'outstanding'; ts: number }>;
  /** accountRef → bank name learned from the SMS sender (backfill only). */
  bankNames: Record<string, string>;
  /**
   * accountRef → strongest card type learned in this scan.
   * Credit is monotonic: a statement/payment can upgrade the parser's debit
   * fallback, while a later debit-worded purchase never downgrades it.
   */
  cardTypes?: Record<string, 'credit' | 'debit'>;
  /**
   * accountRef → the credit limit a card statement printed, and when (its
   * receipt clock). Optional: older planners never send it.
   */
  creditLimits?: Record<string, { fils: number; ts: number }>;
  /** Supported local currency explicitly observed in this bank-alert batch. */
  /** ISO ledger currency proven by the imported rows, independent of parser country pack. */
  confirmedLedgerCurrency?: string;
  /**
   * True only when Android completed a scan from the beginning of the SMS
   * inbox for the current parser. Incremental scans must never set this: an
   * older backup can be restored while one is in flight, and treating that
   * partial scan as migration proof permanently strands older messages.
   */
  parserRereadComplete?: boolean;
  /**
   * Set only by a collection that re-read the whole recent window for this
   * parser (see AppState.recentRereadParserVersion); stamped atomically with
   * the rows that re-read produced.
   */
  recentRereadParserVersion?: number;
  /** What this scan left to read behind the scenes, or has read of it. */
  inboxCatchUp?: InboxCatchUpChange;
  /** Applied atomically with this page so its cursor can never outrun its rows. */
  historyImport?: HistoryImportProgress;
  lastScanTs: number;
  updates?: TxHealUpdate[];
  /**
   * Canonical source keys of possible duplicates this batch posts
   * because their Review lane was full; recorded as counted tray records.
   */
  possibleDuplicatesPosted?: string[];
  /**
   * Canonical source keys of Review questions this batch answers: an older
   * parser could not read the message, this one can, and its payment is in the
   * ledger. Closed in the same write, so it is never asked about twice.
   */
  settledReviews?: string[];
  /**
   * Anonymous usage counts of this capture (usage-counts.ts countingCaptureLedger),
   * applied in the same write as the rows. Counts only; never message content.
   */
  usage?: import('@/lib/usage-counts').UsageDelta;
}
