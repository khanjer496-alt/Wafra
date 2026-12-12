import type { ReviewEntry, UniversalReviewAlert } from '@/lib/alert-review-tray';
import { hasUniversalInstitutionSender, inspectAlertInstitutionGrammar, institutionMatchesBankName } from '@/lib/alert-institution-grammars';
import { routeAlertMarket } from '@/lib/alert-market-detection';
import { bankIdentityForName, MARKETS, soleBankNamedInText } from '@/lib/markets';
import type { Account } from '@/lib/types';
import type { UniversalInstrument } from '@/lib/universal-types';

export function reviewInstrumentFor(item: ReviewEntry): UniversalInstrument | null {
  if (item.kind !== 'universal') return item.instrument;
  return item.event.instrument.evidence === 'explicit' ? item.event.instrument.value : null;
}

/** Manual selection can link an unnumbered account. Automatic matching needs the digits. */
export function accountMatchesInstrument(account: Account, instrument: UniversalInstrument | null): boolean {
  if (!instrument) return true;
  if (instrument.last4 && account.last4 && instrument.last4 !== account.last4) return false;
  if (instrument.kind === 'card') return account.kind === 'card';
  if (instrument.kind === 'account') return account.kind === 'bank';
  return instrument.kind === 'wallet' && account.kind !== 'card';
}

type BankMatch = (name: string) => boolean;
const anyBank: BankMatch = () => true;

// Never infer a bank from the user's nickname for an account. A null result
// means conflicting issuer evidence and blocks even a lone matching suffix.
function bankMatchFor(item: ReviewEntry): BankMatch | null {
  if (item.kind !== 'universal') {
    const market = item.market;
    return market === 'AE' || market === 'SA'
      ? name => bankIdentityForName(name) === bankIdentityForName(item.institution)
      : name => institutionMatchesBankName(market, item.institution, name);
  }
  if (!item.possible) return anyBank;
  const { text, sender } = item.possible;
  // An issuer named by a transfer can be the recipient's. Use only a
  // sender for these alerts. Other alerts may have a senderless iOS header.
  const transfer = item.event.family === 'transfer';
  const header = transfer ? null : text.match(/^\s*([\p{L}\p{N} .&-]{2,48})\s*[:|\n]/u)?.[1]?.trim();
  const from = sender?.trim();
  const named = transfer ? undefined : soleBankNamedInText(text)?.name;
  const banks = MARKETS.flatMap(pack => pack.banks.filter(bank =>
    (from && bank.re.exec(from)?.[0] === from) || (header && bank.re.exec(header)?.[0] === header)));
  if (banks.length > 1) return null;
  const local = banks[0]?.name;
  if (named && local && named !== local) return null;
  // A full header like "JPMorgan Chase" may differ from the SMS alias.
  if (hasUniversalInstitutionSender(from) || header) {
    const route = routeAlertMarket({ source: text, sender: from });
    if (route.decision === 'ambiguous' && route.candidates.some(candidate =>
      candidate.evidence.includes('sender') || candidate.evidence.includes('institution'))) return null;
    const market = route.market;
    if (market && market !== 'AE' && market !== 'SA') {
      const review = inspectAlertInstitutionGrammar(text, market, from);
      if (review.decision === 'ambiguous') return null;
      const issuer = review.institution;
      if (issuer && (review.candidates[0].evidence.includes('sender') ||
        (header && institutionMatchesBankName(market, issuer, header)))) {
        if (named || local) return null;
        return name => institutionMatchesBankName(market, issuer, name);
      }
    }
  }
  const bank = named ?? local;
  return bank ? name => bankIdentityForName(bank) === bankIdentityForName(name) : anyBank;
}

/**
 * Choose only a unique account compatible with the actual instrument.
 * A missing bank is not evidence against a candidate. Count archived
 * collisions too, then decline to select a hidden account automatically.
 */
export function matchReviewAccount(
  accounts: readonly Account[],
  item: ReviewEntry,
  instrument: UniversalInstrument | null = reviewInstrumentFor(item),
): Account | null {
  if (!instrument?.last4 || !/^\d{4}$/.test(instrument.last4)) return null;
  const candidates = accounts.filter(account =>
    account.last4 === instrument.last4 && accountMatchesInstrument(account, instrument));
  if (!candidates.length) return null;
  const matches = bankMatchFor(item);
  if (!matches) return null;
  const matching = candidates.filter(account => !account.bankName || matches(account.bankName));
  if (matching.length !== 1 || matching[0].archived) return null;
  // A tie needs positive evidence for the selected bank. Eliminating the
  // only labelled card doesn't establish who issued the unlabelled card.
  if (candidates.length > 1 && !matching[0].bankName) return null;
  return matching[0];
}

/** Used both for the visible Possible transaction and at confirmation time. */
export function possibleReviewAccount(accounts: readonly Account[], item: UniversalReviewAlert): Account | null {
  const instrument = reviewInstrumentFor(item);
  if (instrument?.last4) return matchReviewAccount(accounts, item, instrument);
  if (item.event.instrument.evidence === 'ambiguous' || accounts.length !== 1) return null;
  const only = accounts[0];
  if (only.archived || only.kind === 'cash' || !accountMatchesInstrument(only, instrument)) return null;
  const matches = bankMatchFor(item);
  return matches && (!only.bankName || matches(only.bankName)) ? only : null;
}
