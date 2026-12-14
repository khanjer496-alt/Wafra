import {
  isLogoCacheGenerationCurrent, logoCacheGeneration, logoLookupCallers, registerLogoCacheReset, type LogoLookupCallers,
} from '@/lib/logo-cache-lifecycle';
import { COUNTRY_UNKNOWN, getActiveCountry } from '@/lib/country';
import { CURRENCY_MINOR_UNITS } from '@/lib/currency-metadata';
import { bankBrandForName, countryForDomain, merchantCountryNames, merchantPlaceWords } from '@/lib/markets';
import {
  appStoreSearchUrl, brandfetchRequestHeaders, brandfetchSearchUrl, domainSpellsName, fallbackLogoUrl, hasNoReliableLogo,
  identityLogoUrl, siteIconUrl, verifiedBranchIdentity,
  isReviewedAlias, verifiedLogoUrl, verifiedMerchantIdentity,
} from '@/lib/verified-logo-identities';

export interface RemoteMerchantLogo {
  readonly id: string;
  readonly domain: string;
  readonly canonicalName: string;
  readonly logoUrl: string;
  /** Drawn when logoUrl cannot load: the site's own icon for a Brandfetch logo, or the reverse. */
  readonly fallbackLogoUrl?: string;
  readonly confidence: number;
  readonly source: 'verified' | 'search' | 'app-store';
}

type CacheRecord = { query: string; value: RemoteMerchantLogo | null; expiresAt: number };
type BrandfetchSearchResult = {
  icon?: unknown;
  name?: unknown;
  domain?: unknown;
  claimed?: unknown;
  brandId?: unknown;
  qualityScore?: unknown;
};
type AppStoreResult = { trackName?: unknown; sellerUrl?: unknown };
// Session-memory keys only. Older builds persisted records under this prefix;
// removeStoredLogoSearchResults deletes them after an upgrade.
const CACHE_PREFIX = 'wafra:merchant-logo:v4:';
const POSITIVE_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const NEGATIVE_TTL_MS = 24 * 60 * 60 * 1000;
const SEARCH_TIMEOUT_MS = 4_000;
// Brandfetch qualityScore floors (0-1): below the first an unclaimed profile is
// never used; at the second an unclaimed exact name counts on any domain.
// Measured on the worldwide eval set (docs/1.0.2-logo-global-eval.md).
const MIN_UNCLAIMED_QUALITY = 0.55;
const ESTABLISHED_QUALITY = 0.9;
const MAX_CONCURRENT_SEARCHES = 3;
// Scrolling a long transaction history can surface hundreds of distinct
// merchant strings in one session. Persistent cache entries belong on disk;
// keeping every one of them alive in JS indefinitely turns a presentation
// feature into process-lifetime memory growth.
const MAX_MEMORY_CACHE_ENTRIES = 128;
// A virtualized list can move much faster than a 4s network timeout. Lookups
// wait in one first-come line for MAX_CONCURRENT_SEARCHES slots, and a lookup
// whose rows have all scrolled away leaves the line (or cancels its request),
// so unresolved work is bounded by the rows on screen, and every row still on
// screen gets its turn instead of being dropped.
const memory = new Map<string, CacheRecord>();
const pending = new Map<string, { request: Promise<RemoteMerchantLogo | null>; callers: LogoLookupCallers }>();
let activeSearches = 0;
const searchWaiters: (() => void)[] = [];
let peakMemoryEntries = 0;
let peakPendingEntries = 0;
let peakQueuedSearches = 0;
let memoryEvictions = 0;
let abandonedLookups = 0;
// Apple: "approximately 20 calls per minute". Kept below it, process-wide: an
// erase does not reset the window, since Apple counts calls, not ledgers.
const APP_STORE_CALLS_PER_MINUTE = 15;
const MAX_APP_STORE_WAITING = 8;
const appStoreCalls: number[] = [];
let appStoreWaiting = 0;

function remember(key: string, record: CacheRecord): void {
  // Map insertion order gives us a tiny allocation-free LRU. Touching a hit
  // moves it to the end; adding a new value evicts the oldest metadata only.
  memory.delete(key);
  memory.set(key, record);
  while (memory.size > MAX_MEMORY_CACHE_ENTRIES) {
    const oldest = memory.keys().next().value as string | undefined;
    if (!oldest) break;
    memory.delete(oldest);
    memoryEvictions += 1;
  }
  peakMemoryEntries = Math.max(peakMemoryEntries, memory.size);
}

function notePending(): void {
  peakPendingEntries = Math.max(peakPendingEntries, pending.size);
  peakQueuedSearches = Math.max(peakQueuedSearches, searchWaiters.length);
}

const PLACE_WORDS = merchantPlaceWords();
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const alternatives = (words: readonly string[]) =>
  [...new Set(words)].sort((a, b) => b.length - a.length).map(word => escapeRegExp(word).replace(/ /g, '\\s+')).join('|');
// A city, mall or ISO/region code an acquirer appends ("CARREFOUR MOE", "SWIGGY BANGALORE").
const PLACE_TAIL = new RegExp(`\\s+(?:${alternatives(PLACE_WORDS.places)})\\.?$`, 'iu');
// A country name ("OOREDOO QATAR"). Stripped only from a name still four letters
// long after it, so "Air India" is not reduced to "Air".
const COUNTRY_TAIL = new RegExp(`\\s+(?:${alternatives(PLACE_WORDS.names)})\\.?$`, 'iu');
// A bare single digit stays: it is part of "Motel 6" or "Channel 4", not a store number.
const TERMINAL_TAIL = /\s+(?:stores?|branch|shop|terminal|kiosk|pos|superstore|supercenter|s\/mkts?|(?:service\s+|petrol\s+|fuel\s+)?station|prepaid|postpaid|recharge|top\s*-?up|t\d+|#\d{1,12}|\d{2,12})$/iu;
// Amounts in any ISO currency, before or after the figure ("AED 55.00", "12,99 EUR"),
// a bare decimal figure ("LULU 150.00"), and card or account tails ("•1234", "x4821").
const CURRENCY_CODES = Object.keys(CURRENCY_MINOR_UNITS).join('|');
const AMOUNT = new RegExp(`(?:\\b(?:${CURRENCY_CODES})\\s*)?(?<![\\p{L}\\p{N}])\\d[\\d,.]*[.,]\\d{1,3}(?![\\p{L}\\p{N}])(?:\\s*(?:${CURRENCY_CODES})\\b)?|\\b(?:${CURRENCY_CODES})\\s*\\d[\\d,.]*`, 'giu');
const CARD_TAIL = /(?:[•·∙*]+|\bx+)\s*\d{2,8}\b|\b(?:card|acct|account|a\/c)\s*(?:no\.?\s*)?(?:x+|\*+)?\d{2,16}\b/giu;
// A transfer to or from someone, money sent or received, or a gift names a
// person, not a merchant: never searched.
const PERSON_ROW = /^(?:(?:incoming|outgoing|bank|internal|instant|local|international)\s+)?(?:transfer|trf|tfr|remittance|payment|money|salary|refund)\s+(?:to|from|by|for)\b|^(?:sent|send|sending|received|receive|receiving|sender|receiver|beneficiary|recipient|payee|gift(?:ed)?\s+(?:to|for|from)|(?:money|cash|funds)\s+(?:sent|received)|venmo|zelle|p2p|paid\s+to\s+(?:mr|mrs|ms|miss|dr)|to|from)(?:\s|$)/iu;
// The same in Arabic: a transfer, remittance, money sent or received, or a gift,
// with or without "to"/"from" after it ("حوالة إلى أحمد", "تحويل من خالد").
// Read on the normalized name, where أ/إ/آ are ا and ى is ي.
const ARABIC_PERSON_ROW = /^(?:حوال[ةه]|تحويل|ارسال|ارسلت|مرسل[ةه]?|استلام|استلمت|مستلم[ةه]?|هدي[ةه]|[اإ]لي|من)(?:\s|$)/u;
// Words that, before a name, say it was paid, sent or referenced ("Paid 75 Sara", "Ref 123 Ahmed").
const PAYEE_LEAD = /^(?:(?:paid|pay|payment|sent|send|ref|reference)\s+)+/iu;
// Words a bank or card message adds that name no brand: they never leave the phone.
const NOISE_WORD = /^(?:pos|iban|ref|reference|txn|trx|rrn|utr|stan|x{3,}|[*•·∙]+)$/iu;
// Common given names. A name made only of these, with Arabic family particles
// ("bin", "Al ..."), is a person. Names that also front a well-known brand on
// their own (Zain, Lulu, Noor, Huda, Reem, Max) are left out; reviewed brands
// are matched before this.
const GIVEN_NAMES = new Set([
  'ahmed', 'ahmad', 'mohammed', 'mohammad', 'mohamed', 'muhammad', 'mohd', 'ali', 'khalid', 'khaled', 'omar', 'umar',
  'yousef', 'yousif', 'youssef', 'yusuf', 'hassan', 'hasan', 'hussain', 'hussein', 'husain', 'ibrahim', 'abdullah',
  'abdulla', 'abdulrahman', 'abdulaziz', 'saeed', 'sultan', 'rashid', 'rashed', 'hamdan', 'mansoor', 'mansour',
  'nasser', 'naser', 'faisal', 'majid', 'majed', 'salem', 'saleh', 'saud', 'fahad', 'fahd', 'tariq', 'tarek',
  'waleed', 'walid', 'hamad', 'hamed', 'mustafa', 'mostafa', 'mahmoud', 'ziad', 'zaid', 'zayed', 'sara', 'sarah',
  'fatima', 'fatma', 'aisha', 'ayesha', 'maryam', 'mariam', 'noura', 'nora', 'layla', 'laila', 'leila', 'hind',
  'amna', 'asma', 'hessa', 'shaikha', 'mona', 'latifa',
  'احمد', 'محمد', 'علي', 'خالد', 'عمر', 'يوسف', 'حسن', 'حسين', 'ابراهيم', 'عبدالله', 'عبدالرحمن', 'عبدالعزيز',
  'سعيد', 'سلطان', 'راشد', 'حمدان', 'منصور', 'ناصر', 'فيصل', 'ماجد', 'سالم', 'صالح', 'فهد', 'طارق', 'وليد', 'حمد',
  'مصطفي', 'محمود', 'زياد', 'زايد', 'ساره', 'سارة', 'فاطمه', 'فاطمة', 'عائشه', 'عائشة', 'مريم', 'نوره', 'نورة',
  'ليلي', 'هند', 'امنه', 'امنة', 'اسماء', 'حصه', 'حصة', 'شيخه', 'شيخة', 'مني', 'لطيفه', 'لطيفة',
].map(word => normalized(word)));
const NAME_PARTICLES = new Set(['al', 'el', 'bin', 'bint', 'ibn', 'abu', 'abdul', 'abdel', 'بن', 'بنت', 'ابن', 'ابو', 'عبد'].map(word => normalized(word)));
// A family member, or a personal or private pot: "Loan from dad", "Savings for family", "Ahmed personal".
// Every word list is compared in normalized form (أ and ئ lose their hamza).
const RELATION_WORDS = new Set([
  'dad', 'daddy', 'mom', 'mommy', 'mum', 'mummy', 'mother', 'father', 'brother', 'sister', 'wife', 'husband', 'son',
  'daughter', 'uncle', 'aunt', 'auntie', 'cousin', 'grandma', 'grandpa', 'grandmother', 'grandfather', 'friend', 'family',
  'ابي', 'امي', 'اخي', 'اختي', 'زوجي', 'زوجتي', 'ابني', 'بنتي', 'ابنتي', 'والدي', 'والدتي', 'الوالد', 'الوالده', 'الوالدة',
  'صديقي', 'خالي', 'عمي', 'خالتي', 'عمتي', 'اهلي', 'لاهلي', 'للاهل', 'الاهل', 'عائلتي', 'لعائلتي', 'عائله', 'عائلة',
  'العائله', 'العائلة', 'للعائله', 'للعائلة',
].map(word => normalized(word)));
const PRIVATE_WORDS = new Set(['personal', 'private', 'شخصي', 'خاص'].map(word => normalized(word)));
const POT_WORDS = new Set([
  'my', 'our', 'own', 'for', 'to', 'from', 'of', 'the', 'and', 'account', 'acct', 'savings', 'saving', 'loan', 'gift', 'money',
  'transfer', 'allowance', 'support', 'expenses', 'fund', 'pocket', 'الي', 'من', 'حساب', 'توفير', 'مصروف', 'هديه', 'هدية', 'قرض',
].map(word => normalized(word)));
// A name that is only this after a country is dropped is not a brand ("TELECOM EGYPT", "BANQUE MISR").
const COUNTRY_HEAD_WORDS = new Set(['telecom', 'telecoms', 'banque', 'banco', 'bank', 'visit', 'air', 'post', 'national', 'royal', 'radio', 'taco', 'pizza', 'bella', 'café', 'cafe', 'gulf', 'air lines']);
const FUNCTION_WORD_END = /\s(?:of|de|do|da|du|del|della|di|the|and|r|y|e)$/iu;
// Company-form suffixes say nothing about the brand: "TABBY FZ LLC", "ZALANDO SE", "GREGGS PLC".
const LEGAL_TAIL = /\s+(?:fz\s*-?\s*llc|fz\s*-?\s*co|fze|fzco|dmcc|llc|l\.l\.c\.?|ltd\.?|limited|plc|inc\.?|corp\.?|gmbh|ag|se|sas|sarl|s\.a\.?|s\.l\.?|spa|s\.p\.a\.?|srl|bv|b\.v\.?|nv|pvt\.?\s*ltd\.?|private\s+limited|ltda\.?|pte\.?\s*ltd\.?|pty\.?\s*ltd\.?)$/iu;
// A card or bill payment line names the payee first: "CHASE CREDIT CRD AUTOPAY", "AMEX EPAYMENT".
const PAYMENT_TAIL = /\s+(?:autopay|auto\s*pay|e-?payment|online\s+payment|bill\s+payment|payment|pymt|pmt|ach(?:\s+pmt)?|(?:credit|debit)?\s*(?:card|crd))$/iu;
// A store or terminal number in the middle ends the name: everything after it
// is the acquirer's address ("STARBUCKS STORE 12345 SEATTLE WA", "VERIZON WRLS P1234-01").
const STORE_CODE_TOKEN = /^(?:#?\d{3,}[-\d]*|#\S+|[a-z]{1,2}\d{4,}(?:-\d+)?)$/iu;
const PHONE_NUMBER = /\s*(?:\+?\d{1,3}[-. ]?)?\(?\d{3}\)?[-. ]?\d{3}[-. ]?\d{4}\b|\s*\b\d{3}-\d{7}\b/gu;
// A phone wallet before the merchant ("APPLE PAY NOON") names the payment method, not the shop.
const PAYMENT_PREFIX = /^(?:(?:pos|purchase|card purchase|debit card purchase|credit card purchase|payment|paid to|spent at|transaction at|visa|mastercard|mada|apple pay|google pay|samsung pay|gpay)(?=[\s:*\-])\s*[:*\-]?\s*)+/iu;
// Payment facilitators that print their own name before the merchant's.
const PROCESSOR_PREFIX = /^(?:paypal|pp|stripe|square|sq|sumup|zettle|iz|izettle|adyen|opn|2c2p|tst|sp|pag|pagseguro|mp|dlo|cko|paddle\.net|fs|2co\.com)\s*[*:/-]\s*/iu;
const BANK_ROW = /\b(?:card|account|acct|bank|loan|savings|current|credit|debit|covered)\b/iu;
const GENERIC_ONLY = /^(?:shop|store|market|restaurant|cafe|coffee|payment|purchase|merchant|online|retail|supermarket|grocery|food|services?|trading|general trading|general store|grocery store|corner shop|coffee shop|bottle shop|mini ?market|food court|gas station|petrol station|fuel station|car wash|parking|taxi|bakery|juice)$/iu;
const NON_MERCHANT_ONLY = /^(?:(?:incoming|outgoing|bank|own|internal)?\s*(?:money\s+)?transfer|(?:atm|cash)\s+withdrawal|(?:credit\s+)?card\s+payment|payment\s+(?:received|sent)|salary|cash\s+deposit|refund|reversal)$/iu;
const SAFE_BRAND_DESCRIPTOR_WORDS = new Set([
  'app', 'business', 'co', 'company', 'inc', 'llc', 'ltd', 'online', 'pay', 'payment', 'payments',
  'sales', 'send', 'service', 'services', 'topup', 'whse', 'wrls', 'mkt', 'mktp', 'stores', 'group', 'retail', 'digital',
  'markt',
]);
const NON_LOCATION_SUFFIX_WORDS = new Set([
  'bakery', 'barber', 'barbershop', 'beauty', 'cafe', 'cafeteria', 'charity', 'clinic', 'club',
  'construction', 'contracting', 'cooperative', 'credit', 'design', 'donation', 'employee', 'exchange',
  'foundation', 'garage', 'grocery', 'gym', 'hospital', 'hotel', 'insurance', 'laundry', 'market',
  'medical', 'pharmacy', 'plumbing', 'rail', 'restaurant', 'salon', 'school', 'secret', 'services',
  'shop', 'society', 'spa', 'store', 'supermarket', 'tailoring', 'trading', 'transfer', 'university',
  'unknown',
]);

// A word after a reviewed brand that names another kind of business: "Apple Cafe",
// "Panda Express", "Emirates Post" are not Apple, Panda or Emirates.
const BRANCH_TAIL_STOP_WORDS = new Set([
  ...NON_LOCATION_SUFFIX_WORDS,
  'academy', 'airways', 'auto', 'autos', 'bistro', 'burger', 'burgers', 'butchery', 'cafeteria', 'capital', 'cargo',
  'cars', 'coffee', 'computers', 'consultancy', 'consulting', 'contractors', 'dental', 'diner',
  'electronics', 'engineering', 'events', 'express', 'fashion', 'florist', 'flowers', 'foods', 'furniture', 'gold',
  'grill', 'holding', 'holdings', 'institute', 'investment', 'investments', 'islamic', 'jewellers', 'jewellery',
  'jewelry', 'juice', 'kitchen', 'logistics', 'media', 'mobile', 'mobiles', 'motors', 'national', 'nursery',
  'optical', 'optics', 'perfumes', 'phones', 'pizza', 'post', 'printing', 'properties', 'realty', 'rent', 'rental',
  'roastery', 'shipping', 'solutions', 'studio', 'sweets', 'systems', 'tailors', 'tech', 'technical', 'technologies',
  'textiles', 'tourism', 'tours', 'transport', 'travel', 'watches',
  'auction', 'bank', 'bar', 'crescent', 'cruise', 'deli', 'draw', 'driving', 'gas', 'hospitality', 'motor', 'paint',
  'perfume', 'petroleum', 'pub', 'steel', 'taxi', 'wash',
]);
/** A word for another kind of business, singular or plural ("taxis", "hospitals"). */
function namesAnotherBusiness(word: string): boolean {
  return BRANCH_TAIL_STOP_WORDS.has(word) || BRANCH_TAIL_STOP_WORDS.has(word.replace(/(?:e?s)$/u, ''));
}


function normalized(value: string): string {
  return value.normalize('NFKD').toLowerCase()
    .replace(/\p{M}+/gu, '')
    .replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ').trim();
}

/**
 * Whether a merchant title or an account's bank name names a person, a family
 * member or a personal pot rather than a business: "حوالة إلى أحمد", "Received
 * Ahmed Ali", "Gift to Sara", "Paid 75 Sara", "Mohammed Al Mansouri", "Private
 * Family Shop", "Savings for family", "Dad account", "Ahmed personal". Such a
 * name is never searched online. A reviewed brand is matched before this is asked.
 */
export function namesAPerson(title: string): boolean {
  const raw = title.normalize('NFKC').trim();
  if (PERSON_ROW.test(raw)) return true;
  const key = normalized(raw);
  if (ARABIC_PERSON_ROW.test(key)) return true;
  const words = key.split(' ').filter(word => word && !/\p{N}/u.test(word));
  if (words.length === 0) return false;
  // A relative or a private pot: every word says so ("Loan from dad"), or a private
  // or personal word sits beside a relative or a name ("Private Family Shop").
  const personal = words.some(word => RELATION_WORDS.has(word) || PRIVATE_WORDS.has(word));
  if (personal && words.every(word => RELATION_WORDS.has(word) || PRIVATE_WORDS.has(word) || POT_WORDS.has(word) || GIVEN_NAMES.has(word))) return true;
  if (words.some(word => PRIVATE_WORDS.has(word)) && words.some(word => RELATION_WORDS.has(word) || GIVEN_NAMES.has(word))) return true;
  return personNameOnly(normalized(raw.replace(PAYEE_LEAD, '')).split(' ').filter(word => word && !/\p{N}/u.test(word)));
}

/**
 * A given name, then only given names and Arabic family names ("Ahmed Ali",
 * "Sara bin Rashid", "Mohammed Al Mansouri", "احمد المنصوري"). A Western
 * surname is not guessed: "John Lewis" and "Paul Smith" are shops.
 */
function personNameOnly(words: readonly string[]): boolean {
  if (words.length === 0 || words.length > 5 || !GIVEN_NAMES.has(words[0])) return false;
  return words.every((word, index) => index === 0 || GIVEN_NAMES.has(word) || NAME_PARTICLES.has(word)
    || NAME_PARTICLES.has(words[index - 1]) || /^ال\p{Script=Arabic}{2,}$/u.test(word));
}

/**
 * Every word holding a digit, and every transaction-noise word (POS, IBAN, a
 * reference, a card mask), removed: no figure, reference or account fragment
 * can leave the phone. A reviewed brand keeps its own digits ("7-Eleven",
 * "Forever 21"): it is matched on the phone and never searched.
 */
function withoutDigitWords(value: string): string {
  if (isReviewedAlias(value)) return value;
  const words = value.split(' ');
  let brand = 0;
  for (let n = words.length - 1; n >= 1 && brand === 0; n--) {
    if (/\p{N}/u.test(words.slice(0, n).join(' ')) && isReviewedAlias(words.slice(0, n).join(' '))) brand = n;
  }
  return [...words.slice(0, brand), ...words.slice(brand).filter(word => !/\p{N}/u.test(word) && !NOISE_WORD.test(word))]
    .join(' ').trim();
}

/** Drop a trailing order code or product after "*" ("UBER *TRIP", "AMAZON.CO.UK*2B4XY12"). */
function withoutStarSuffix(value: string): string {
  const star = value.indexOf('*');
  if (star < 2) return value;
  return value.slice(0, star).trim();
}

/** Cut the acquirer's address that follows a store or terminal number. */
function beforeStoreCode(value: string): string {
  const tokens = value.split(' ');
  const cut = tokens.findIndex((token, index) => index > 0 && STORE_CODE_TOKEN.test(token));
  return cut > 0 ? tokens.slice(0, cut).join(' ') : value;
}

/** One trailing location, company form, payment word or store number removed, or the value unchanged. */
function shorterTail(value: string): string {
  for (const tail of [LEGAL_TAIL, PAYMENT_TAIL, PLACE_TAIL, TERMINAL_TAIL]) {
    const shorter = value.replace(tail, '').trim();
    if (shorter !== value && normalized(shorter).length >= 2) return shorter;
  }
  const withoutCountry = value.replace(COUNTRY_TAIL, '').trim();
  if (withoutCountry === value || FUNCTION_WORD_END.test(withoutCountry)) return value;
  const head = normalized(withoutCountry);
  return head.replace(/\s/g, '').length >= 4 && !COUNTRY_HEAD_WORDS.has(head) ? withoutCountry : value;
}

/**
 * Convert a display merchant title into the smallest useful brand candidate.
 * Only this cleaned value may become a logo search query. Raw bank text,
 * amounts, account/card tails, order codes, phone numbers and the acquirer's
 * location are deliberately stripped before this point. A reviewed alias stops
 * the cleanup where it is, so "Uber *Trip" or "Talabat.com" still match it.
 */
export function merchantBrandCandidate(title: string): string | null {
  if (typeof title !== 'string' || !title.trim() || title.length > 160) return null;
  if (/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/u.test(title)) return null;

  // A person is never searched. A reviewed brand is checked first, so a brand
  // that reads like a name still matches the catalogue.
  if (!isReviewedAlias(title) && namesAPerson(title)) return null;
  // Normalize digits before removing amounts and masks, including Arabic
  // and Persian terminal numbers in otherwise Latin descriptors.
  let value = title.normalize('NFKC').trim()
    .replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) & 15))
    .replace(/٫/g, '.').replace(/٬/g, ',')
    .replace(AMOUNT, ' ')
    .replace(CARD_TAIL, ' ')
    .replace(/https?:\/\/\S+/giu, ' ')
    .replace(/\s+/g, ' ').trim()
    .replace(/^(?:purchase|payment)\s+of\s+(?:at\s+)?/iu, '')
    .replace(PAYMENT_PREFIX, '')
    .replace(PROCESSOR_PREFIX, '')
    .replace(/^at\s+/iu, '')
    .trim();

  if (GENERIC_ONLY.test(value) || GENERIC_ONLY.test(value.replace(/\s+#?\d+$/u, ''))) return null;
  if (!isReviewedAlias(value)) {
    value = beforeStoreCode(withoutStarSuffix(value.replace(PHONE_NUMBER, ' ').replace(/\s+/g, ' ').trim()));
  }
  for (let i = 0; i < 6 && !isReviewedAlias(value); i++) {
    // "GAS STATION 12" is generic before its station word is trimmed to "GAS".
    if (GENERIC_ONLY.test(value)) return null;
    const shorter = shorterTail(value);
    if (shorter === value) break;
    value = shorter;
  }

  if (value.length < 2 || value.length > 80 || GENERIC_ONLY.test(value)) return null;
  // Whatever cleanup missed, a figure or a long digit run never leaves the phone,
  // and no other word with a digit in it does either ("POS 482 NOON" is "NOON").
  if (/\d{4,}|\d[.,]\d{2}\b/u.test(value)) return null;
  value = withoutDigitWords(value);
  if (value.length < 2 || GENERIC_ONLY.test(value) || (!isReviewedAlias(value) && namesAPerson(value))) return null;
  const key = normalized(value);
  if (key.length < 2 || /^\d+$/.test(key) || NON_MERCHANT_ONLY.test(key)) return null;
  // A bare place-type word ("Pharmacy", "Clinic", "Gym") names no brand: a search for it
  // would pick an arbitrary company's logo, so it keeps its letter. So does a bare
  // place ("Dubai Mall"): a location is not a merchant.
  if (NON_LOCATION_SUFFIX_WORDS.has(key) || isPlaceOnly(value)) return null;
  return value;
}

/**
 * A country, or a place of several words ("Dubai Mall", "Mall of Emirates"),
 * with nothing else. A one-word city stays a candidate: Liverpool is also a
 * Mexican department store.
 */
function isPlaceOnly(value: string): boolean {
  const padded = ` ${value}`;
  return padded.replace(COUNTRY_TAIL, '').trim() === ''
    || (value.includes(' ') && padded.replace(PLACE_TAIL, '').trim() === '');
}

function cacheKey(name: string, country: string | null): string {
  return `${CACHE_PREFIX}${country ?? ''}:${encodeURIComponent(normalized(name))}`;
}

function brandCore(value: string): string {
  return normalized(value).split(' ').filter(token => token && !SAFE_BRAND_DESCRIPTOR_WORDS.has(token)).join(' ');
}

/**
 * Card descriptors often append the acquiring city to a real brand name.
 * Brandfetch already ranks the intended brand first in cases such as
 * "Cloudflare San Francisco", "Clemta Lewes" and "TorBox Sheridan". We can
 * safely use that signal without maintaining a worldwide city list, provided
 * the result is claimed, first-ranked, and the suffix does not look like a
 * different type of business ("Apple Cafe", "Tamara Restaurant", etc.).
 */
function likelyLocationSuffix(query: string, brandName: string): boolean {
  const queryTokens = normalized(query).split(' ').filter(Boolean);
  const brandTokens = normalized(brandName).split(' ').filter(Boolean);
  if (brandTokens.length === 0 || queryTokens.length <= brandTokens.length) return false;
  if (!brandTokens.every((token, index) => queryTokens[index] === token)) return false;
  const suffix = queryTokens.slice(brandTokens.length);
  if (suffix.length === 0 || suffix.length > 3) return false;
  return suffix.every(token =>
    /^[\p{L}][\p{L}'’-]*$/u.test(token) && !namesAnotherBusiness(token));
}

/**
 * Brandfetch's terms forbid storing Brand Search results, so results live only
 * in this session's memory: enough that a list does not search the same name
 * twice, and gone when the app quits or the ledger is erased.
 */
function readCached(candidate: string, country: string | null): RemoteMerchantLogo | null | undefined {
  const key = cacheKey(candidate, country);
  const hot = memory.get(key);
  if (hot && hot.expiresAt > Date.now() && hot.query === normalized(candidate)) {
    remember(key, hot);
    return hot.value;
  }
  if (hot) memory.delete(key);
  return undefined;
}

const BRANDFETCH_MISS = '#brandfetch-miss';

function brandfetchMissed(candidate: string, country: string | null): boolean {
  const key = cacheKey(candidate, country) + BRANDFETCH_MISS;
  const hot = memory.get(key);
  if (hot && hot.expiresAt > Date.now() && hot.query === normalized(candidate)) return true;
  if (hot) memory.delete(key);
  return false;
}

function rememberBrandfetchMiss(candidate: string, country: string | null, generation: number): void {
  if (!isLogoCacheGenerationCurrent(generation)) return;
  remember(cacheKey(candidate, country) + BRANDFETCH_MISS, {
    query: normalized(candidate), value: null, expiresAt: Date.now() + NEGATIVE_TTL_MS,
  });
}

function writeCached(candidate: string, country: string | null, value: RemoteMerchantLogo | null, generation: number): void {
  if (!isLogoCacheGenerationCurrent(generation)) return;
  remember(cacheKey(candidate, country), {
    query: normalized(candidate),
    value,
    expiresAt: Date.now() + (value ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS),
  });
}

/**
 * How a result's domain relates to the user's country: its own country's site
 * (tesco.com.jo for a user in Jordan), a site of another country, or global.
 */
function domainRegion(domain: string, country: string | null): 'local' | 'foreign' | 'global' {
  const site = countryForDomain(domain);
  if (!site || !country) return 'global';
  return site === country ? 'local' : 'foreign';
}

function scoredSearchResult(
  candidate: string,
  result: BrandfetchSearchResult,
  rank: number,
  country: string | null,
): { value: RemoteMerchantLogo; score: number } | null {
  if (typeof result.name !== 'string' || typeof result.domain !== 'string') return null;
  const logoUrl = verifiedLogoUrl(result.domain);
  if (!logoUrl) return null;
  const query = normalized(candidate);
  const name = normalized(result.name);
  if (!query || !name) return null;
  const claimed = result.claimed === true;
  // Brandfetch's own 0-1 rating of how complete and consistent a profile is.
  // A person's portfolio or a one-shop page sits under it ("Omar Khaled" on
  // omarkhaled.com, "Pizzeria da Mario"); a real chain's profile sits above.
  const quality = typeof result.qualityScore === 'number' ? result.qualityScore : 0;
  const region = domainRegion(result.domain, country);
  // A same-named business on another country's domain (lidl.cz, edeka.es,
  // saco.se) is a different shop more often than the user's merchant: only a
  // brand that has claimed its Brandfetch profile there is still considered.
  if (region === 'foreign' && !claimed) return null;
  // Unclaimed and thin: anyone's page under a common name. The letter is honest.
  if (!claimed && quality < MIN_UNCLAIMED_QUALITY) return null;
  // "Tesco Jordan" on tesco.com.jo is the user's own country's Tesco, and
  // "Lidl US" on lidl.com is Lidl: a profile named for a country is still the brand.
  const localName = region === 'local' ? countryNameStripped(name, country) : name;
  const placeName = region === 'foreign' ? name : normalized(` ${result.name}`.replace(COUNTRY_TAIL, '').replace(PLACE_TAIL, ''));
  // A descriptor that is a web address ("DELIVEROO.CO.UK", "ETSY.COM") names the site itself.
  const sameSite = isDomainLike(candidate) && candidate.toLowerCase().replace(/^www\./, '') === result.domain.toLowerCase();
  const exact = query === name || query === localName || (!!placeName && query === placeName) || sameSite;
  const compactQuery = query.replace(/\s/g, '');
  const compact = compactQuery === name.replace(/\s/g, '');
  const core = brandCore(candidate);
  const resultCore = brandCore(result.name);
  // Anyone can sit unclaimed in Brandfetch under a common name. An unclaimed
  // exact match counts only when its own domain spells the name too, as
  // "Spotify" on spotify.com, or when Brandfetch rates the profile as a full
  // brand ("Albert Heijn" on ah.nl); otherwise the letter is the honest answer.
  // This cannot tell when another company owns name.com (Brandfetch's "Keeta"
  // on keeta.com): those brands live in the reviewed table or NO_RELIABLE_LOGO.
  const spelled = sameSite || domainSpellsName(compactQuery, result.domain);
  const exactBrand = exact && (claimed || spelled);
  const establishedExact = exact && quality >= ESTABLISHED_QUALITY;
  // "Ooredoo Group" on ooredoo.com for "Ooredoo": same core, its own domain.
  const spelledCore = !!core && core === resultCore && domainSpellsName(core.replace(/\s/g, ''), result.domain);
  const locationSuffix = claimed && rank === 0 && likelyLocationSuffix(candidate, result.name);
  let score = exactBrand ? 100
    : establishedExact ? 96
      : compact && claimed ? 94
        : core && core === resultCore && claimed ? 90
          : spelledCore ? 89
            : locationSuffix ? 88
              : 0;
  if (!score) return null;
  if (claimed) score += 4;
  // Among acceptable answers, the user's own country's site wins and another
  // country's ranks below any global one.
  if (region === 'local') score += 5;
  if (region === 'foreign') score -= 8;
  const confidence = Math.min(0.99, score / 110);
  return {
    score,
    value: Object.freeze({
      id: `brandfetch:${result.domain}`,
      domain: result.domain,
      canonicalName: result.name.trim(),
      logoUrl,
      ...withFallback(result.domain),
      confidence,
      source: 'search',
    }),
  };
}

function isDomainLike(value: string): boolean {
  return /^(?:www\.)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z]{2,6}){1,2}$/i.test(value.trim());
}

/** A searched brand's Brandfetch logo falls back to its own site's icon. */
function withFallback(domain: string): { fallbackLogoUrl?: string } {
  const fallback = siteIconUrl(domain);
  return fallback ? { fallbackLogoUrl: fallback } : {};
}

function countryNameStripped(name: string, country: string | null): string {
  for (const countryName of country ? merchantCountryNames(country) : []) {
    const suffix = ` ${normalized(countryName)}`;
    if (suffix.length > 1 && name.endsWith(suffix)) return name.slice(0, -suffix.length);
  }
  return name;
}

/**
 * Wait in first-come order for one of the search slots. False, with the place
 * in line given up, once every row that wanted the lookup has gone.
 */
function takeSearchSlot(gone: AbortSignal): Promise<boolean> {
  if (gone.aborted) return Promise.resolve(false);
  if (activeSearches < MAX_CONCURRENT_SEARCHES) {
    activeSearches += 1;
    return Promise.resolve(true);
  }
  return new Promise(resolve => {
    const start = () => {
      gone.removeEventListener('abort', leave);
      activeSearches += 1;
      resolve(true);
    };
    const leave = () => {
      const index = searchWaiters.indexOf(start);
      if (index >= 0) searchWaiters.splice(index, 1);
      resolve(false);
    };
    searchWaiters.push(start);
    gone.addEventListener('abort', leave, { once: true });
    notePending();
  });
}

function releaseSearchSlot(): void {
  activeSearches -= 1;
  searchWaiters.shift()?.();
}

/** `gone` cancels the request once no row wants its answer, as the timeout does. */
async function fetchJson(url: string, headers: Readonly<Record<string, string>>, gone: AbortSignal): Promise<{ ok: boolean; status: number; body: unknown } | undefined> {
  if (gone.aborted) return undefined;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timer = setTimeout(cancel, SEARCH_TIMEOUT_MS);
  gone.addEventListener('abort', cancel, { once: true });
  try {
    const response = await fetch(url, { method: 'GET', credentials: 'omit', headers, signal: controller.signal });
    return { ok: response.ok, status: response.status, body: response.ok ? await response.json() : null };
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
    gone.removeEventListener('abort', cancel);
  }
}

/** null = a successful search with no confident match; undefined = transient lookup failure or nobody left to show it. */
async function searchBrandfetch(
  candidate: string,
  country: string | null,
  generation: number,
  gone: AbortSignal,
): Promise<RemoteMerchantLogo | null | undefined> {
  const url = brandfetchSearchUrl(candidate);
  if (!url || gone.aborted || !isLogoCacheGenerationCurrent(generation)) return undefined;
  if (!(await takeSearchSlot(gone))) return undefined;
  try {
    // The row may have scrolled away while this lookup waited for its turn.
    if (gone.aborted || !isLogoCacheGenerationCurrent(generation)) return undefined;
    const response = await fetchJson(url, brandfetchRequestHeaders(), gone);
    if (!response?.ok || gone.aborted || !isLogoCacheGenerationCurrent(generation)) return undefined;
    if (!Array.isArray(response.body)) return undefined;
    const ranked = response.body
      .map((result, index) => result && typeof result === 'object'
        ? scoredSearchResult(candidate, result as BrandfetchSearchResult, index, country) : null)
      .filter((value): value is { value: RemoteMerchantLogo; score: number } => value !== null)
      .sort((a, b) => b.score - a.score);
    return ranked[0]?.value ?? null;
  } finally {
    releaseSearchSlot();
  }
}

/**
 * Apple's App Store search is the second source, for app-first and local
 * brands Brandfetch's name search does not rank (snoonu, breadfast, yape).
 * Apple asks for about 20 calls a minute at most; Wafra makes fewer, and only
 * for a row that is still on screen once its turn comes. A row that cannot get
 * a turn keeps its letter and is not remembered as a miss, so it can try again.
 */
async function withAppStoreSlot<T>(
  task: () => Promise<T>,
  stillWanted: () => boolean,
  gone: AbortSignal,
): Promise<T | undefined> {
  if (appStoreWaiting >= MAX_APP_STORE_WAITING) return undefined;
  appStoreWaiting += 1;
  try {
    for (;;) {
      const now = Date.now();
      while (appStoreCalls.length > 0 && appStoreCalls[0] <= now - 60_000) appStoreCalls.shift();
      if (appStoreCalls.length < APP_STORE_CALLS_PER_MINUTE) break;
      if (!stillWanted()) return undefined;
      await waitUnlessGone(appStoreCalls[0] + 60_000 - now, gone);
    }
  } finally {
    appStoreWaiting -= 1;
  }
  if (!stillWanted()) return undefined;
  appStoreCalls.push(Date.now());
  return task();
}

/** Sleep until a turn is due, or until every row that wanted it has gone, so its place in line is freed. */
function waitUnlessGone(ms: number, gone: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    const done = () => {
      clearTimeout(timer);
      gone.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    gone.addEventListener('abort', done, { once: true });
  });
}

/** The app's title before its tagline: "talabat: Food, grocery & more" is "talabat". */
function appTitleHead(trackName: string): string {
  return trackName.split(/\s+[-–—|]\s+|:\s*|\s*\|\s*|,\s+/u)[0] ?? '';
}

function hostOf(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.hostname.toLowerCase().replace(/^www\./, '') : null;
  } catch {
    return null;
  }
}

/**
 * An app counts as the merchant only when both its name and its developer's
 * own website name it: the app is called exactly the merchant ("Snoonu -
 * Food, Grocery & More") and the site the developer gives Apple spells it
 * (snoonu.com). A person, a generic word or a fan-made app fails one of the two.
 */
function scoredAppStoreResult(candidate: string, app: AppStoreResult, country: string | null): RemoteMerchantLogo | null {
  if (typeof app.trackName !== 'string') return null;
  const domain = hostOf(app.sellerUrl);
  if (!domain) return null;
  const query = normalized(candidate);
  const compactQuery = query.replace(/\s/g, '');
  const head = normalized(appTitleHead(app.trackName));
  if (compactQuery.length < 3 || head.replace(/\s/g, '') !== compactQuery) return null;
  const label = domain.split('.')[0].replace(/[^a-z0-9]/g, '');
  if (!domainSpellsName(compactQuery, domain) && !(compactQuery.length >= 4 && label.startsWith(compactQuery))) return null;
  // Ooredoo Palestine's app (ooredoo.ps) is not the Ooredoo a user in Qatar pays.
  if (domainRegion(domain, country) === 'foreign') return null;
  const logoUrl = verifiedLogoUrl(domain);
  if (!logoUrl) return null;
  return Object.freeze({
    id: `appstore:${domain}`,
    domain,
    canonicalName: appTitleHead(app.trackName).trim(),
    logoUrl,
    ...withFallback(domain),
    confidence: 0.9,
    source: 'app-store',
  });
}

async function searchAppStore(
  candidate: string,
  country: string | null,
  generation: number,
  gone: AbortSignal,
): Promise<RemoteMerchantLogo | null | undefined> {
  const url = appStoreSearchUrl(candidate, country);
  if (!url) return null;
  // Wanted while any row asking for this merchant is still mounted.
  const stillWanted = () => isLogoCacheGenerationCurrent(generation) && !gone.aborted;
  const response = await withAppStoreSlot(() => fetchJson(url, {}, gone), stillWanted, gone);
  if (!response || !stillWanted()) return undefined;
  // Apple answers 400 for a storefront it does not have: a stable "no app". Anything
  // else (403 and 429 are how a rate limit shows, 5xx an outage) is transient.
  if (response.status === 400 || response.status === 404) return null;
  const results = (response.body as { results?: unknown } | null)?.results;
  if (!response.ok || !Array.isArray(results)) return undefined;
  for (const app of results) {
    const value = app && typeof app === 'object' ? scoredAppStoreResult(candidate, app as AppStoreResult, country) : null;
    if (value) return value;
  }
  return null;
}

/**
 * A reviewed brand followed by its branch, area or mall, as bank messages print
 * them ("ADNOC Khalidiya 579" is cleaned to "ADNOC Khalidiya"; "Lulu Hypermarket
 * Al Wahda"): the longest leading run of whole words that is an alias of a brand
 * marked `branches` in the reviewed table, unless what follows names another
 * kind of business ("Tesco Bank", "Starbucks Reserve Roastery").
 */
function reviewedBrandPrefix(candidate: string, country: string | null) {
  const words = candidate.normalize('NFKC').trim().split(/\s+/);
  for (let n = words.length - 1; n >= 1; n--) {
    const prefix = words.slice(0, n).join(' ');
    const identity = verifiedBranchIdentity(prefix, country);
    if (!identity) continue;
    const tail = normalized(words.slice(n).join(' ')).split(' ');
    return tail.some(word => /\p{Script=Arabic}/u.test(word) || namesAnotherBusiness(word)) ? null : identity;
  }
  return null;
}

/** The user's country for regional ranking, or null when nobody has said. */
function lookupCountry(): string | null {
  const country = getActiveCountry();
  return country && country !== COUNTRY_UNKNOWN ? country : null;
}

/**
 * 'search' for a merchant row; 'on-device' for a row whose name is a person,
 * a payer or an account (a transfer, income, cash or money moved to
 * investments): only the reviewed catalogue on the phone is used.
 */
export type MerchantLogoLookup = 'search' | 'on-device';

/**
 * Resolve reviewed identities on device without a search, then enrich a
 * sanitized merchant name through Brandfetch Search, then Apple's App Store
 * search. Only the cleaned name leaves the phone, never an amount, a digit,
 * a card or account number, or message text. `signal` is the row's: once
 * every row showing the merchant has scrolled away, its lookup leaves the
 * line and any request in flight is cancelled.
 */
export async function resolveRemoteMerchantLogo(
  title: string,
  signal?: AbortSignal,
  lookup: MerchantLogoLookup = 'search',
): Promise<RemoteMerchantLogo | null> {
  const generation = logoCacheGeneration();
  if (generation === null) return null;
  const candidate = merchantBrandCandidate(title);
  if (!candidate) return null;
  // A card or account row ("ADCB Credit Card •2518") is its bank: use the bank's
  // reviewed domain from the market table rather than searching the whole title.
  // The parser's bank helper also matches substrings inside messages. For
  // artwork, require the issuer's actual name, never "Liv" inside "Olive".
  const issuer = bankBrandForName(candidate);
  const name = normalized(candidate);
  const bankName = issuer && normalized(issuer.name);
  const bank = issuer && bankName && (name === bankName ||
    (BANK_ROW.test(title) && ` ${name} `.includes(` ${bankName} `))) ? issuer : null;
  const country = lookupCountry();
  const identity = verifiedMerchantIdentity(candidate, country)
    ?? (bank?.domain ? { canonicalName: bank.name, domain: bank.domain, logoUrl: bank.logoUrl } : null)
    ?? (issuer ? null : reviewedBrandPrefix(candidate, country));
  if (!identity && (lookup === 'on-device' || hasNoReliableLogo(candidate))) return null;
  if (identity) {
    const logoUrl = identityLogoUrl(identity);
    const fallback = fallbackLogoUrl(identity);
    const artwork = identity.logoUrl ? 'official' : 'icon' in identity && identity.icon === 'site' ? 'site' : 'brandfetch';
    return logoUrl ? Object.freeze({
      id: `${artwork}:${identity.domain}`,
      domain: identity.domain, canonicalName: identity.canonicalName, logoUrl,
      ...(fallback ? { fallbackLogoUrl: fallback } : {}),
      confidence: 1, source: 'verified',
    }) : null;
  }
  // The cleaned name has no digit by now; a reviewed brand's own digits are
  // matched above and never searched.
  if (/\p{N}/u.test(candidate)) return null;
  const key = cacheKey(candidate, country);
  const active = pending.get(key);
  // A lookup every earlier row has left is finishing for nobody: start afresh.
  if (active && !active.callers.gone.aborted) {
    active.callers.join(signal);
    return active.request;
  }
  const callers = logoLookupCallers();
  callers.join(signal);
  if (callers.gone.aborted) return null;
  const { gone } = callers;
  // A bank or card row's name is a bank's: it goes to Brandfetch only, never to Apple.
  const appStoreAllowed = !BANK_ROW.test(title);
  const request = (async () => {
    const cached = readCached(candidate, country);
    if (cached !== undefined) return cached;
    // A Brandfetch miss is remembered on its own, so a row whose App Store turn
    // was dropped does not search Brandfetch again when it comes back.
    let found = brandfetchMissed(candidate, country) ? null : await searchBrandfetch(candidate, country, generation, gone);
    if (found === null && appStoreAllowed) {
      rememberBrandfetchMiss(candidate, country, generation);
      found = await searchAppStore(candidate, country, generation, gone);
    }
    if (!isLogoCacheGenerationCurrent(generation)) return null;
    // Nobody is left to show it: neither an answer nor a miss is remembered.
    if (gone.aborted) {
      abandonedLookups += 1;
      return null;
    }
    if (found !== undefined) writeCached(candidate, country, found, generation);
    return isLogoCacheGenerationCurrent(generation) ? found ?? null : null;
  })().finally(() => {
    if (pending.get(key)?.request === request) pending.delete(key);
  });
  pending.set(key, { request, callers });
  notePending();
  return request;
}

/** Source-free process-lifetime counters for tester diagnostics. */
export function getMerchantLogoCacheDiagnostics() {
  return {
    memoryEntries: memory.size,
    memoryLimit: MAX_MEMORY_CACHE_ENTRIES,
    peakMemoryEntries,
    pendingEntries: pending.size,
    peakPendingEntries,
    queuedSearches: searchWaiters.length,
    peakQueuedSearches,
    searchLimit: MAX_CONCURRENT_SEARCHES,
    memoryEvictions,
    abandonedLookups,
  };
}

function clearMerchantLogoMemoryCache(): void {
  // Lookups started before an erase or a switch to local-only mode leave the line.
  for (const { callers } of pending.values()) callers.abandon();
  memory.clear();
  pending.clear();
  peakMemoryEntries = 0;
  peakPendingEntries = 0;
  peakQueuedSearches = 0;
  memoryEvictions = 0;
  abandonedLookups = 0;
}

registerLogoCacheReset(clearMerchantLogoMemoryCache);
