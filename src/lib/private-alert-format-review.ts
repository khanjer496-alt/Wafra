/**
 * Convert a private format match into source-owned Review facts, and, for a
 * format the person taught from a received message, into one auto-added row
 * marked "Auto-added — check". Model output never reaches this module.
 */
import { applyAiSourceReview, preparePrivateFormatSourceReview } from '@/lib/ai-alert-source-contract';
import {
  bestEffortAutoPostEnabled, eventCorroboratesDebit, isAbsentAlertSender, isGloballyVetoedMoneyWording, isUnaccountedDebit, isUnverifiedAlertSender,
  namesOwnInstrumentTail, namesReaderInstrument,
} from '@/lib/best-effort-autopost';
import type { CategoryId } from '@/lib/types';
import { namesMaskedTail, possibleTransactionRefusal } from '@/lib/possible-transaction';
import type { ParsedSms } from '@/lib/sms-parser';
import { suggestUniversalCategory } from '@/lib/universal-categorization';
import { normalizeAlertText } from '@/lib/alert-draft';
import { getActiveCountry } from '@/lib/country';
import { detectLaunchMarketFromAlert, detectLaunchMarketFromSender, ledgerCurrencyExponent, pinnedLedgerCurrencyCode } from '@/lib/markets';
import type { LearnedFields } from '@/lib/learned-alert-formats';
import type { UniversalBankEvent, UniversalParseContext } from '@/lib/universal-types';
import { extractUniversalDates } from '@/lib/universal-dates';
import { privateAlertSourceDateContext } from '@/lib/private-alert-teaching';

/** Private formats can fill missing facts in financial Review, including a
 * known purchase/transfer family. They never override an already parsed row. */
export const canEnrichPrivateFormatReview = (event: UniversalBankEvent): boolean =>
  event.decision === 'review' && ['unknown', 'purchase', 'transfer', 'cash-withdrawal', 'refund', 'fee', 'utility', 'recurring-payment'].includes(event.family) &&
  !['failed', 'future', 'informational'].includes(event.status) &&
  (event.direction === 'unknown' || event.merchant.evidence === 'missing' || event.transactionDate.evidence === 'missing');

interface PrivateAlertReviewMatch {
  kind: 'prefill';
  fields: LearnedFields;
  /** Opaque matching metadata remains ephemeral; never put it in a Review event. */
  templateId: string;
  /** Only a 'taught' format; see private-alert-formats.ts. */
  autoAdd?: boolean;
  /** A little-proven shared-library pattern: added marked "Checking" until this phone's evidence settles it. */
  checking?: boolean;
}
interface PrivateAlertReviewContext {
  country?: string | null;
  dateOrder?: UniversalParseContext['dateOrder'];
  routedMarket?: string | null;
  launchRoute?: boolean;
}

const sourceCalendars = (source: string): string[] => [...source.matchAll(
  /\p{N}{1,4}(?:[/.-]\p{N}{1,4}){2}|\p{N}{1,2}[-\s]+\p{L}{3,12}[-\s]+\p{N}{4}|\p{L}{3,12}\.?\s+\p{N}{1,2},?\s+\p{N}{4}/gu,
)].map(match => match[0]);

export function privateAlertFormatReviewEvent(
  source: string,
  sender: string,
  observedAt: number,
  match: PrivateAlertReviewMatch,
  context: PrivateAlertReviewContext = {},
): UniversalBankEvent | null {
  try {
    const country = context.country === undefined ? getActiveCountry() : context.country;
    if (context.launchRoute || ['AE', 'SA'].includes(context.routedMarket ?? '') || country === 'AE' || country === 'SA' ||
      detectLaunchMarketFromSender(sender) || detectLaunchMarketFromAlert(source, sender) || match?.kind !== 'prefill') return null;
    const fields = match.fields;
    if (!fields || !Number.isSafeInteger(fields.amountMinor) || fields.amountMinor <= 0 ||
      !['debit', 'credit'].includes(fields.direction)) return null;
    const sourceContext = privateAlertSourceDateContext(source, sender, { ...context, country });
    const parseContext = { sender, observedAt, dateOrder: sourceContext.dateOrder ?? undefined };
    const prepared = preparePrivateFormatSourceReview(source, parseContext, match);
    if (!prepared) return null;
    const alreadyRead = (name: string) => prepared.request.schema.fields.some(field => field.name === name && 'choices' in field);
    const proposal = { amountId: 'none', family: 'unknown', merchantQuote: alreadyRead('merchantQuote') ? 'none' : '',
      dateQuote: alreadyRead('dateQuote') ? 'none' : '' };
    let event = applyAiSourceReview(prepared, proposal);
    if (!event || event.amount.evidence !== 'explicit' || !event.amount.value ||
      [event.statementTotal, event.minimumDue, event.creditLimit, event.dueDate, event.statementDate]
        .some(field => field.evidence !== 'missing') ||
      event.amount.value.currency !== fields.currency || event.amount.value.exponent !== fields.exponent ||
      event.amount.value.minorUnits !== String(fields.amountMinor)) return null;
    // The learned role does not overrule an explicit source direction.
    if (event.direction !== 'unknown' && event.direction !== fields.direction) return null;
    // The person's own payee words win over the parser's reading of them
    // ("MERCADONA", not "MERCADONA aceptada"); the matcher already proved
    // they appear in this message at the learned slot.
    let learnedMerchant: string | null = null;
    if (fields.merchant !== undefined) {
      if (typeof fields.merchant !== 'string' || !fields.merchant || source.indexOf(fields.merchant) < 0 ||
        source.indexOf(fields.merchant) !== source.lastIndexOf(fields.merchant)) return null;
      if (event.merchant.evidence === 'missing') proposal.merchantQuote = fields.merchant;
      else if (event.merchant.evidence !== 'explicit' || event.merchant.value !== fields.merchant) learnedMerchant = fields.merchant;
    }
    if (fields.date !== undefined) {
      if (typeof fields.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(fields.date)) return null;
      if (event.transactionDate.evidence !== 'missing') {
        if (event.transactionDate.evidence !== 'explicit' || event.transactionDate.value !== fields.date) return null;
      } else {
        const candidates = sourceCalendars(source).filter(quote => {
          const parsed = extractUniversalDates('Transaction date: ' + normalizeAlertText(quote), parseContext, []).transactionDate;
          return parsed.evidence === 'explicit' && parsed.value === fields.date;
        });
        if (candidates.length !== 1) return null;
        proposal.dateQuote = candidates[0];
      }
    }
    event = applyAiSourceReview(prepared, proposal);
    if (!event) return null;
    if (learnedMerchant) {
      const at = source.indexOf(learnedMerchant);
      event.merchant = { value: learnedMerchant, evidence: 'explicit', spans: [{ start: at, end: at + learnedMerchant.length }],
        alternatives: [], issues: [] };
    }
    const fixedProvenance = (issues: string[]) => [...new Set(issues.filter(issue => issue !== 'ai-proposed'))];
    for (const field of [event.amount, event.merchant, event.transactionDate]) field.issues = fixedProvenance(field.issues);
    event.issues = [...fixedProvenance(event.issues), 'learned-format'];
    if (event.direction === 'unknown') {
      // Human-confirmed template semantics are a proposal, never proof of completion.
      event.direction = fields.direction;
      event.status = 'unknown';
    }
    event.decision = 'review';
    return event;
  } catch {
    return null;
  }
}

const localDay = (time: number): string | null => {
  const date = new Date(time);
  if (!Number.isFinite(date.getTime())) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

/**
 * "Teach once": an exact match of a format the person taught from a received
 * message is added to the ledger with the "Auto-added — check" marker.
 *
 * Exact means the matcher's own contract (same sender, the same fixed words,
 * the amount found verbatim at its learned slot, a currency from the closed
 * list) plus the shared non-transaction wording filters, the auto-add
 * setting, the pinned ledger currency and a date that is not in the future.
 * Anything short of that returns null and the message waits in Review with
 * the learned reading pre-filled. A validated (Teach screen) or community
 * shape never posts, and nothing here reads model output.
 */
export function privateAlertFormatPosting(
  source: string,
  sender: string,
  observedAt: number,
  match: PrivateAlertReviewMatch,
  context: PrivateAlertReviewContext & { overrides?: Record<string, CategoryId> } = {},
): (ParsedSms & { learnedFormatId: string }) | null {
  try {
    if (match?.kind !== 'prefill' || match.autoAdd !== true || !/^(?:pf|lb)_[a-f0-9]{64}$/u.test(match.templateId) ||
      !bestEffortAutoPostEnabled()) return null;
    const ledgerCurrency = pinnedLedgerCurrencyCode();
    const fields = match.fields;
    if (!ledgerCurrency || fields.currency !== ledgerCurrency || fields.exponent !== ledgerCurrencyExponent()) return null;
    if (possibleTransactionRefusal(source, sender, { country: context.country ?? null })) return null;
    // Taught and induced formats never outrank the global money vetoes either.
    if (isGloballyVetoedMoneyWording(source)) return null;
    // A message with no sender (iPhone History) can copy any layout; it is
    // added only when it names the reader's own masked card or account. A
    // credit's tail may be the payer's, so only the own-tail rule counts there.
    // Wafra's own transport labels carry no issuer either (isAbsentAlertSender).
    if (isAbsentAlertSender(sender) && !namesOwnInstrumentTail(source, fields.direction) &&
      !(fields.direction === 'debit' && namesMaskedTail(source))) return null;
    const event = privateAlertFormatReviewEvent(source, sender, observedAt, match, context);
    if (!event) return null;
    // A taught format never outranks the posting safety rule every other
    // route shares: from no sender, or a phone number, e-mail or generic
    // header, a credit names the reader's own tail and a debit is not an
    // unaccounted debit (a payee's tail or a "wasn't you? call" hook alone).
    if ((isAbsentAlertSender(sender) || isUnverifiedAlertSender(sender)) && (fields.direction === 'credit'
      ? !namesReaderInstrument(source, 'credit')
      : isUnaccountedDebit(source, sender, event.instrument.evidence === 'explicit' ? event.instrument.value?.last4 : null,
        () => eventCorroboratesDebit(source, event)))) return null;
    if (event.amount.evidence !== 'explicit' || !event.amount.value ||
      event.amount.value.minorUnits !== String(fields.amountMinor) || event.amount.value.currency !== fields.currency ||
      (event.direction !== 'debit' && event.direction !== 'credit') || event.direction !== fields.direction ||
      ['failed', 'future', 'informational'].includes(event.status) || event.issues.includes('unsettled-credit-not-posting')) return null;
    const amountFils = Number(fields.amountMinor);
    if (!Number.isSafeInteger(amountFils) || amountFils <= 0) return null;
    const date = event.transactionDate.evidence === 'explicit' ? event.transactionDate.value : null;
    const today = localDay(observedAt);
    if (date && (!today || date > today)) return null;
    const type = fields.direction === 'credit' ? 'income' as const : 'expense' as const;
    const transfer = event.family === 'transfer';
    const suggestion = suggestUniversalCategory(event, { type, overrides: context.overrides ?? {} });
    const merchant = (event.merchant.evidence === 'explicit' ? event.merchant.value?.trim() : '') ||
      (transfer || event.family === 'unknown'
        ? type === 'income' ? 'Incoming transfer' : 'Account debit'
        : event.family === 'cash-withdrawal' ? 'ATM withdrawal'
          : event.family === 'refund' ? 'Refund' : 'Card purchase');
    const instrument = event.instrument.evidence === 'explicit' ? event.instrument.value : null;
    const market = context.country && /^[A-Z]{2}$/u.test(context.country) ? context.country : 'ZZ';
    return {
      kind: 'transaction',
      type,
      amountFils,
      currency: ledgerCurrency,
      merchant: transfer ? (type === 'income' ? 'Incoming transfer' : 'Outgoing transfer') : suggestion.merchant || merchant,
      date,
      dueDay: null,
      minDueFils: null,
      card: instrument?.last4 ? { last4: instrument.last4, kind: instrument.kind === 'account' ? 'account' : 'unknown' } : null,
      reference: null,
      transferHint: transfer,
      snapshotFils: null,
      snapshotKind: null,
      categoryGuess: transfer ? 'other' : suggestion.category,
      categoryDeliberate: !transfer && !suggestion.needsReview,
      bestEffort: { v: 1, format: `${match.checking === true && /^lb_/u.test(match.templateId) ? 'checking' : 'universal'}:${event.family}:${fields.direction}`, market },
      learnedFormatId: match.templateId,
      // A best-effort row never keeps message text.
      raw: '',
    };
  } catch {
    return null;
  }
}
