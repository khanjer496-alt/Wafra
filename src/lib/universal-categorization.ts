import type { CategoryId, TransactionType } from '@/lib/types';
import type { UniversalBankEvent } from '@/lib/universal-types';
import { matchBrandCategory, PAYMENT_SERVICE_PREFIX, platformOfDescriptor } from '@/lib/brand-categories';
import { categorySupportsType, readMerchantCategoryOverride, scopedMerchantOverrideKey } from '@/lib/categories';
import { classifyMerchantDescription, normalizeArabic, normalizeServiceName, stripInvisible } from '@/lib/sms-parser';
import { tradeCategory } from '@/lib/trade-words';

export type CategorizationMeaning = 'purchase' | 'refund' | 'own-transfer' | 'card-payment' |
  'cash-withdrawal' | 'fee' | 'salary' | 'business-income' | 'unknown';
export interface DirectionalCategoryRule {
  merchant: string;
  type: TransactionType;
  category: CategoryId;
}
export interface CategorizationInput {
  /** An extracted seller/description, never the whole bank notification. */
  merchant: string;
  type: TransactionType;
  meaning?: CategorizationMeaning;
  /** Optional source-market refinement; absence and other countries use the global vocabulary. */
  market?: string;
  manualCategory?: CategoryId;
  overrides?: Readonly<Record<string, CategoryId>>;
  rules?: readonly DirectionalCategoryRule[];
}
export interface CategorySuggestion {
  merchant: string;
  category: CategoryId;
  source: 'manual' | 'merchant-rule' | 'movement' | 'merchant-activity' | 'merchant-vocabulary' | 'unresolved';
  reason: string;
  needsReview: boolean;
}

const key = (value: string): string => normalizeArabic(value).normalize('NFKC').replace(/\s+/gu, ' ').trim().toLowerCase();
const PROCESSOR_PREFIX = /^(?:paypal|stripe|sq|square|tap|2c2p|opn|ziina|mamo)\s*[*]\s*/iu;
const PROCESSOR_ONLY = /^(?:paypal|stripe|sq|square|tap|2c2p|opn|ziina|mamo)$/iu;
// A freelance marketplace or payment plan does not identify what was bought.
// Qualified local businesses (FIVERR GENERAL TRADING) still reach activity rules.
// Tabby/Tamara/Postpay/Cashew are NOT here: a payment whose payee is one of
// them is the instalment of a purchase, filed Shopping by the SMS vocabulary
// (BNPL_PAYEE_RE in sms-parser.ts), and this layer must agree with it.
/** What a purchase inside an app can be, whatever the app is called. */
const SOLD_AS_AN_APP: ReadonlySet<string> = new Set(['entertainment', 'education', 'software', 'telecom', 'health', 'other']);
const OPAQUE_PLATFORM = /^(?:fiverr(?:\.com)?(?:\s+pro)?|klarna(?:\.com)?)$/iu;
const MONEY_SERVICE = /^(?:(?:al\s*ansari|al\s*fardan|lulu|uae|sharaf|index|orient|wall\s*street|al\s*rostamani|gcc|joyalukkas)\s+exchange|western\s+union|moneygram|stc\s*pay|urpay)\b/iu;
const words = (...terms: string[]): RegExp => new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\p{N}])`, 'iu');
const ACTIVITY: readonly [RegExp, CategoryId][] = [
  [/\b(?:supermarket|hypermarket|grocer(?:y|ies))\b|سوبر\s*ماركت|بقال[ةه]/iu, 'groceries'],
  [/\b(?:restaurant|caf[eé]|cafeteria|coffee|bakery|bistro|pizzeria)\b|مطعم|مقه[ىي]|كافتيريا/iu, 'dining'],
  [/\b(?:pharmacy|hospital|clinic|dental|medical\s+cent(?:er|re))\b|صيدلي[ةه]|مستشف[ىي]|عياد[ةه]/iu, 'health'],
  [/\b(?:salon|barber|spa)\b|صالون|حلاق/iu, 'personal-care'],
  [/\b(?:furniture|garments?|hardware|jewellery|jewelry)\b|اثاث|أثاث|ملابس/iu, 'shopping'],
  [/\b(?:garage|motors|car\s+wash|auto\s+repair|spare\s+parts)\b/iu, 'transport'],
  [/\b(?:plumbing|locksmith|landscaping|interior\s+design)\b|(?<!dry )\bcleaning\b/iu, 'home-services'],
  [/\b(?:airlines?|airways|hotels?|resorts?)\b/iu, 'travel'],
  // "KINGS COLLEGE HOSPITAL" is a hospital.
  [/\b(?:tuition|university|college|school)\b(?!\s+(?:hospitals?|clinics?|dental|medical)\b)|مدرس[ةه]|جامع[ةه]/iu, 'education'],
  [words('supermarché', 'épicerie', 'supermarkt', 'lebensmittel', 'supermercado', 'supermercato', 'alimentari', 'सुपरमार्केट', 'किराना'), 'groceries'],
  [/超市|スーパーマーケット/u, 'groceries'],
  [words('boulangerie', 'bäckerei', 'restaurante', 'ristorante', 'panetteria', 'bakkerij', 'padaria', 'रेस्तरां'), 'dining'],
  [/餐厅|餐廳|レストラン/u, 'dining'],
  [words('pharmacie', 'apotheke', 'farmacia', 'farmácia', 'apotheek', 'फार्मेसी', 'eczane', 'eczanesi', 'eczanesİ'), 'health'],
  [/药店|藥店|薬局|医院|醫院/u, 'health'],
  [words('friseur', 'coiffeur', 'peluquería', 'parrucchiere', 'kapsalon', 'cabeleireiro', 'salão de beleza'), 'personal-care'],
  [words('waterbedrijf'), 'utilities'],
  [words('telekom'), 'telecom'],
  [words('université', 'universität', 'universidad', 'università', 'universiteit', 'universidade'), 'education'],
  [words('software', 'logiciel', 'सॉफ्टवेयर'), 'software'],
  [/ソフトウェア|软件|軟體/u, 'software'],
];

/**
 * Does the vocabulary's reading come from a word OUTSIDE the brand's own name?
 * KROGER FUEL, TESCO PETROL and TARGET OPTICAL state their activity beside the
 * chain, and that word is the better evidence; WHOLE FOODS MARKET was read as
 * dining only through the brand's own "foods". The brand's words come from its
 * table pattern (letters only), removed whole-word from the descriptor.
 * UK banks print nearly every purchase at Tesco as "TESCO STORES 3297": words
 * every chain carries say nothing about its trade, and a grocer's "food" or
 * "market" says only that it is a grocer. A food court is still a place to eat.
 */
const BEHIND_ANY_CHAIN = /(?<![\p{L}\p{N}])(?:(?:food\s?|super)?stores?|shops?|outlets?|retail|group|express|extra|metro|local|online|internet|cent(?:er|re|rum)s?|zentrum|plaza|mall|discounts?|trading)(?![\p{L}\p{N}])/giu;
const BEHIND_A_GROCER = /(?<![\p{L}\p{N}])(?:foods?(?!\s+(?:court|truck))|food\s?halls?|(?:super|hyper)?\s?markets?|s?\/?mkts?)(?![\p{L}\p{N}])/giu;
function wordsBesideBrand(merchant: string, pattern: string): string {
  const brandWords = new Set(pattern.replace(/\(\?:[^)]*\)\??/g, ' ').replace(/[^A-Za-z0-9]+/g, ' ').trim().toLowerCase().split(/\s+/).filter(Boolean));
  return merchant.split(/\s+/).filter((word) => !brandWords.has(word.replace(/[^A-Za-z0-9]/g, '').toLowerCase())).join(' ');
}
function vocabularyOutsideBrand(beside: string, own: CategoryId, category: CategoryId, market: 'AE' | 'SA' | null): boolean {
  const telling = beside.replace(BEHIND_ANY_CHAIN, ' ');
  const remainder = (own === 'groceries' ? telling.replace(BEHIND_A_GROCER, ' ') : telling).replace(/\s+/g, ' ').trim();
  return !!remainder && classifyMerchantDescription(remainder, 'expense', market).categoryGuess === category;
}

/** The petrol station of a supermarket: "TESCO PFS 2323", "ASDA PAY @ PUMP", "SAMSCLUB #1234 GAS". */
const GROCERS_PUMP = /(?<![\p{L}\p{N}])(?:pfs|pay\s?(?:@|at)\s?(?:the\s)?pump|gas(?:olin[ae]|\s?bar)?|tanken|benzina|bencina|brandstof|drivmedel|combust[ií]ve(?:l|is))(?![\p{L}\p{N}])/iu;
/** What a department store sells as food is groceries, not a meal: "HARRODS FOOD HALL". */
const STORES_FOOD = /(?<![\p{L}\p{N}])(?:food\s?halls?|simply\s+food)(?![\p{L}\p{N}])/iu;

/** What the words beside a known chain say it sold, in any language: "EDEKA TANKSTELLE", "E.LECLERC VOYAGES", "FNAC BILLETTERIE". */
function tradeBesideBrand(beside: string, own: CategoryId): CategoryId | null {
  if (own === 'groceries' && GROCERS_PUMP.test(beside)) return 'transport';
  if (own === 'shopping' && STORES_FOOD.test(beside)) return 'groceries';
  const told = tradeCategory(beside);
  // "TfL Travel Charge" is a fare: what a carrier calls travel is its own trade.
  if (own === 'transport' && told === 'travel') return null;
  return told === own || told === 'shopping' || told === 'groceries' ? null : told;
}

const suggestion = (merchant: string, category: CategoryId, source: CategorySuggestion['source'], reason: string): CategorySuggestion => ({
  merchant, category, source, reason, needsReview: source === 'unresolved',
});

function merchantRule(input: CategorizationInput, names: string[]): { category?: CategoryId; conflict?: true } {
  for (const name of names) {
    const matches = (input.rules ?? []).filter((rule) => rule.type === input.type && key(rule.merchant) === key(name) &&
      categorySupportsType(rule.category, input.type));
    const unique = [...new Set(matches.map((rule) => rule.category))];
    if (unique.length > 1) return { conflict: true };
    if (unique.length) return { category: unique[0] };
  }
  // Directional decisions win over legacy aliases. Within either tier, the
  // exact source name precedes a cleaned/canonical fallback name.
  for (const scopedOnly of [true, false]) for (const name of names) {
    if (scopedOnly && !Object.prototype.hasOwnProperty.call(input.overrides ?? {}, scopedMerchantOverrideKey(name, input.type))) continue;
    const category = readMerchantCategoryOverride(input.overrides, name, input.type);
    if (category) return { category };
  }
  return {};
}

/**
 * Category proposals consume the extracted seller and financial meaning only.
 * Existing vocabulary remains the baseline; policy resolves contradictory
 * activity, payment-processor and user-rule evidence before using that guess.
 * No transaction, amount, transfer flag or stored user decision is changed here.
 */
export function categorizeMerchant(input: CategorizationInput): CategorySuggestion {
  if (!input || (input.type !== 'income' && input.type !== 'expense')) {
    return suggestion('', 'other', 'unresolved', 'direction-unresolved');
  }
  const raw = typeof input.merchant === 'string' ? input.merchant.trim() : '';
  const safe = raw.length <= 256 && !/[\u0000-\u001F\u007F-\u009F]/u.test(raw);
  let merchant = safe ? stripInvisible(raw).normalize('NFKC').replace(/\s+/gu, ' ').trim() : '';
  if (input.manualCategory && categorySupportsType(input.manualCategory, input.type)) {
    return suggestion(merchant, input.manualCategory, 'manual', 'user-transaction-choice');
  }
  const meaning = input.meaning ?? 'unknown';
  const neutral = ['refund', 'own-transfer', 'card-payment', 'fee'].includes(meaning);
  if (neutral) return suggestion(merchant, 'other', 'movement', meaning);
  if (meaning === 'cash-withdrawal' && input.type === 'expense') {
    return suggestion(merchant || 'ATM withdrawal', 'cash-withdrawal', 'movement', meaning);
  }
  if (!safe || !merchant) return suggestion('', 'other', 'unresolved', 'merchant-unresolved');
  if (/\b(?:card|account)\b[\s\S]{0,100}\b(?:ending|credited|debited|charged|used)\b/iu.test(merchant) &&
    /\b[A-Z]{3}\s*[\d,.]+/iu.test(merchant)) {
    return suggestion('', 'other', 'unresolved', 'notification-is-not-a-merchant');
  }
  // "PAYPAL *INST XFER" is PayPal's own line: no shop stands behind that star.
  if (/^paypal\s*\*/iu.test(merchant) && !PAYMENT_SERVICE_PREFIX.test(merchant)) merchant = platformOfDescriptor(merchant, input.market) ?? merchant;
  // These are processor delimiters already represented in the parser corpus.
  // Removing a rail does not say what the remaining seller trades in.
  for (let depth = 0; depth < 3 && PROCESSOR_PREFIX.test(merchant); depth++) {
    merchant = merchant.replace(PROCESSOR_PREFIX, '').trim();
  }
  if (PROCESSOR_PREFIX.test(merchant)) return suggestion(merchant, 'other', 'unresolved', 'processor-prefix-limit');
  const market = input.market === 'AE' || input.market === 'SA' ? input.market : null;
  // "ROSSI COSTRUZIONI SPA": in Italy and Chile the end of a company's name, not a day at the spa.
  if (/^(?:IT|CL)$/i.test(input.market ?? '')) merchant = merchant.replace(/(?<=\S)\s+S\.?\s?P\.?\s?A\.?$/iu, '');
  // Google bills for apps other people made: there "Candy Crush" is a game and no sweet shop, "Restaurant Story" no restaurant.
  const appByGoogle = /^google\s*\*/iu.test(merchant);
  const activities = appByGoogle ? [] : [...new Set(ACTIVITY.filter(([pattern]) => pattern.test(merchant)).map(([, category]) => category))];
  const canonical = normalizeServiceName(merchant);
  if (!canonical) {
    merchant = platformOfDescriptor(merchant, input.market, (name) => normalizeServiceName(name) !== null) ?? merchant;
    // Toast's and iFood's codes say a restaurant was paid, often nothing else does ("TST* BLUE HARBOR"): they stay, and the row shows the name alone.
    if (PAYMENT_SERVICE_PREFIX.test(merchant) && !/^(?:tst|toast|ifd)\b/iu.test(merchant)) merchant = merchant.replace(PAYMENT_SERVICE_PREFIX, '');
  }
  // A protected non-service business must keep its own name. Canonicalizing
  // CLAUDE RESTAURANT to CLAUDE would erase the very evidence used to classify it.
  const canonicalCategory = canonical ? classifyMerchantDescription(canonical, 'expense', market).categoryGuess : null;
  const safeCanonical = canonical && (!activities.length || activities.includes(canonicalCategory!)) ? canonical : merchant;
  const rule = merchantRule(input, [raw, merchant, safeCanonical]);
  if (rule.conflict) return suggestion(merchant, 'other', 'unresolved', 'conflicting-merchant-rules');
  if (rule.category) return suggestion(safeCanonical, rule.category, 'merchant-rule', 'user-merchant-choice');
  if (input.type === 'income') {
    if (meaning === 'salary') return suggestion(merchant, 'salary', 'movement', meaning);
    if (meaning === 'business-income') return suggestion(merchant, 'business', 'movement', meaning);
    return suggestion(merchant, 'other', 'unresolved', 'income-purpose-unresolved');
  }
  if (meaning === 'salary' || meaning === 'business-income') {
    return suggestion(merchant, 'other', 'unresolved', 'meaning-direction-conflict');
  }
  if (PROCESSOR_ONLY.test(merchant)) return suggestion(merchant, 'other', 'unresolved', 'processor-does-not-identify-trade');
  if (MONEY_SERVICE.test(merchant)) return suggestion(merchant, 'other', 'unresolved', 'financial-purpose-unresolved');
  if (OPAQUE_PLATFORM.test(merchant) || (canonical && OPAQUE_PLATFORM.test(canonical))) {
    return suggestion(safeCanonical, 'other', 'unresolved', 'platform-purchase-unresolved');
  }
  // Named exceptions are existing redacted/canonical specimens. They outrank
  // regional substring matches, which cannot make an exchange house a grocer.
  if (/^mark\s*(?:&|and)\s*save$/iu.test(merchant)) {
    return suggestion('Mark & Save', 'groceries', 'merchant-vocabulary', 'canonical-merchant');
  }
  if (/^danube\s+home\b/iu.test(merchant)) {
    return suggestion(merchant, 'shopping', 'merchant-vocabulary', 'qualified-merchant');
  }
  if (activities.length > 1) return suggestion(merchant, 'other', 'unresolved', 'conflicting-merchant-activity');
  if (activities.length === 1) return suggestion(safeCanonical, activities[0], 'merchant-activity', 'explicit-merchant-activity');
  if (/\bgeneral\s+trad(?:e|ing)\b/iu.test(merchant)) {
    return suggestion(merchant, 'shopping', 'merchant-activity', 'explicit-retail-activity');
  }
  if (/\binterior\s+decor\b|\bmarketing\b/iu.test(merchant) && !canonical) {
    return suggestion(merchant, 'other', 'unresolved', 'merchant-activity-unresolved');
  }
  // The curated brand table needs an explicit non-AE/SA market: AE/SA keep
  // their launch-tested vocabulary untouched, and an absent market could
  // still be an AE/SA user. Where it applies and CONTRADICTS the generic
  // substring vocabulary, the whole named chain wins: WHOLE FOODS MARKET is a
  // grocer, and the vocabulary's "food" read it as dining; TfL Travel Charge
  // is transport, not travel. Where both agree the vocabulary answer stands,
  // and every entry is a specific chain, never a bare activity word.
  const brandMarket = typeof input.market === 'string' ? input.market.trim().toUpperCase() : '';
  const brand = /^[A-Z]{2}$/.test(brandMarket) && brandMarket !== 'AE' && brandMarket !== 'SA'
    ? matchBrandCategory(merchant, brandMarket) : null;
  const described = classifyMerchantDescription(appByGoogle ? canonical ?? `GOOGLE *${merchant}` : merchant, 'expense', market);
  const result = appByGoogle ? { ...described, merchant: canonical ?? merchant } : described;
  if (appByGoogle && !canonical && !SOLD_AS_AN_APP.has(result.categoryGuess)) return suggestion(merchant, 'other', 'unresolved', 'merchant-activity-unresolved');
  const beside = brand && !canonical ? wordsBesideBrand(merchant, brand.pattern) : '';
  const told = brand && beside ? tradeBesideBrand(beside, brand.category) : null;
  if (told && told !== result.categoryGuess) return suggestion(result.merchant, told, 'merchant-activity', 'explicit-merchant-activity');
  if (brand && (result.categoryGuess === 'other' || (brand.category !== result.categoryGuess && !canonical &&
    !vocabularyOutsideBrand(beside, brand.category, result.categoryGuess, market)))) {
    return suggestion(result.merchant, brand.category, 'merchant-vocabulary', 'curated-brand-table');
  }
  if (result.categoryGuess === 'other') {
    // What the shop says it sells, in its own language ("PARTURI-KAMPAAMO", "ФИТНЕС КЛУБ"). AE/SA keep their vocabulary, as above.
    const trade = /^[A-Z]{2}$/.test(brandMarket) && !market ? tradeCategory(merchant) : null;
    return trade ? suggestion(result.merchant, trade, 'merchant-activity', 'explicit-merchant-activity')
      : suggestion(result.merchant, 'other', 'unresolved', 'merchant-activity-unresolved');
  }
  if (result.categoryGuess === 'telecom' && market !== 'AE' && /\bdu\b/iu.test(merchant) &&
    !/\b(?:telecom|mobile|postpaid|prepaid|internet|telephone)\b/iu.test(merchant)) {
    return suggestion(merchant, 'other', 'unresolved', 'ambiguous-regional-merchant');
  }
  // Keep a source descriptor if its cleaned alias alone loses the activity
  // that justified the category (for example LIME*RIDE COST -> bare Lime).
  const canonicalKeepsCategory = appByGoogle || classifyMerchantDescription(result.merchant, 'expense', market).categoryGuess === result.categoryGuess;
  return suggestion(canonicalKeepsCategory ? result.merchant : merchant, result.categoryGuess,
    'merchant-vocabulary', 'existing-merchant-vocabulary');
}

export function suggestUniversalCategory(
  event: UniversalBankEvent,
  options: Omit<CategorizationInput, 'merchant' | 'type' | 'meaning'> & { type?: TransactionType } = {},
): CategorySuggestion {
  const type = options.type ?? (event.direction === 'debit' ? 'expense' : event.direction === 'credit' ? 'income' : null);
  if (!type) return suggestion(event.merchant.value ?? '', 'other', 'unresolved', 'direction-unresolved');
  const meaning: CategorizationMeaning = event.family === 'refund' ? 'refund'
    : event.family === 'card-payment' ? 'card-payment'
      : event.family === 'cash-withdrawal' ? 'cash-withdrawal'
        : event.family === 'fee' ? 'fee' : 'unknown';
  return categorizeMerchant({ ...options, type, meaning, merchant: event.merchant.value ?? '' });
}
