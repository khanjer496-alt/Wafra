import { NEUTRAL_MARKET_ID } from '@/lib/country';
import type { CategoryId } from '@/lib/types';

/**
 * Market packs: everything country-specific lives here as data — currency,
 * bank sender-ID registry (with website domains for logo lookup), and local
 * merchant/utility vocabulary. The parser, subscriptions, dues and insights
 * engines are market-agnostic and read the active pack at call time.
 *
 * Adding a country = adding one pack to MARKETS. Nothing else changes.
 */

export interface BankDef {
  re: RegExp;
  name: string;
  color: string;
  /** Bank website, used to fetch its logo (favicon) at runtime. */
  domain?: string;
  /**
   * The bank's own App Store icon, for a bank whose domain has no correct
   * logo on Brandfetch. Validated against the allowed logo hosts before use.
   */
  logoUrl?: string;
  /**
   * The bank that actually issues this brand's cards, when the brand is a
   * digital sub-brand rather than a licence of its own. Liv is Emirates NBD's
   * app; a Liv card and an ENBD card with the same last four digits are one
   * piece of plastic, filed twice because two sender IDs describe it.
   *
   * This is NOT a display alias — the brands stay distinct everywhere the user
   * can see them. It only says whose card it is when deciding whether two rows
   * are the same card.
   */
  issuer?: string;
}

export interface MarketPack {
  id: string;
  name: string;
  flag: string;
  currency: {
    code: string;
    /** How amounts render: "AED 1,234". */
    display: string;
    /** Regex alternatives the parser accepts for this currency in SMS. */
    aliases: string[];
  };
  banks: BankDef[];
  /** Market-specific category keywords, checked before the global list. */
  keywords: [RegExp, CategoryId][];
}

/**
 * Category vocabulary in Arabic, shared by both Gulf packs.
 *
 * A merchant named in Arabic matched nothing at all — every Arabic charge
 * landed in `other`, which is the category that makes the whole app look
 * broken, because it is the one the user sees and cannot explain.
 *
 * Two kinds of entry, both facts rather than guesses: the common noun for a
 * kind of shop (مطعم is "restaurant", صيدليه is "pharmacy"), and the Arabic
 * spelling of a chain the English list already knows (كارفور is Carrefour,
 * نون is noon). Nothing here is a transliteration invented for the purpose.
 *
 * EVERY LITERAL BELOW IS WRITTEN POST-FOLD, and that is not a style choice.
 * `guessCategory` normalises its input through `foldOrthography` before it
 * reaches this table — آ أ إ ٱ collapse to ا, ى to ي, ة to ه, ؤ to و, ئ to ي —
 * so a rule spelled the natural way can NEVER fire. It does not throw, it does
 * not warn, and the list still reads like coverage: مقهى, قهوة, صيدلية, تأمين,
 * إيجار, أوبر, أدنوك, أمازون and الإمارات were all dead on arrival, which is
 * eleven of these twenty-four rules matching nothing at all while the file
 * claimed a full Arabic vocabulary.
 *
 * Folding also collapses pairs that used to be written out twice (بقالة/بقاله,
 * إيجار/ايجار, أدنوك/ادنوك): post-fold they are the same string, so only one
 * survives. That is the point — one spelling, matched once.
 *
 * parser.test.js asserts that `foldOrthography` is the identity on every source
 * string in this table, so a rule added in natural spelling fails the suite
 * instead of quietly matching nothing.
 */
const ARABIC_KEYWORDS: [RegExp, CategoryId][] = [
  // shop kinds — the noun does the work
  [/مطعم|مطاعم|كافيه|مقهي|قهوه/, 'dining'],
  [/سوبرماركت|بقاله|تموين|هايبر|جمعيه/, 'groceries'],
  // "طبي" is BOUNDED, and the boundary is load-bearing: Arabic letters are not
  // `\w`, so `\b` cannot express it and an unanchored طبي matches inside
  // تطبيق — "application". Etisalat's Arabic payment receipt says it was paid
  // through "تطبيق إتصالات" (the Etisalat app), and 29 real telecom bills in
  // the accuracy corpus were filed as HEALTH by that one substring. This table
  // is consulted BEFORE the parser's own, so fixing only that copy changed
  // nothing. The article and the endings are spelled out so الطبية and طبيب
  // still match.
  [/صيدليه|مستشفي|مستوصف|عياده|(?:^|[^ء-ي])(?:ال)?طبي(?:ه|ات|ب|به|بات|ين)?(?![ء-ي])|مختبر/, 'health'],
  [/محطه|وقود|بنزين|مواقف|موقف/, 'transport'],
  [/كهرباء|مياه|ماء|غاز/, 'utilities'],
  [/اتصالات|جوال|هاتف|انترنت/, 'telecom'],
  [/مدرسه|جامعه|رسوم\s*دراسيه/, 'education'],
  [/فندق|طيران|تذكره\s*سفر|سياحه|سفر/, 'travel'],
  [/تامين/, 'health'],
  [/ايجار/, 'rent'],
  [/صالون|حلاق|تجميل|مشغل/, 'personal-care'],
  // chains the English vocabulary already knows, in their Arabic spelling
  [/كارفور/, 'groceries'],
  [/لولو/, 'groceries'],
  [/العثيم|اسواق\s*عبدالله/, 'groceries'],
  [/التميمي|بنده|الدانوب|نستو/, 'groceries'],
  [/نون(?!\s*يه)/, 'shopping'],
  [/طلبات|كريم\s*ناو|هنقرستيشن|جاهز/, 'dining'],
  [/كريم|اوبر/, 'transport'],
  [/ادنوك|اينوك|ارامكو/, 'transport'],
  [/سالك|درب/, 'transport'],
  [/امازون|نمشي|شي\s*ان/, 'shopping'],
  [/نتفلكس|نتفليكس|سبوتيفاي|شاهد|ستارزبلاي/, 'entertainment'],
  [/دو\b|اتصالات\s*الامارات|موبايلي|زين|اس\s*تي\s*سي/, 'telecom'],
];

/**
 * Merchants that belong to no single market pack.
 *
 * A UAE card is used abroad, and the acquirer's descriptor is the same string
 * whichever country the CARD was issued in. Nothing here is UAE- or Saudi-
 * specific, so it is shared by every pack the way ARABIC_KEYWORDS is, rather
 * than copied into each.
 *
 * THE BAR FOR AN ENTRY IS THAT THE NAME SAYS WHAT WAS BOUGHT. A store code, a
 * processor prefix and a person's name all say nothing, and `other` is the
 * honest answer for those — see the report in the commit that added this list
 * for the ones deliberately left alone (2C2P, FAT*THE VIOLE, SP ALL-CHARMS,
 * MARFAA, CRO, TUBA INT...). Every rule below fires on a real message from the
 * accuracy corpus; none was written against an invented descriptor.
 *
 * These are consulted BEFORE the parser's own global vocabulary, so a rule here
 * can take a category AWAY from a better answer. That is why each one is
 * anchored on a whole brand token and never on a bare English word: `CENTRAL`,
 * `TOPS` and `SPA` all appear in this corpus and none of them is safe alone.
 */
const CROSS_BORDER_KEYWORDS: [RegExp, CategoryId][] = [
  // McDonald's own acquirer descriptor is "MCD-<store number> <location>", so
  // the brand never appears in full: "MCD-0297 PHUKET AIRPO PHUKET THA". The
  // digit after the hyphen is what makes this a store code and not a word.
  [/\bmcd-\s?\d/i, 'dining'],
  // Central Group's Thai malls and department stores, e.g. "PZD131 CENTRAL
  // PHUKET". "Central" alone is in half the street addresses on earth — and in
  // "central bank" — so the brand only counts with one of its own mall names
  // behind it. CentralPlaza is deliberately absent: the global vocabulary
  // already files any `plaza` as shopping, so it needs nothing from here.
  [/\bcentral\s*(?:phuket|festival|pattaya|embassy|chidlom|ladprao|world)\b|\bcentralworld\b/i, 'shopping'],
  // Thailand's beauty-and-wellness booking platform, which arrives behind Opn's
  // processor prefix as "OPN*gowabi.com".
  [/\bgowabi\b/i, 'personal-care'],
  // A ticketed spectator sport: "PATONG BOXING STADIUM". `\bstadium\b` alone
  // was rejected — Dubai has a metro station called Stadium, and that is
  // transport.
  [/\bmuay\s?thai\b|\bboxing\s+stadium\b/i, 'entertainment'],
  // "PHUKET KART SPEED". A bare `\bkart\b` is one letter from `mart` and `cart`
  // in a field that is routinely truncated, so it carries either the go- prefix,
  // the -ing ending, or a track noun.
  [/\bgo-?karts?\b|\bkarting\b|\bkarts?\s+(?:speed|racing|track|circuit)\b/i, 'entertainment'],
  // The Ancient City outside Bangkok — an open-air museum. The global
  // vocabulary already reads the word `museum`; this landmark does not contain
  // it.
  [/\bmuang\s?boran\b/i, 'entertainment'],
  // A travel document bought for a trip: "E-VISA VIET NAM HA NOI VNM". The
  // hyphen-or-nothing spelling is load-bearing — a bare `visa` is the card
  // network, and every second card alert names it.
  [/\be-?visas?\b/i, 'travel'],
  // Bangkok's older international airport, as "CF-1024 DON MUANG BANGKOK THA".
  // Kept as a place name rather than a generic `airport` rule, which would
  // outrank the MCD- line above and file an airport McDonald's as travel.
  [/\bdon\s?muang\b/i, 'travel'],
  // Zain is the telecom across Jordan, Kuwait, Bahrain, Iraq and Sudan; the
  // Saudi pack already knows it. It is ALSO a common given name ("Zain Ali
  // Trading"), and `telecom` unlocks the relaxed bill path in subscriptions.ts
  // — a misfire here does not mislabel one row, it mints a monthly bill. So the
  // brand only counts in front of one of its own products or markets, which is
  // what the real descriptor carries: "ZAIN WEBSITE AND SELFC, AMMAN".
  [/\bzain\s+(?:website|self-?care|self-?c\b|telecom|mobile|cash|prepaid|jordan|kuwait|bahrain|jo\b|kw\b|bh\b|iq\b)/i, 'telecom'],
  // "WASSAGY EBOOKS ...". The global vocabulary reads `bookshop` and
  // `book store`; this is the same claim about the same goods.
  [/\be-?books?\b/i, 'shopping'],
  // Bounded merchants from a UAE-issued-card accuracy corpus. Each name has a
  // public trade identity; none relies on PHUKET/DUBAI or another location to
  // decide what was bought. This prevents the old location-driven "Travel"
  // mistake without teaching broad words such as `studio`, `home` or `spa` to
  // classify unrelated businesses.
  [/\bl'?eto\s+(?:dubai|riyadh|jeddah|caffe|cafe|restaurant)\b/i, 'dining'],
  [/\blittle\s+bangkok\b|\bakiba\s+dori\b|\btum\s+rub\s+thai\b/i, 'dining'],
  [/\bbartels\s+c\s+bangkok\b|\bmarush\s+phuket\b|\bloof\s+garden\s+phuket\b|\bphukettique\s+phuket\b/i, 'dining'],
  [/\bmoontree\s*spa\b|\bal\s+mazoon\s+studio\b/i, 'personal-care'],
  [/\bplenary\s+(?:longevity\s+)?wellness\b/i, 'health'],
  [/\bsawadee\s*ka\s*thai\s*souvenirs?\b|\bsawadeekathaisouvenirs\b/i, 'shopping'],
  [/\bmrs\.?\s*wrap\s+co\b/i, 'shopping'],
  [/\blamsat\s+qotunia\s+gar\s+tr\b/i, 'shopping'],
];

const AE: MarketPack = {
  id: 'AE',
  name: 'United Arab Emirates',
  flag: '🇦🇪',
  // The spelled-out forms matter as much as the symbol: an Arabic-locale
  // handset renders the same alert as "50.00 درهم", and without the word the
  // parser saw no currency at all and dropped the transaction. The plural
  // "دراهم" must precede the singular, or "درهم" matches first and leaves a
  // stray letter behind. The parser folds these aliases through the same
  // orthography normalisation it applies to the message, so writing "د.إ"
  // here (rather than the folded "د.ا") is correct and intentional.
  currency: { code: 'AED', display: 'AED', aliases: ['AED', 'Dhs?\\.?', 'د\\.?إ\\.?', 'دراهم', 'درهم'] },
  banks: [
    { re: /enbd|emirates\s*nb(?:d|(?![a-z]))/i, name: 'Emirates NBD', color: '#2B4C9B', domain: 'emiratesnbd.com' },
    { re: /\bfab\b|first\s*abu\s*dhabi/i, name: 'FAB', color: '#00A3E0', domain: 'bankfab.com' },
    { re: /adcb/i, name: 'ADCB', color: '#E4032E', domain: 'adcb.com' },
    { re: /adib/i, name: 'ADIB', color: '#0E5AA7', domain: 'adib.ae' },
    { re: /\bdib\b|dubai\s*islamic/i, name: 'DIB', color: '#00704A', domain: 'dib.ae' },
    { re: /mashreq/i, name: 'Mashreq', color: '#FF5E00', domain: 'mashreqbank.com' },
    { re: /rak\s*bank/i, name: 'RAKBANK', color: '#D71920', domain: 'rakbank.ae' },
    { re: /\bcbd\b/i, name: 'CBD', color: '#00857D', domain: 'cbd.ae' },
    { re: /hsbc/i, name: 'HSBC', color: '#DB0011', domain: 'hsbc.ae' },
    { re: /emirates\s*islamic|\bei\b/i, name: 'Emirates Islamic', color: '#00843D', domain: 'emiratesislamic.ae' },
    { re: /\bsib\b|sharjah\s*islamic/i, name: 'Sharjah Islamic', color: '#006B54', domain: 'sib.ae' },
    { re: /\bnbf\b/i, name: 'NBF', color: '#5C6670', domain: 'nbf.ae' },
    { re: /\bwio\b/i, name: 'Wio', color: '#C4F04A', domain: 'wio.io' },
    // Brandfetch has no logo for liv.me, and liv.ae is another company (App Store 6473088676).
    { re: /\bliv\b/i, name: 'Liv', color: '#00D3B9', domain: 'liv.me', issuer: 'Emirates NBD',
      logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/2c/4e/83/2c4e837d-0217-bffe-72c0-3bc30b11833c/UAEFlagAppIconLivX-0-0-1x_U007ephone-0-0-0-1-0-0-sRGB-0-85-220.jpeg/256x256bb.jpg' },
    { re: /\bajman\s*bank/i, name: 'Ajman Bank', color: '#00747A', domain: 'ajmanbank.ae' },
    { re: /\bcbi\b/i, name: 'CBI', color: '#7A2048', domain: 'cbiuae.com' },
  ],
  // The UAE vocabulary is the current global baseline. Arabic runs first
  // because it is the older, better-tested list; the cross-border chains run
  // after it and before the parser's own global table.
  keywords: [...ARABIC_KEYWORDS, ...CROSS_BORDER_KEYWORDS],
};

const SA: MarketPack = {
  id: 'SA',
  name: 'Saudi Arabia',
  flag: '🇸🇦',
  currency: { code: 'SAR', display: 'SAR', aliases: ['SAR', 'SR', 'ر\\.س', 'ريال'] },
  banks: [
    { re: /al\s*rajhi|alrajhi/i, name: 'Al Rajhi', color: '#2A3C8F', domain: 'alrajhibank.com.sa' },
    // Egypt's "QNBALAHLI" is another bank.
    { re: /\bsnb\b|saudi\s*national|(?<!qnb[\s_-]{0,2})al\s*ahli|\bncb\b/i, name: 'SNB AlAhli', color: '#00A651', domain: 'alahli.com' },
    { re: /riyad\s*bank|riyadbank/i, name: 'Riyad Bank', color: '#00457C', domain: 'riyadbank.com' },
    { re: /alinma/i, name: 'Alinma', color: '#7B2E68', domain: 'alinma.com' },
    { re: /albilad|bank\s*albilad/i, name: 'Bank Albilad', color: '#E63329', domain: 'bankalbilad.com' },
    { re: /\bsab\b|saudi\s*awwal|sabb/i, name: 'SAB', color: '#5C2D91', domain: 'sab.com' },
    { re: /\banb\b|arab\s*national/i, name: 'ANB', color: '#0072BC', domain: 'anb.com.sa' },
    { re: /saudi\s*fransi|\bbsf\b|fransi/i, name: 'Banque Saudi Fransi', color: '#00693E', domain: 'alfransi.com.sa' },
    { re: /aljazira|al\s*jazira|\bjazira\s*bank/i, name: 'Bank AlJazira', color: '#F58220', domain: 'bankaljazira.com' },
    { re: /\bstc\s*(?:pay|bank)|stcpay/i, name: 'stc pay', color: '#4F008C', domain: 'stcbank.com.sa' },
    { re: /\burpay\b/i, name: 'urpay', color: '#00C4B3', domain: 'urpay.com.sa' },
    { re: /\bd360(?:\s*bank)?\b/i, name: 'D360', color: '#111827', domain: 'd360.com' },
  ],
  keywords: [
    [/\bstc\b|mobily|zain|salam\s*mobile/i, 'telecom'],
    [/saudi\s*electric|\bsec\b|marafiq|national\s*water|\bnwc\b/i, 'utilities'],
    [/hungerstation|jahez|mrsool|toyou|the\s*chefz/i, 'dining'],
    [/panda|tamimi|danube|othaim|bindawood|lulu/i, 'groceries'],
    [/petromin|sasco|aldrees|naft/i, 'transport'],
    [/jarir\s+(?:book\s*store|marketing)|مكتبه\s+جرير/i, 'shopping'],
    [/nahdi\s+(?:pharmacy|medical)|صيدليه\s+النهدي/i, 'health'],
    [/flynas|flyadeal|saudia\s+(?:air|airlines?|booking)/i, 'travel'],
    ...ARABIC_KEYWORDS,
    ...CROSS_BORDER_KEYWORDS,
  ],
};

export const MARKETS: readonly MarketPack[] = [AE, SA];

/**
 * The parser pack for every country without a launch-tested one.
 *
 * It carries no bank registry and no country overlay: a user in Germany or
 * the US must never have a sender attributed to a UAE bank, or see UAE banks
 * offered as theirs. Its category vocabulary is the shared language and
 * cross-border list (globalCategoryKeywords), which is exactly what the AE
 * pack uses too, so categorisation is unchanged.
 *
 * The currency lexicon is the UAE one on purpose. It is NOT the user's
 * currency — that is the pinned ledger currency, chosen explicitly before any
 * money is recorded — it is only what the legacy Gulf grammar recognises as
 * "local" when some older code path re-reads a stored message under the
 * active pack. Keeping it identical to what these users ran under before
 * (every non-Gulf user was silently on AE) means no stored row can re-parse
 * differently, while an AED/SAR amount still meets the ledger's currency
 * refusal exactly as before. It is deliberately absent from MARKETS: the
 * relay, the Worker and every "known markets" lookup see only AE and SA.
 */
const NEUTRAL: MarketPack = {
  id: NEUTRAL_MARKET_ID,
  name: 'Worldwide',
  flag: '\u{1F30D}',
  currency: AE.currency,
  banks: [],
  keywords: [...ARABIC_KEYWORDS, ...CROSS_BORDER_KEYWORDS],
};

/** Shared language and cross-border vocabulary without any country overlay. */
export function globalCategoryKeywords(): MarketPack['keywords'] {
  return [...ARABIC_KEYWORDS, ...CROSS_BORDER_KEYWORDS];
}

/** Read-only vocabulary lookup for already-validated statement/import rows. */
export function keywordsForMarket(id: 'AE' | 'SA'): MarketPack['keywords'] {
  return MARKETS.find((market) => market.id === id)?.keywords ?? [];
}

let active: MarketPack = AE;

/**
 * ISO 4217 code the STORED `amountFils` are denominated in, or null while the
 * ledger holds no money.
 *
 * `marketId` used to answer two different questions at once: which bank and
 * merchant vocabulary the parser matches senders against, and what currency
 * the stored fils ARE. Only the first is a preference. The second is a fact
 * about money already recorded, and swapping the pack quietly rewrote it —
 * one USD 100.00 charge stored as 36730 fils printed "AED 367" before a
 * country change and "SAR 367" after it, same untouched row, nothing
 * converted. On the Foreign spending screen that figure sits under a heading
 * that literally reads "Converted total".
 *
 * CONVERTING INSTEAD IS THE TRAP. The stored fils are all the app has: there
 * is no per-row rate into the new currency, a historical row's true rate on
 * its own day is not knowable offline, and a conversion pass would silently
 * rewrite every figure the user ever recorded — with no undo, and with the
 * parser, the bank-quoted `fxRate` fields and every hand-entered amount all
 * left describing the old currency. A wrong number is worse than an honest
 * label.
 *
 * So the accounting currency is pinned BY THE LEDGER and is no longer the same
 * setting as the parser market. A USD ledger may still use the UAE parser pack
 * to recognise a UAE bank sender; that must not relabel the stored USD figures.
 * The parser/import boundary separately refuses an AED/SAR posting when it does
 * not match the explicit ledger currency.
 */
let ledgerCurrency: string | null = null;
let ledgerExponent: 0 | 2 | 3 | null = null;

export function getActiveMarket(): MarketPack {
  return active;
}

/**
 * Pin the accounting currency to `code`, or release it with `null` when the
 * ledger holds no money. Anything that is not a three-letter code releases.
 */
export function setLedgerCurrency(code: string | null, exponent: 0 | 2 | 3 = 2): void {
  const wanted = code?.trim().toUpperCase();
  ledgerCurrency = wanted && /^[A-Z]{3}$/.test(wanted) ? wanted : null;
  ledgerExponent = ledgerCurrency ? exponent : null;
}

/** ISO 4217 code pack `id` denominates in — what a ledger recorded under it is. */
export function marketCurrencyCode(id: string): string {
  return (MARKETS.find((m) => m.id === id) ?? AE).currency.code;
}

/** ISO 4217 code the stored fils are denominated in. */
export function ledgerCurrencyCode(): string {
  return ledgerCurrency ?? active.currency.code;
}

/** The accounting currency already committed to disk, or null on a fresh ledger. */
export function pinnedLedgerCurrencyCode(): string | null {
  return ledgerCurrency;
}

/** Persisted minor-unit exponent; never re-derived from mutable ISO metadata. */
export function ledgerCurrencyExponent(): 0 | 2 | 3 {
  return ledgerExponent ?? 2;
}

/** How that currency renders in front of an amount: the "AED" in "AED 1,234". */
export function ledgerCurrencyDisplay(): string {
  if (!ledgerCurrency) return active.currency.display;
  return (
    MARKETS.find((m) => m.currency.code === ledgerCurrency)?.currency.display ?? ledgerCurrency
  );
}

/**
 * Parser-market selection is independent from the ledger accounting currency.
 * The neutral pack is selectable (a country without a launch pack), but it is
 * not a member of MARKETS.
 */
export function canSelectMarket(id: string): boolean {
  return id === NEUTRAL_MARKET_ID || MARKETS.some((market) => market.id === id);
}

/**
 * Select the parser market pack. This changes bank/sender vocabulary only; it
 * never changes `ledgerCurrency`, which is the accounting fact used to render
 * stored money. Invalid ids change nothing and return false.
 */
export function setActiveMarket(id: string): boolean {
  if (!canSelectMarket(id)) return false;
  active = id === NEUTRAL_MARKET_ID ? NEUTRAL : MARKETS.find((m) => m.id === id)!;
  return true;
}

const AED_ALERT = /\b(?:AED|Dhs?\.?)\b|(?<![ء-ي])د\.?[إا]\.?(?![ء-ي])|دراهم|درهم/iu;
/** "أرسل" (sent), "رسوم" (fees) and "رسالة" hold the two letters of the riyal's short form, which stands alone. */
const SAR_ALERT = /\b(?:SAR|SR)\b|(?<![ء-ي])ر\.?\s?س\.?(?![ء-ي])|ريال/iu;
// STC Bank glues the code to the figure ("Amount:100SR"). That form is weaker
// evidence — "Ref 5521SR" is a reference — so it counts only when nothing in
// the body names the dirham.
const SAR_GLUED_ALERT = /(?<=\d)(?:SAR|SR)\b/iu;
// ADCB glues the code to the figure the other way round ("used for
// AED29.05", "Avl. Cr.limit is AED4,000.00"), which AED_ALERT's word boundary
// cannot see; with no sender that left the alert unrouted. Only a whole
// amount counts — the figure may not run into letters ("AED4412B" is a
// ticket, "AEDXTRA" a promo code) — and only as a word of its own: after a
// space, "(" or ":" or at the start. A hyphen-joined field label
// ("Fee-AED2.38 VAT-AED0.019", a parking confirmation charged to the phone
// bill) is not a bank sentence. Like the glued riyal, it yields to a currency
// the body states properly.
const AED_GLUED_ALERT =
  /(?<![^\s(:])AED(?=[0-9][0-9,]*(?:\.[0-9]+)?(?![0-9A-Za-z]))|(?<![^\s(:])[0-9][0-9,]*(?:\.[0-9]+)?AED\b/u;

/**
 * Names a UAE or Saudi bank shares with a bank elsewhere (SAIB is also an
 * Egyptian bank, UAB also one in Myanmar), and UAE banks that text their Saudi
 * customers under the same name. They say which country only to a person who
 * already lives in it. "SCB" is left out: Pakistan's and Thailand's use it too.
 */
const SHARED_SENDERS: Readonly<Record<string, RegExp>> = {
  AE: /^(?:stan\s?chart\w*|standard\s?chartered\b.*|citi(?:bank)?|uab|nbq|al\s?hilal\b.*|al\s?maryah\b.*|mbank\s?uae|zand|ruya)$/i,
  SA: /^(?:enbd|emirates\s?nbd\b.*|fab|saib|gib|meem|baj|barq(?:\s?app)?|tiqmo|mobily\s?pay|enjaz)$/i,
};

/** AED and SAR are each one country's money; an alert that names both says nothing about where it came from. */
const marketOfMoney = (source: string): 'AE' | 'SA' | null => {
  const statedSar = SAR_ALERT.test(source);
  const aed = AED_ALERT.test(source) || (!statedSar && AED_GLUED_ALERT.test(source));
  const sar = statedSar || (!aed && SAR_GLUED_ALERT.test(source));
  if (aed === sar) return null;
  return aed ? 'AE' : 'SA';
};

const launchMarketsFromSender = (sender?: string, source?: string): MarketPack[] => {
  const senderText = sender?.trim() ?? '';
  if (!senderText) return [];
  const named = MARKETS.filter((market) => market.banks.some((bank) => bank.re.test(senderText)));
  if (!SHARED_SENDERS[active.id]?.test(senderText)) return named;
  // Emirates NBD texts people in both countries. Until a ledger says which money the person keeps, the alert's own does.
  const stated = ledgerCurrency || source === undefined ? null : marketOfMoney(source);
  return named.filter((market) => market.id === stated).concat(active).slice(0, 1);
};

/**
 * Resolve only explicit UAE/Saudi sender evidence.
 *
 * This intentionally ignores the message body and currency. Capture uses it
 * as a cheap fast path before the worldwide reviewer: a known Gulf issuer can
 * legitimately quote USD/EUR/INR for a foreign card purchase, so scanning all
 * global institution packs first adds work but no useful routing evidence.
 */
export function detectLaunchMarketFromSender(sender?: string, source?: string): 'AE' | 'SA' | null {
  const senderMarkets = launchMarketsFromSender(sender, source);
  return senderMarkets.length === 1 ? senderMarkets[0].id as 'AE' | 'SA' : null;
}

/**
 * Route the launch-tested Gulf parser from this alert's evidence.
 *
 * Sender identity wins over the quoted currency because a UAE card can make
 * a purchase in SAR and a Saudi card can make one in AED. When the sender is
 * not yet in either registry, AED and SAR themselves are unambiguous market
 * evidence; they choose a parser pack but never prove that money moved.
 */
export function detectLaunchMarketFromAlert(
  source: string,
  sender?: string,
): 'AE' | 'SA' | null {
  const senderMarkets = launchMarketsFromSender(sender, source);
  if (senderMarkets.length === 1) return senderMarkets[0].id as 'AE' | 'SA';
  if (senderMarkets.length > 1) return null;
  return marketOfMoney(source);
}

/**
 * Parse synchronously under one market without changing the user's stored
 * preference. A pinned ledger refuses the other currency before the parser
 * can convert or relabel it.
 */
export function withMarketPackForParsing<T>(
  id: 'AE' | 'SA',
  parse: () => T,
): T | null {
  const pack = MARKETS.find((market) => market.id === id);
  if (!pack || (ledgerCurrency && ledgerCurrency !== pack.currency.code)) return null;
  const previous = active;
  active = pack;
  try {
    return parse();
  } finally {
    active = previous;
  }
}

/**
 * Parser pack from the device locale ("en-SA" → SA). Any locale outside the
 * two launch markets — or none at all — selects the neutral pack. This used
 * to fall back to AE, which silently gave every user in the world the UAE
 * bank registry.
 */
export function detectMarketId(): string {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale ?? '';
    const region = locale.match(/[-_]([A-Za-z]{2})\b/)?.[1]?.toUpperCase();
    if (region && MARKETS.some((m) => m.id === region)) return region;
  } catch {
    // Intl not available — fall through.
  }
  return NEUTRAL_MARKET_ID;
}

/** Bank identity from an SMS sender ID / app package name, per the active market. */
export function bankFromSender(
  sender: string | undefined,
): { name: string; color: string; domain?: string } | null {
  if (!sender) return null;
  for (const b of active.banks) {
    if (b.re.test(sender)) return { name: b.name, color: b.color, domain: b.domain };
  }
  return null;
}

/**
 * The bank a message NAMES, as opposed to the one its sender ID implies.
 *
 * Sender was the only source of bank identity, which is fine until two real
 * cards share their last four digits at different banks — one user holds a Liv
 * card and an Emirates NBD card both ending 8575, and every alert had to be
 * attributed by sender alone, so statements and payments landed on whichever
 * card the sender happened to name.
 *
 * Deliberately narrow: only a bank name sitting immediately before a card noun
 * counts, as in "Emirates NBD Credit Card Mini Stmt for Card ending 8575".
 * A bank named anywhere in the body would be worse than useless — banks put
 * their own name in promo footers ("download the new FAB mobile banking app"),
 * and co-branded cards name a partner that is not the issuer.
 */
// Cache grammar only, never message text or inferred identities. The registry
// expression is stable across market switches; replacing it earns a new rule.
const bankMessagePatterns = new WeakMap<RegExp, RegExp>();

export function bankFromMessage(
  text: string | undefined,
): { name: string; color: string; domain?: string } | null {
  if (!text) return null;
  for (const b of active.banks) {
    let re = bankMessagePatterns.get(b.re);
    if (!re) {
      re = new RegExp(`(?:${b.re.source})[^\\n]{0,16}?\\b(?:credit|debit|cr\\.?)\\s*card\\b`, 'i');
      bankMessagePatterns.set(b.re, re);
    }
    if (re.test(text)) return { name: b.name, color: b.color, domain: b.domain };
  }
  return null;
}

/**
 * The one bank a message body claims as the reader's own, in bankFromSender's
 * shape, or null when it claims none or more than one.
 *
 * iOS 26's Find Messages entity exposes a message's body, identifier and date
 * but no sender (device probes, 2026-09-20), so an imported alert can arrive
 * with nothing for bankFromSender to read. Bank alerts usually name their bank
 * next to the instrument ("your ADIB Covered Card", "Your FAB account") or as
 * a leading header ("ADCB: …", "RAKBANK" on its own first line), and those
 * two shapes are the only bank identity such a record has. A transfer's
 * destination ("to your FAB Account") is named by the sending bank, so a
 * claim preceded by "to" counts only when the body has no transfer, payment
 * or debit wording ("salary credited to your RAKBANK Account" does). A bank named anywhere else is not the issuer:
 * another bank's ATM, a remitter, or a merchant whose name contains a bank
 * token ("ADIBA FLOWERS") must not become the account's bank, because the
 * import planner would then mint a wrong-bank account and refuse to bind the
 * row to the real one. Two banks claimed as yours in one body resolve to null
 * rather than a guess.
 */
const bankClaimedPatterns = new WeakMap<RegExp, RegExp>();
function bankClaimedPattern(re: RegExp): RegExp {
  let claimed = bankClaimedPatterns.get(re);
  if (!claimed) {
    const bank = `(?:${re.source})\\b\\.?`;
    // Group 1 captures a leading "to"/"into": "to your FAB Account" is a transfer's
    // destination, which the sending bank's alert names without naming
    // itself, so that claim is discarded by bankClaimed below. The header
    // form deliberately has no `m` flag: only the body's first line counts.
    // The cached pattern is global; only bankClaimed may use it, and it resets
    // lastIndex before every scan.
    claimed = new RegExp(
      `(?:\\b(to|into|unto)\\s+)?\\byour\\s+${bank}[^\\n.]{0,24}?\\b(?:card|account|acc|a\\/c|acct|wallet)\\b` +
      `|^\\s*(?:from\\s+)?${bank}\\s*(?:[:\\-\u2013|]|alert\\b|\\n)`,
      'ig',
    );
    bankClaimedPatterns.set(re, claimed);
  }
  return claimed;
}

/**
 * Wording that makes "to your <bank> account" a destination rather than the
 * sender's own account: a transfer (also "Trf"/"Tfr"), a payment, a debit,
 * a wire or something "processed" or "moved". Without any of it,
 * "salary credited to your RAKBANK Account" is the bank talking about itself.
 */
const MOVEMENT_WORDING = /\b(?:transfer\w*|trf\w*|tfr\w*|sent|remit\w*|payment|paid|instruction\w*|debit\w*|withdraw\w*|moved|wire\w*|processed)\b/i;

function bankClaimed(re: RegExp, text: string): boolean {
  const pattern = bankClaimedPattern(re);
  pattern.lastIndex = 0;
  const moved = MOVEMENT_WORDING.test(text);
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    if (!match[1] || !moved) return true;
  }
  return false;
}

export function soleBankNamedInText(
  text: string | undefined,
): { name: string; color: string; domain?: string } | null {
  if (!text) return null;
  let found: { name: string; color: string; domain?: string } | null = null;
  for (const b of active.banks) {
    if (!bankClaimed(b.re, text)) continue;
    if (found) return null;
    found = { name: b.name, color: b.color, domain: b.domain };
  }
  return found;
}

/** The active market's entry for a bank name, in bankFromSender's shape. */
export function bankFromName(
  name: string | undefined,
): { name: string; color: string; domain?: string } | null {
  if (!name) return null;
  for (const b of active.banks) {
    if (b.name === name) return { name: b.name, color: b.color, domain: b.domain };
  }
  return null;
}

/**
 * The identity of whoever ISSUED this bank's cards — the sub-brand's parent
 * when it has one, otherwise the bank itself.
 *
 * Use this to decide whether two card rows are the same card. Use
 * bankIdentityForName for anything the user reads: Liv and Emirates NBD are
 * different products and are still shown as such.
 */
export function issuerIdentityForName(name: string | undefined): string | undefined {
  if (!name) return undefined;
  for (const m of MARKETS) {
    for (const b of m.banks) {
      if (b.name.toLowerCase() === name.toLowerCase() || b.re.test(name)) {
        return bankIdentityForName(b.issuer ?? b.name);
      }
    }
  }
  return bankIdentityForName(name);
}

/** Brand identity for a bank NAME shown in the UI (any market's pack). */
export function bankBrandForName(
  name: string,
): { name: string; color: string; domain?: string; logoUrl?: string } | null {
  const n = name.toLowerCase();
  for (const m of MARKETS) {
    for (const b of m.banks) {
      if (n.includes(b.name.toLowerCase()) || b.re.test(name)) {
        return { name: b.name, color: b.color, domain: b.domain, logoUrl: b.logoUrl };
      }
    }
  }
  return null;
}

const BANK_IDENTITY_CACHE_MAX = 512;
const bankIdentityCache = new Map<string, string | undefined>();

/**
 * Stable identity key for a displayed bank name.
 *
 * Known brands collapse their aliases first. Unknown names remain distinct
 * in every script: stripping to ASCII made all Arabic-only banks normalize to
 * the same empty marker, which is unsafe anywhere last4 is only a weak hint.
 */
export function bankIdentityForName(name: string | undefined): string | undefined {
  if (!name) return undefined;
  // A pure function of the name over the fixed MARKETS packs, and transfer
  // reconciliation asks it about the same few bank names thousands of times
  // per pass (every candidate row's source and counterparty bank). Each miss
  // tests every bank's pattern and runs a Unicode-property regex, which is
  // slow on Hermes. Bounded: a full table is dropped rather than grown.
  const cached = bankIdentityCache.get(name);
  if (cached !== undefined || bankIdentityCache.has(name)) return cached;
  const branded = bankBrandForName(name)?.name ?? name;
  const normalized = branded
    .normalize('NFKC')
    .toLocaleLowerCase('en-US')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  const identity = normalized || undefined;
  if (bankIdentityCache.size >= BANK_IDENTITY_CACHE_MAX) bankIdentityCache.clear();
  bankIdentityCache.set(name, identity);
  return identity;
}

/** Logo domain for a bank NAME shown in the UI (any market's pack). */
export function bankDomainForName(name: string): string | null {
  return bankBrandForName(name)?.domain ?? null;
}

/**
 * Up to four letters standing in for a bank, e.g. ADCB, FAB, NBD, LIV.
 * Prefers an existing acronym in the name over generic initials.
 */
export function bankMonogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const acronym = words.find((w) => /^[A-Z]{2,4}$/.test(w));
  if (acronym) return acronym;
  if (words.length === 1) return words[0].slice(0, 4).toUpperCase();
  return words
    .map((w) => w[0])
    .join('')
    .slice(0, 4)
    .toUpperCase();
}

/**
 * Where a merchant logo is looked up from, per country: the facts the merchant
 * logo resolver needs and must not hard-code.
 *
 *   names  — how a card descriptor names the country ("OOREDOO QATAR",
 *            "VODAFONE EGYPT"), English and local spellings
 *   places — cities, airport codes and malls acquirers append to the
 *            merchant name ("CARREFOUR MOE", "SWIGGY BANGALORE"), plus the
 *            ISO codes and US/Canadian region codes descriptors end with,
 *            except codes that are everyday English words (on, it, ok, hi,
 *            la, ma, pa, can, per, are, sin), which "CARRY ON" ends with too
 *
 * The resolver strips every country's places, not only the user's: a card is
 * used abroad and the acquirer prints its own city. Every entry is written
 * lowercase, single-spaced, as the resolver's cleanup leaves a title. A word
 * here can never be a brand on its own; the resolver keeps a name that is
 * nothing but a place ("DUBAI MALL") as a letter.
 */
const MERCHANT_COUNTRY_PLACES: Readonly<Record<string, { names: readonly string[]; places: readonly string[] }>> = {
  AE: {
    names: ['uae', 'u.a.e', 'united arab emirates', 'الامارات'],
    places: ['ae', 'dubai', 'dxb', 'abu dhabi', 'auh', 'sharjah', 'shj', 'ajman', 'al ain', 'fujairah',
      'ras al khaimah', 'rak', 'umm al quwain', 'deira', 'bur dubai', 'jumeirah', 'jbr', 'marina', 'dubai marina',
      'al barsha', 'barsha', 'karama', 'al karama', 'al quoz', 'al warqa', 'al nahda', 'mirdif', 'jlt',
      'business bay', 'downtown', 'difc', 'moe', 'mall of emirates', 'dubai mall', 'the dubai mall', 'dm',
      'festival city', 'dubai festival city', 'dfc', 'ibn battuta', 'city centre', 'yas mall', 'al wahda',
      'dubai hills', 'silicon oasis', 'dso', 'motor city', 'discovery gardens', 'international city',
      'دبي', 'أبوظبي', 'ابوظبي', 'أبو ظبي', 'ابو ظبي', 'الشارقة', 'عجمان', 'العين'],
  },
  SA: {
    names: ['ksa', 'saudi', 'saudi arabia', 'السعودية'],
    places: ['sa', 'sau', 'riyadh', 'ruh', 'jeddah', 'jed', 'dammam', 'dmm', 'mecca', 'makkah', 'medina',
      'madinah', 'khobar', 'al khobar', 'dhahran', 'taif', 'tabuk', 'abha', 'buraidah', 'jubail', 'yanbu',
      'الرياض', 'جدة', 'الدمام', 'مكة', 'المدينة', 'الخبر'],
  },
  QA: { names: ['qatar', 'قطر'], places: ['qa', 'qat', 'doha', 'doh', 'lusail', 'al wakrah', 'الدوحة'] },
  KW: { names: ['kuwait', 'الكويت'], places: ['kw', 'kwt', 'kuwait city', 'salmiya', 'hawally', 'farwaniya', 'jahra'] },
  BH: { names: ['bahrain', 'البحرين'], places: ['bh', 'bhr', 'manama', 'muharraq', 'seef', 'riffa', 'المنامة'] },
  OM: { names: ['oman', 'عمان'], places: ['om', 'omn', 'muscat', 'mct', 'salalah', 'sohar', 'nizwa', 'مسقط'] },
  EG: {
    names: ['egypt', 'misr', 'masr', 'مصر'],
    places: ['eg', 'egy', 'cairo', 'cai', 'giza', 'alexandria', 'new cairo', 'nasr city', 'maadi',
      'heliopolis', 'sheikh zayed', '6th of october', 'القاهرة', 'الجيزة', 'الاسكندرية'],
  },
  JO: { names: ['jordan', 'الاردن'], places: ['jo', 'jor', 'amman', 'amm', 'irbid', 'zarqa', 'aqaba', 'عمان'] },
  GB: {
    names: ['uk', 'gb', 'gbr', 'united kingdom', 'great britain', 'england'],
    places: ['london', 'manchester', 'birmingham', 'leeds', 'glasgow', 'edinburgh', 'liverpool', 'bristol',
      'sheffield', 'cardiff', 'belfast', 'nottingham', 'leicester', 'newcastle', 'brighton', 'cambridge', 'oxford',
      'heathrow', 'gatwick', 'lhr', 'lgw', 'luton', 'stansted'],
  },
  US: {
    names: ['us', 'usa', 'united states'],
    places: ['new york', 'nyc', 'ny', 'brooklyn', 'los angeles', 'san francisco', 'chicago', 'houston', 'seattle',
      'boston', 'miami', 'atlanta', 'dallas', 'austin', 'denver', 'phoenix', 'las vegas', 'philadelphia',
      'washington', 'san diego', 'san jose', 'portland', 'orlando', 'jfk', 'lax', 'sfo',
      'al', 'ak', 'az', 'ar', 'ca', 'co', 'ct', 'dc', 'fl', 'ga', 'ia', 'id', 'il', 'ks', 'ky', 'md', 'mi', 'mn',
      'mo', 'ms', 'mt', 'nc', 'nd', 'ne', 'nh', 'nj', 'nm', 'nv', 'oh', 'ri', 'sc',
      'sd', 'tn', 'tx', 'ut', 'va', 'vt', 'wa', 'wi', 'wv', 'wy'],
  },
  CA: {
    names: ['canada'],
    places: ['toronto', 'montreal', 'vancouver', 'calgary', 'ottawa', 'edmonton', 'winnipeg', 'quebec',
      'qc', 'bc', 'ab', 'mb', 'sk', 'ns', 'nb', 'nl', 'pe'],
  },
  FR: { names: ['france'], places: ['fr', 'fra', 'paris', 'lyon', 'marseille', 'toulouse', 'nice', 'nantes', 'bordeaux', 'lille', 'cdg'] },
  DE: {
    names: ['germany', 'deutschland'],
    places: ['de', 'deu', 'berlin', 'muenchen', 'munchen', 'munich', 'hamburg', 'koeln', 'koln', 'cologne',
      'frankfurt', 'stuttgart', 'duesseldorf', 'dusseldorf', 'leipzig', 'dortmund', 'essen', 'bremen', 'dresden'],
  },
  ES: { names: ['spain', 'espana', 'españa'], places: ['es', 'esp', 'madrid', 'barcelona', 'valencia', 'sevilla', 'malaga', 'bilbao', 'zaragoza'] },
  IT: { names: ['italy', 'italia'], places: ['ita', 'roma', 'rome', 'milano', 'milan', 'napoli', 'torino', 'firenze', 'bologna', 'venezia'] },
  NL: { names: ['netherlands', 'nederland', 'holland'], places: ['nl', 'nld', 'amsterdam', 'rotterdam', 'den haag', 'utrecht', 'eindhoven', 'schiphol'] },
  IN: {
    names: ['india', 'bharat'],
    places: ['ind', 'mumbai', 'bombay', 'delhi', 'new delhi', 'bangalore', 'bengaluru', 'hyderabad', 'chennai',
      'kolkata', 'pune', 'ahmedabad', 'gurgaon', 'gurugram', 'noida', 'jaipur', 'kochi', 'lucknow', 'chandigarh'],
  },
  PK: { names: ['pakistan'], places: ['pk', 'pak', 'karachi', 'lahore', 'islamabad', 'rawalpindi', 'faisalabad', 'peshawar', 'multan'] },
  TR: { names: ['turkey', 'turkiye', 'türkiye'], places: ['tr', 'tur', 'istanbul', 'ankara', 'izmir', 'antalya', 'bursa'] },
  BR: { names: ['brazil', 'brasil'], places: ['br', 'bra', 'sao paulo', 'rio de janeiro', 'brasilia', 'belo horizonte', 'curitiba', 'salvador'] },
  MX: { names: ['mexico', 'méxico'], places: ['mx', 'mex', 'cdmx', 'ciudad de mexico', 'guadalajara', 'monterrey', 'cancun', 'puebla'] },
  CO: { names: ['colombia'], places: ['col', 'bogota', 'bogotá', 'medellin', 'medellín', 'cali', 'barranquilla', 'cartagena'] },
  PE: { names: ['peru', 'perú'], places: ['lima', 'arequipa', 'cusco', 'trujillo'] },
  SG: { names: ['singapore'], places: ['sg', 'sgp'] },
  AU: { names: ['australia'], places: ['au', 'aus', 'sydney', 'melbourne', 'brisbane', 'perth', 'adelaide', 'canberra', 'nsw', 'vic', 'qld'] },
};

/** Country names and places of every market, for stripping a card descriptor's location tail. */
export function merchantPlaceWords(): { names: readonly string[]; places: readonly string[] } {
  const all = Object.values(MERCHANT_COUNTRY_PLACES);
  return { names: all.flatMap(c => c.names), places: all.flatMap(c => c.places) };
}

/** How card descriptors and brand names spell this country ("Jordan" in "Tesco Jordan"). */
export function merchantCountryNames(country: string): readonly string[] {
  return MERCHANT_COUNTRY_PLACES[country]?.names ?? [];
}

/**
 * Two-letter top-level domains sold worldwide as generic names (an `.io`
 * startup is not from the British Indian Ocean Territory). Under them only a
 * country's own second level (`.com.co`) says where a site is.
 */
const GENERIC_USE_CCTLDS = new Set([
  'ac', 'ai', 'cc', 'co', 'fm', 'gg', 'io', 'la', 'ly', 'me', 'ms', 'nu', 'sh', 'so', 'st', 'to', 'tv', 'vc', 'ws',
]);
const COUNTRY_SECOND_LEVELS = new Set(['co', 'com', 'org', 'net', 'gov', 'gob', 'edu', 'ac', 'or', 'ne']);
const TLD_COUNTRY: Readonly<Record<string, string>> = { uk: 'GB' };

/**
 * The country a site's domain names ("tesco.com.jo" → JO, "deliveroo.co.uk"
 * → GB), or null for a global domain (.com, .io). Used to prefer a brand's
 * own-country site and to distrust a same-named business abroad.
 */
export function countryForDomain(domain: string): string | null {
  const labels = domain.toLowerCase().split('.').filter(Boolean);
  const tld = labels[labels.length - 1] ?? '';
  if (!/^[a-z]{2}$/.test(tld) || tld === 'eu') return null;
  if (GENERIC_USE_CCTLDS.has(tld) && !(labels.length >= 3 && COUNTRY_SECOND_LEVELS.has(labels[labels.length - 2]))) return null;
  return TLD_COUNTRY[tld] ?? tld.toUpperCase();
}
