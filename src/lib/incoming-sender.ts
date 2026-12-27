import { MARKETS, bankIdentityForName } from '@/lib/markets';

/** Exact recognized bank labels only; a footer or arbitrary name is no proof. */
export function recognizedBankIdentity(label: string | undefined): string | undefined {
  if (!label) return undefined;
  const value = label.trim();
  for (const market of MARKETS) for (const bank of market.banks) {
    if (bank.name.toLowerCase() === value.toLowerCase() ||
        new RegExp(`^(?:${bank.re.source})$`, 'i').test(value)) {
      return bankIdentityForName(bank.name);
    }
  }
  return undefined;
}

/** Recipient names remain display/suggestion evidence, never an automatic self rule. */
export function safeName(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  const name = value.trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 80 || !/^[\p{L}\p{M} .'&-]+$/u.test(name) ||
      /\b(?:account|card|iban|unknown|beneficiary)\b/i.test(name)) return;
  return name;
}

/** An institution or channel after "from" is routing, never a sender. */
function institutionLabel(name: string): boolean {
  if (/\bbank(?:ing)?\b|^(?:بنك|مصرف)(?:\s|$)/iu.test(name)) return true;
  const trimmed = name.replace(/\s+(?:p\.?\s?j\.?\s?s\.?\s?c\.?|plc|ltd|limited)\.?$/i, '').trim();
  return recognizedBankIdentity(trimmed) !== undefined;
}

// What may follow a sender's name. The name itself stays letters only, so a
// masked account, amount or date can never be lifted as a person.
const NAME_END = String.raw`(?=\s+(?:to|into|in|on|via|through|for|with|ref|reference|at|dated|date|has|have|was|is|are|and|towards|using|by|account|a\/c|iban)\b|\s*(?:[,;:()\n/]|\.(?:\s|$)|-\s)|\s*$)`;
const GENERIC_SOURCE = /^(?:your|our|the|a|an|my|own|self|account|card|savings?|current|deposit|wallet|atm|branch|mobile|online|internet|app|cash|instant|local|international|domestic|transfer|remittance|funds?|ipp|uaefts|swift|sarie|salary|payroll)\b/i;
const EN_SENDER = new RegExp(String.raw`\b(?:from|b\/o|by\s+order\s+of|sent\s+by|remitter|sender)\s*:?\s+([\p{L}][\p{L}\p{M} .'&-]{0,79}?)${NAME_END}`, 'giu');
// Arabic "من X" only after a transfer/receipt word, and never "from your
// account", "through" or "by" — those name an instrument, not a person.
// Text is already orthography-folded, so "على" reads as "علي", which is also
// the name Ali: it ends a name only before an account or card word.
const AR_SENDER = /(?:حواله|حوالات|تحويل|ايداع|استلام|وارده)(?:[^.\n،]|\.(?=\d)){0,60}?\sمن\s+(?!(?:حساب|حسابك|بطاقه|بطاقتك|خلال|قبل|رقم|تاريخ)(?:\s|$|[،.:]))([\u0621-\u064A][\u0621-\u064A\u064B-\u065F ]{1,79}?)(?=\s+(?:الي|في|بتاريخ|رقم|عبر|لحساب|بمبلغ|مبلغ|بقيمه|الرصيد)(?:\s|$|[،.:])|\s+علي\s+(?:حساب|بطاق)|\s*[،,.:;()\n]|\s+[\dA-Za-z]|\s*$)/gu;

// A receipt puts the payer on a line of its own: "من: NOURA ALQAHTANI", "From:KHALID SAEED".
const LINE_SENDER = /^[ \t]*(?:من|المرسل|اسم المرسل|from|sender)[ \t]*(?:[:：][ \t]*|[ \t])([\p{L}][\p{L}\p{M} .'&-]{1,79})[ \t]*$/gimu;

/**
 * The payer a credit names ("received from AHMED ALI", "transfer from X",
 * "B/O X", Arabic "حوالة واردة من X"). A named payer is display/suggestion
 * evidence only: it may be the person themself, so it never proves either
 * ownership or a third party. It does stop amount-and-time inference from
 * silently hiding the credit as an own-account move.
 */
export function incomingSenderName(raw: string): string | undefined {
  for (const pattern of [EN_SENDER, AR_SENDER, LINE_SENDER]) {
    for (const match of raw.matchAll(pattern)) {
      const name = safeName(match[1]);
      if (!name || GENERIC_SOURCE.test(name) || institutionLabel(name)) continue;
      return name;
    }
  }
  return undefined;
}
