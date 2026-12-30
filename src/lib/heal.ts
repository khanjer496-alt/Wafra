import {
  overrideFitsDirection,
  STRUCTURAL_TITLES,
  type ParsedSms,
} from '@/lib/sms-parser';
import { readMerchantCategoryOverride } from '@/lib/categories';
import type { CategoryId, Transaction, TxHealUpdate } from '@/lib/types';
import { isCompletedCashbackCredit } from '@/lib/bank-alert-semantic-rules';
import { canonicalCaptureSourceKey } from '@/lib/capture-source-identity';
import { announcedAmount, MAX_ABSORBED_SOURCE_KEYS, validAbsorbedSourceKeys, withApp, withoutCaptureText } from '@/lib/dedupe';

/** "€20.00" of a tap, priced at the day's rate: it stands until the bank says what it charged, unless the person has set it. */
const isEstimate = (tx: Transaction): boolean =>
  (tx.fxSource === 'reference' || tx.fxSource === 'fallback') && announcedAmount(tx) === tx.amountFils && !tx.splits;

/** Recheck source-owned facts at application time; a date alone is not proof. */
export function canApplySourceDateCorrection(
  tx: Transaction,
  proof: TxHealUpdate['sourceDateCorrection'],
): boolean {
  if (!proof || tx.source !== 'sms' || tx.userEdited || tx.transferDecision ||
      tx.type !== 'income' || tx.isTransfer !== true || tx.cardPaymentSide !== 'receipt' ||
      !proof.accountId || tx.accountId !== proof.accountId || !proof.instrument || !tx.captureInstrument ||
      proof.instrument.last4 !== tx.captureInstrument.last4 || proof.instrument.kind !== tx.captureInstrument.kind ||
      proof.instrument.bankIdentity !== tx.captureInstrument.bankIdentity ||
      !/^h[a-f0-9]{64}$/.test(proof.sourceKey) || !tx.smsKey ||
      canonicalCaptureSourceKey(tx.smsKey, tx.ts) !== proof.sourceKey ||
      !Number.isSafeInteger(proof.observedAt) || proof.observedAt < 0 ||
      !Number.isFinite(new Date(proof.observedAt).getTime()) || tx.ts !== proof.observedAt ||
      !Number.isSafeInteger(proof.amountFils) || proof.amountFils <= 0 || tx.amountFils !== proof.amountFils ||
      tx.date !== proof.from || proof.from === proof.to) return false;
  const valid = (value: string): boolean => {
    if (!/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
    const time = Date.parse(`${value}T00:00:00Z`);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
  };
  return valid(proof.from) && valid(proof.to) &&
    proof.to === `${proof.from.slice(0, 4)}-${proof.from.slice(8, 10)}-${proof.from.slice(5, 7)}`;
}

/**
 * What a rescan should change about a row it has already imported.
 *
 * A message is imported once — its fingerprint is remembered, so it can never
 * arrive again. When the parser learns to read that message better, this is
 * the only path back to the row it produced. Everything the parser gains
 * afterwards reaches existing data through here or not at all.
 *
 * `rules` are the person's own category rules.
 *
 * Returns null when there is nothing to change.
 */
export function healPatch(
  prior: Transaction,
  p: Omit<ParsedSms, 'raw'> & {
    raw?: string;
    cardPaymentSide?: 'debit' | 'receipt';
  },
  rules?: Readonly<Record<string, CategoryId>>,
): TxHealUpdate | null {
  // Never re-heal a row the user corrected by hand — a rescan that undoes
  // their edit teaches them that correcting anything is pointless.
  if (prior.userEdited) return null;

  const patch: TxHealUpdate = { id: prior.id };
  const directionChanged = p.kind === 'transaction' && prior.type !== p.type;

  // Retitle rows whose old title was generic OR whose category never got past
  // "other" (that combination is where garbage titles live) — but never
  // replace a name with the generic fallback.
  if (
    p.merchant !== 'Card purchase' &&
    p.merchant !== prior.title &&
    (prior.title === 'Card purchase' ||
      prior.category === 'other' ||
      /(?:https?:|www\.|\b\d{7,}\b|@)/i.test(prior.title))
  ) {
    patch.title = p.merchant;
  }
  // Older business payouts could already have the right direction/category,
  // but still carry a generic transfer title. Clearing isTransfer alone then
  // leaves them eligible for equal-value own-account pairing. When rereading
  // the exact source proves a named business payer, retain that identity too.
  // Never infer income from a merchant name or overwrite a user-owned title.
  if (
    !prior.titleEdited &&
    prior.type === 'income' &&
    STRUCTURAL_TITLES.has(prior.title.trim()) &&
    p.kind === 'transaction' && p.type === 'income' &&
    p.categoryGuess === 'business' && p.categoryDeliberate &&
    !p.categoryPinned && !p.transferHint &&
    p.merchant.trim().length > 0 && !STRUCTURAL_TITLES.has(p.merchant.trim())
  ) {
    patch.title = p.merchant;
  }
  if (directionChanged) {
    patch.type = p.type;
    // Direction and category are one parser conclusion. Keeping an old
    // groceries category on a newly recognized refund (or Business on a
    // newly recognized purchase) makes the healed row internally impossible.
    patch.category = p.categoryGuess;
    if (p.merchant !== 'Card purchase' && p.merchant !== prior.title) {
      patch.title = p.merchant;
    }
    if (prior.isTransfer !== p.transferHint) patch.isTransfer = p.transferHint;
  }
  if (prior.category === 'other' && p.categoryGuess !== 'other' && !prior.isTransfer) {
    patch.category = p.categoryGuess;
  }
  // An income-only category on an expense (or the reverse) cannot even be
  // rendered by the entry sheet for that direction. Earlier vocabulary read
  // words such as "salary" out of an outgoing payee and stored an impossible
  // expense/Salary pair. Direction compatibility is stronger evidence than a
  // low-confidence fallback, so a reread may repair this to Other while still
  // preserving every user-edited row through the guard above.
  if (
    !overrideFitsDirection(prior.category, p.type) &&
    prior.category !== p.categoryGuess
  ) {
    patch.category = p.categoryGuess;
  }
  // A category the parser is now DELIBERATE about, disagreeing with what is
  // stored. Healing only out of `other` was not enough: the expensive mistakes
  // are the confidently wrong ones. Grubtech sells a POS system to restaurants
  // and matched a food rule, so 55 charges of AED 1,295.63 sat in Dining —
  // AED 1,295 a month against a dining budget, and a software subscription the
  // Subscriptions tab could never show because `dining` is not a subscription
  // category. Correcting the rule reached none of them: those rows say
  // `dining`, not `other`, so nothing above touches them.
  //
  // Three guards make this safe to run over an entire ledger. `userEdited`
  // returned at the top, so a hand-corrected row is untouchable. `deliberate`
  // means a NAMED rule matched, never the fallback — a vocabulary tweak cannot
  // sweep rows it was not written for. And `other` is excluded as a
  // destination: transfers and card settlements are deliberately `other`, and
  // a row that already knows what it is must never be demoted to that.
  if (
    p.categoryDeliberate &&
    p.categoryGuess !== 'other' &&
    p.categoryGuess !== prior.category &&
    !prior.isTransfer &&
    !p.transferHint
  ) {
    patch.category = p.categoryGuess;
  }
  // Explicit refund/offset income belongs in Other, not Business. This is
  // source evidence about income, unlike an uncertain expense fallback.
  if (p.kind === 'transaction' && p.type === 'income' && p.categoryGuess === 'other' &&
    p.categoryDeliberate && !p.categoryPinned && !p.transferHint && prior.category !== 'other') {
    patch.category = 'other';
  }
  // Remember-for-future rules are defaults for NEW rows. Apply-all changes
  // existing rows in the store immediately; a rescan cannot widen that choice.
  // Only an incompatible old category needs a neutral repair after a genuine
  // parser direction correction, never the future-only pinned category.
  //
  // The same holds for a rule under the name this row has here. "SIMBA SUPERMARKET 048812 → Education" is not taken
  // back because the reader now says "SIMBA SUPERMARKET". A row still under Other was nobody's choice.
  const rule = p.kind === 'transaction' && !directionChanged ? readMerchantCategoryOverride(rules, prior.title, prior.type) : undefined;
  const ruled = p.categoryPinned || (rule !== undefined && (prior.category !== 'other' || rule === 'other'));
  if (ruled) {
    if (!overrideFitsDirection(prior.category, patch.type ?? prior.type)) patch.category = 'other';
    else delete patch.category;
  }
  if (p.transferHint && !prior.isTransfer) patch.isTransfer = true;
  if (p.paymentFlowSide && prior.paymentFlowSide !== p.paymentFlowSide) {
    patch.paymentFlowSide = p.paymentFlowSide;
  }
  // Older parser versions marked every "towards instant transfer" debit as a
  // bill-payment funding leg before seeing any receipt. That role is now
  // inferred only when a matching receipt exists. Clear the stale parser role
  // on a reread so ordinary transfers return to normal transfer accounting.
  if (
    prior.paymentFlowSide === 'funding' &&
    p.paymentFlowSide === undefined &&
    p.kind === 'transaction' &&
    p.type === 'expense' &&
    p.transferHint &&
    /^(?:Outgoing|Bank) transfer$/i.test(p.merchant)
  ) {
    patch.clearCardPaymentRole = true;
  }
  if (p.billIdentity && prior.billIdentity !== p.billIdentity) {
    patch.billIdentity = p.billIdentity;
  }
  // The biller's customer-number tail a settlement states: a payment-flow
  // fold guard only (Transaction.billerAccountTail), set, never cleared.
  if (p.billerAccountTail && /^\d{4}$/.test(p.billerAccountTail) &&
    prior.billerAccountTail !== p.billerAccountTail) {
    patch.billerAccountTail = p.billerAccountTail;
  }
  // The payment service before the payee's star: a logo-privacy marker only
  // (Transaction.viaProcessor), set, never cleared.
  if (p.viaProcessor && prior.viaProcessor !== p.viaProcessor) {
    patch.viaProcessor = p.viaProcessor;
  }
  // Instrument provenance is deliberately NOT inferred here. `healPatch`
  // understands parser fields but not whether account resolution was unique;
  // import-plan adds the marker only after it has proved one account.
  // Older parser versions marked every inbound remittance as a transfer and
  // therefore removed genuine external money from Income. Inbound account
  // transfers now stay countable unless ledger pairing finds the matching
  // outgoing leg; a reparse must clear the stale flag as well as fixing new
  // imports. Card payments remain transfers on their dedicated branch.
  if (
    prior.isTransfer &&
    p.kind === 'transaction' &&
    p.type === 'income' &&
    !p.transferHint
  ) {
    patch.isTransfer = false;
  }

  if (p.raw && isCompletedCashbackCredit(p.raw, { ...p, raw: p.raw })) {
    // A completed cashback is a named credit, not an unnamed transfer that
    // equal-value pairing may consume. A user-pinned name still wins.
    if (prior.titleEdited) delete patch.title;
    else if (prior.title !== 'Cashback') patch.title = 'Cashback';
    if (prior.cardPaymentSide !== undefined || prior.paymentFlowSide !== undefined ||
        prior.paymentInstrumentSource !== undefined) {
      patch.clearCardPaymentRole = true;
    }
  }

  // A card payment whose wording the parser did not recognize was imported as
  // an EXPENSE carrying a transfer hint. Nothing downstream could use it:
  // `allocatePayments` credits income-side transfers only, so the statement
  // stayed open and the app went on calling a paid card overdue. Setting the
  // hint alone — which is all this did — never reached that.
  if (p.kind === 'cardPayment') {
    if (prior.type !== 'income') patch.type = 'income';
    if (!prior.isTransfer) patch.isTransfer = true;
    if (p.cardPaymentSide && prior.cardPaymentSide !== p.cardPaymentSide) {
      patch.cardPaymentSide = p.cardPaymentSide;
    }
  }

  // PayPal's notice named the shop (notice-copies.ts). The bank's own words, read again, do not turn "Zalando" back
  // into "PayPal Europe".
  if (!directionChanged && validAbsorbedSourceKeys(prior.absorbedSmsKeys).some((key) => key.startsWith('s'))) {
    delete patch.title;
    delete patch.category;
    // Nor the shop's purchase into the transfer that the text alone would be.
    if (patch.isTransfer === true && !STRUCTURAL_TITLES.has(prior.title)) delete patch.isTransfer;
  }

  // An exact re-read can remove a category inferred from the bank's channel,
  // but cannot infer a payment's purpose from its amount or generic title alone.
  if (prior.title === 'Account debit' && prior.category === 'telecom' &&
      p.kind === 'transaction' && p.merchant === 'Account debit' && p.type === 'expense' &&
      p.categoryGuess === 'other' && !ruled && !p.transferHint &&
      p.raw && /\b(?:internet|online|mobile|digital|telephone)\s+banking\b/i.test(p.raw)) {
    patch.category = 'other';
  }

  // Keep the raw message on rows the parser still cannot read, so the accuracy
  // report has something to show. Only when it is still low-confidence AFTER
  // everything above, and only if it is not already stored.
  const titleAfter = patch.title ?? prior.title;
  const catAfter = patch.category ?? prior.category;
  const typeAfter = patch.type ?? prior.type;
  const transferAfter = patch.isTransfer ?? prior.isTransfer;
  const stillLow =
    typeAfter === 'expense' &&
    !p.transferHint &&
    !transferAfter &&
    (titleAfter === 'Card purchase' || (titleAfter === 'Account debit' && catAfter === 'other') ||
      (catAfter === 'other' && !p.categoryDeliberate && !STRUCTURAL_TITLES.has(titleAfter)));
  // A re-read that proves a card purchase marks it (Transaction.cardPurchase),
  // only for the title this reading produced. Added, never cleared.
  if (p.cardPurchase === true && !prior.cardPurchase && typeAfter === 'expense' && titleAfter === p.merchant) {
    patch.cardPurchase = true;
  }
  if (stillLow) {
    // A best-effort row (or reading) never keeps message text.
    if (!prior.raw && p.raw && !p.bestEffort && !prior.bestEffort) patch.raw = p.raw.slice(0, 300);
  } else if (prior.raw && !p.categoryPinned) {
    // The row is readable now — a name, a category, or a direction correction
    // landed above. Drop the source text, or the accuracy report keeps offering
    // this format for the user to send in long after the parser learned it.
    //
    // NOT when the only thing making it readable is the user's own merchant
    // rule. `categoryDeliberate` is true for a pin exactly as it is for a
    // vocabulary rule, so `stillLow` reads a pinned row as understood and this
    // branch deleted its raw text — which is the ONLY path any later release
    // has back to an already-imported row, since heal can rewrite a row but
    // never delete one. It fired on every pinned row on the first launch after
    // c79a2d6 stopped `setMerchantOverride` stamping `userEdited` (which had
    // returned null at the top of this function and kept the raw by accident),
    // and it fired hardest where it hurt most: a pinned row is by definition
    // one the parser could not categorise, so it is one of the rows most
    // likely to be carrying raw in the first place. The parser has still not
    // learned this format — the user papered over it merchant by merchant —
    // so the accuracy report is right to go on offering it.
    patch.raw = null;
  }

  return Object.keys(patch).length > 1 ? patch : null;
}

/**
 * Apply a patch to the row it belongs to.
 *
 * Every caller of `healPatch` needs this, and for a while each one wrote its
 * own version. They drifted: the launch-time re-parse in the store set the
 * transfer flag on a card payment but never the direction, so a card the user
 * had paid stayed open — the exact bug `healPatch` was written to fix, still
 * live on the path that runs most often. One function so there is nothing left
 * to drift.
 *
 * `remove` is not handled here; a caller drops those rows before applying.
 */
export function applyHealPatch(tx: Transaction, patch: TxHealUpdate): Transaction {
  const noticeApp = withApp(tx.noticeApp, patch.noticeApp);
  const claims = patch.statementOccurrences ? [...new Map([
    ...(tx.statementOccurrences ?? []), ...patch.statementOccurrences,
  ].map((claim) => [`${claim.importId}:${claim.rowIndex}`, claim])).values()] : tx.statementOccurrences;
  if (claims && claims.length > 64) throw new Error('Statement occurrence claim capacity exceeded');
  // Absorbed Message identities only ever accumulate, bounded and validated.
  const absorbed = patch.absorbedSmsKeys
    ? [...new Set([...validAbsorbedSourceKeys(tx.absorbedSmsKeys), ...validAbsorbedSourceKeys(patch.absorbedSmsKeys)])]
      .slice(0, MAX_ABSORBED_SOURCE_KEYS)
    : undefined;
  const absorbedChanged = absorbed !== undefined && JSON.stringify(absorbed) !== JSON.stringify(tx.absorbedSmsKeys ?? []);

  // This evidence class admits exactly one field. Never smuggle unrelated
  // account, ownership, source identity or classification edits with it.
  if (patch.sourceDateCorrection) {
    // Absorbed identities merged into this patch are technical and still land.
    const identified = absorbedChanged ? { ...tx, absorbedSmsKeys: absorbed } : tx;
    return patch.id === tx.id && canApplySourceDateCorrection(tx, patch.sourceDateCorrection)
      ? { ...identified, date: patch.sourceDateCorrection.to }
      : identified;
  }
  // Planning and applying are separated by inbox/relay I/O. A user can edit
  // the row in that gap, so the apply boundary must enforce the pin again
  // even when the patch was valid for the older snapshot.
  if (tx.userEdited) {
    // Exact retained-message identity is not a parser opinion and prevents a
    // later history import from pairing another event to this same live row.
    // Promote only those technical fields; every user-facing correction stays
    // pinned byte-for-byte.
    const nextViaPush = patch.viaPush === undefined ? tx.viaPush : patch.viaPush || undefined;
    if (
      (patch.ts === undefined || patch.ts === tx.ts) &&
      (patch.textClock === undefined || patch.textClock === tx.textClock) &&
      (patch.captureBalanceKey === undefined || patch.captureBalanceKey === tx.captureBalanceKey) &&
      (patch.smsKey === undefined || patch.smsKey === tx.smsKey) &&
      (patch.captureInstrument === undefined ||
        JSON.stringify(patch.captureInstrument) === JSON.stringify(tx.captureInstrument)) &&
      nextViaPush === tx.viaPush &&
      (patch.walletBound === undefined || tx.walletBound === true) &&
      (patch.walletTapTs === undefined || (patch.walletTapTs === tx.walletTapTs && tx.walletTap === undefined)) &&
      (patch.unbooked === undefined || patch.unbooked === (tx.unbooked === true)) &&
      noticeApp === tx.noticeApp &&
      !(patch.charge && isEstimate(tx)) &&
      JSON.stringify(claims) === JSON.stringify(tx.statementOccurrences) &&
      !absorbedChanged
    ) {
      return tx;
    }
    const identified: Transaction = { ...tx, ...(patch.charge && isEstimate(tx) ? patch.charge : {}) };
    if (claims) identified.statementOccurrences = claims;
    if (absorbedChanged) identified.absorbedSmsKeys = absorbed;
    if (patch.walletBound === true) identified.walletBound = true;
    if (patch.walletTapTs !== undefined) {
      identified.walletTapTs = patch.walletTapTs;
      delete identified.walletTap;
    }
    if (patch.unbooked === true) identified.unbooked = true;
    if (patch.unbooked === false) delete identified.unbooked;
    if (patch.ts !== undefined) identified.ts = patch.ts;
    if (patch.textClock !== undefined) identified.textClock = patch.textClock;
    if (patch.captureBalanceKey !== undefined) identified.captureBalanceKey = patch.captureBalanceKey;
    if (patch.smsKey !== undefined) identified.smsKey = patch.smsKey;
    if (patch.captureInstrument !== undefined) identified.captureInstrument = patch.captureInstrument;
    if (patch.viaPush !== undefined) identified.viaPush = nextViaPush;
    if (patch.noticeApp !== undefined) identified.noticeApp = noticeApp;
    else if (patch.viaPush === false) delete identified.noticeApp;
    // The side follows the retained Message identity. Keeping the original
    // notification's side would consume a second real same-side Message as
    // the opposite leg of this edited repayment.
    if (tx.source === 'sms' && tx.viaPush && tx.notificationObservationId && !tx.smsKey &&
        tx.type === 'income' && tx.isTransfer && tx.cardPaymentSide && !tx.transferDecision &&
        patch.viaPush === false && patch.smsKey && patch.cardPaymentSide) {
      identified.cardPaymentSide = patch.cardPaymentSide;
      if (patch.messageObservationId) identified.messageObservationId = patch.messageObservationId;
    }
    return identified;
  }
  const next: Transaction = { ...tx, ...(patch.charge && isEstimate(tx) ? patch.charge : {}) };
  if (patch.title !== undefined) next.title = patch.title;
  if (patch.category !== undefined) next.category = patch.category;
  if (patch.type !== undefined) next.type = patch.type;
  if (patch.isTransfer !== undefined) next.isTransfer = patch.isTransfer;
  if (patch.accountId !== undefined) next.accountId = patch.accountId;
  if (patch.ts !== undefined) next.ts = patch.ts;
  if (patch.textClock !== undefined) next.textClock = patch.textClock;
  if (patch.captureBalanceKey !== undefined) next.captureBalanceKey = patch.captureBalanceKey;
  if (patch.smsKey !== undefined) next.smsKey = patch.smsKey;
  if (patch.messageObservationId !== undefined) next.messageObservationId = patch.messageObservationId;
  if (patch.captureInstrument !== undefined) next.captureInstrument = patch.captureInstrument;
  if (patch.viaPush !== undefined) next.viaPush = patch.viaPush || undefined;
  // The row stands on the bank's text now, not on an app's notice. The plan says when it still knows that app.
  if (patch.noticeApp !== undefined) next.noticeApp = noticeApp;
  else if (patch.viaPush === false) delete next.noticeApp;
  if (patch.walletBound === true) next.walletBound = true;
  if (patch.walletTapTs !== undefined) {
    next.walletTapTs = patch.walletTapTs;
    delete next.walletTap;
  }
  if (patch.unbooked === true) next.unbooked = true;
  if (patch.unbooked === false) delete next.unbooked;
  if (patch.cardPaymentSide !== undefined) next.cardPaymentSide = patch.cardPaymentSide;
  const link = patch.repaymentLink;
  if (link && !tx.transferDecision && !tx.reviewConfirmed && !tx.bestEffort &&
      next.source === 'sms' && next.type === 'income' && next.isTransfer && next.cardPaymentSide &&
      next.accountId === link.cardId && next.amountFils === link.amountFils &&
      (!next.cashOutAccountId || !link.cashOutAccountId || next.cashOutAccountId === link.cashOutAccountId)) {
    if (link.notifications) next.cardPaymentNotifications = { ...next.cardPaymentNotifications, ...link.notifications };
    // A receipt may identify the bank, but only the verified debit can date
    // the withdrawal. A later receipt or retry cannot replace a proved clock.
    const debit = !link.notifications || !!link.notifications.debit;
    if (link.cashOutAccountId && link.cashOutDate && next.cashOutTs === undefined &&
        (!next.cashOutAccountId || debit)) {
      next.cashOutAccountId = link.cashOutAccountId;
      next.cashOutDate = link.cashOutDate;
      if (debit && link.cashOutTs !== undefined && Number.isSafeInteger(link.cashOutTs) &&
          link.cashOutTs > 0 && Number.isFinite(new Date(link.cashOutTs).getTime())) {
        next.cashOutTs = link.cashOutTs;
      }
    }
  }
  if (patch.paymentFlowSide !== undefined) next.paymentFlowSide = patch.paymentFlowSide;
  if (patch.billIdentity !== undefined) next.billIdentity = patch.billIdentity;
  if (patch.billerAccountTail !== undefined) next.billerAccountTail = patch.billerAccountTail;
  if (patch.clearLogoMarkers) {
    delete next.viaProcessor;
    delete next.cardPurchase;
  }
  if (patch.viaProcessor !== undefined) next.viaProcessor = patch.viaProcessor;
  if (patch.cardPurchase === true) next.cardPurchase = true;
  if (patch.paymentInstrumentSource !== undefined) {
    next.paymentInstrumentSource = patch.paymentInstrumentSource;
  }
  if (patch.clearCardPaymentRole) {
    delete next.cardPaymentSide;
    delete next.cashOutAccountId;
    delete next.cashOutDate;
    delete next.cashOutTs;
    delete next.paymentFlowSide;
    delete next.paymentInstrumentSource;
  }
  if (patch.transferEvidence !== undefined) next.transferEvidence = patch.transferEvidence;
  if (patch.clearTransferEvidence) delete next.transferEvidence;
  if (claims) next.statementOccurrences = claims;
  if (absorbedChanged) next.absorbedSmsKeys = absorbed;
  if (patch.clearBestEffort) delete next.bestEffort;
  if (patch.raw !== undefined) {
    if (patch.raw === null) return withoutCaptureText(next);
    else next.raw = patch.raw;
  }
  return next;
}

/**
 * Apply a planned rescan batch to the ledger as it exists now. Planning may
 * have happened before a hand edit, so both destructive removals and ordinary
 * patches re-check the current row's user pin at this boundary.
 */
export function applyHealUpdates(
  transactions: Transaction[],
  updates: TxHealUpdate[],
): Transaction[] {
  if (updates.length === 0) return transactions;
  const patches = new Map<string, TxHealUpdate>();
  for (const update of updates) {
    const prior = patches.get(update.id);
    const claims = [...(prior?.statementOccurrences ?? []), ...(update.statementOccurrences ?? [])];
    const absorbed = [...(prior?.absorbedSmsKeys ?? []), ...(update.absorbedSmsKeys ?? [])];
    // materializeImportBatch writes `accountId: undefined` on every patch; an
    // undefined field is absent, or a claim-only patch replaced the real heal.
    const claimOnly = (update.statementOccurrences !== undefined || update.absorbedSmsKeys !== undefined) &&
      Object.entries(update).every(([key, value]) => value === undefined || key === 'id' ||
        key === 'statementOccurrences' || key === 'absorbedSmsKeys');
    patches.set(update.id, {
      // A claim-only patch adds its claims to the earlier patch; its undefined
      // fields must not blank that patch's real ones (an account move).
      ...(claimOnly && prior
        ? { ...prior, id: update.id }
        : update),
      ...(claims.length ? { statementOccurrences: claims } : {}),
      ...(absorbed.length ? { absorbedSmsKeys: absorbed } : {}),
    });
  }
  const correctedSources = new Map<string, number>();
  for (const update of updates) {
    if (update.sourceDateCorrection) correctedSources.set(update.sourceDateCorrection.sourceKey, 0);
  }
  if (correctedSources.size) {
    // A source collision introduced after planning invalidates its uniqueness.
    for (const tx of transactions) {
      const key = tx.smsKey ? canonicalCaptureSourceKey(tx.smsKey, tx.ts) : '';
      if (correctedSources.has(key)) correctedSources.set(key, correctedSources.get(key)! + 1);
    }
  }
  const next: Transaction[] = [];
  let changed = false;
  for (const transaction of transactions) {
    const patch = patches.get(transaction.id);
    if (patch?.sourceDateCorrection && correctedSources.get(patch.sourceDateCorrection.sourceKey) !== 1) {
      next.push(transaction);
      continue;
    }
    if (patch?.remove && !patch.sourceDateCorrection && !transaction.userEdited && !transaction.transferDecision) {
      changed = true;
      continue;
    }
    if (!patch) {
      next.push(transaction);
      continue;
    }
    const healed = applyHealPatch(transaction, patch);
    if (healed !== transaction) changed = true;
    next.push(healed);
  }
  return changed ? next : transactions;
}
