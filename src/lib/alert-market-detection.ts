import { banksAtHomeToo, countriesOfBank, inspectAlertInstitutionGrammar } from '@/lib/alert-institution-grammars';
import type { UniversalMarket } from '@/lib/alert-market-pack-types';
import { inspectMarketAlert, type MarketAlertReview } from '@/lib/alert-semantics';
import { MARKETS } from '@/lib/markets';
import { WORLD_COUNTRIES } from '@/lib/world-alert-data.generated';

export type DetectedMarket = 'AE' | 'SA' | UniversalMarket;
export type MarketRouteEvidence = 'sender' | 'institution' | 'currency' |
  'grammar' | 'region-hint';

export interface AlertMarketRouteCandidate {
  market: DetectedMarket;
  evidence: MarketRouteEvidence[];
}

export interface AlertMarketRoute {
  decision: 'single' | 'ambiguous' | 'unknown';
  market: DetectedMarket | null;
  candidates: AlertMarketRouteCandidate[];
  reasons: string[];
  /**
   * No route, yet the bank that wrote is known to serve only countries with other money than the reader's own. "NBK: … 5.250 دينار" is no
   * Jordanian dinar for somebody in Jordan, and nothing says which one it is.
   */
  foreignBank?: true;
}

export interface AlertMarketRoutingInput {
  source: string;
  sender?: string | null;
  /** Device/SIM-derived region is a hint only; it can never create a route. */
  regionHint?: string | null;
  /**
   * The country the person said they live in. A bank that also serves people there ("ANZ" for a New Zealander, "DBS" in
   * Hong Kong) is their own country's bank: the alert is not routed abroad, so a bare "$" stays their own dollar.
   */
  homeCountry?: string | null;
  /** The codes of the money used there, the main one first. */
  homeMoney?: readonly string[];
  /** The ledger's currency when it is not the home country's: whoever kept Australian dollars in New Zealand banks in Australia. */
  foreignLedger?: string | null;
}

export interface UniversalAlertReview {
  route: AlertMarketRoute;
  /** Review-only global semantics. UAE/Saudi continue through parseSms. */
  review: MarketAlertReview | null;
}

export interface CaptureMarketInferenceInput {
  regionHint?: string | null;
  alerts: readonly {
    sourceKey: string;
    source: string;
    sender?: string | null;
  }[];
}

export interface CaptureMarketInference {
  decision: 'resolved' | 'provisional' | 'ambiguous' | 'unknown';
  market: DetectedMarket | null;
  candidates: DetectedMarket[];
  reasons: string[];
}

const UNIVERSAL_MARKETS: readonly UniversalMarket[] = [
  'US', 'GB', 'FR', 'DE', 'ES', 'IT', 'NL', 'IN', 'QA', 'KW', 'BH', 'OM', 'EG', 'JO',
  'CA', 'AU', 'BR', 'MX', 'SG', 'CO', 'PE',
];
const ALL_MARKETS: readonly DetectedMarket[] = ['AE', 'SA', ...UNIVERSAL_MARKETS];
const MARKET_CURRENCY: Record<DetectedMarket, string> = {
  AE: 'AED', SA: 'SAR', US: 'USD', GB: 'GBP', FR: 'EUR', DE: 'EUR', ES: 'EUR',
  IT: 'EUR', NL: 'EUR', IN: 'INR', QA: 'QAR', KW: 'KWD', BH: 'BHD', OM: 'OMR',
  EG: 'EGP', JO: 'JOD', CA: 'CAD', AU: 'AUD', BR: 'BRL', MX: 'MXN', SG: 'SGD',
  CO: 'COP', PE: 'PEN',
};
const GRAMMAR_MARKERS: Partial<Record<DetectedMarket, RegExp>> = {
  IN: /\b(?:upi|imps|neft|rtgs|aeps|nach)\b|₹|रु(?:पये)?/iu,
  US: /\b(?:zelle|ach debit)\b/iu,
  GB: /\b(?:faster payments|bacs|sort code)\b/iu,
  FR: /\b(?:d[eé]bit[eé]|cr[eé]dit[eé]|pr[eé]l[eè]vement)\b/iu,
  DE: /\b(?:abgebucht|gutgeschrieben|lastschrift|dauerauftrag)\b/iu,
  ES: /\b(?:domiciliaci[oó]n|cargado|abonado)\b/iu,
  IT: /\b(?:addebito|accreditato|bonifico)\b/iu,
  NL: /\b(?:afgeschreven|bijgeschreven|incasso)\b/iu,
  KW: /\bknet\b/iu,
  EG: /\bmeeza\b|ميزة/iu,
  // Domestic instant-payment rails. Each is only grammar evidence: it routes
  // an alert alone only together with that market's own ISO currency.
  CA: /\binterac\s+e-?transfer\b/iu,
  AU: /\b(?:npp|osko|payid|payto|bpay)\b/iu,
  BR: /\b(?:pix|transfer[eê]ncia\s+ted)\b/iu,
  MX: /\b(?:spei|codi|dimo)\b/iu,
  SG: /\b(?:paynow|fast\s+transfer|sgqr)\b/iu,
  // Bre-B (and its "llave" keys), TransfiYa, Botón Bancolombia and the
  // T.Deb/T.Cred card abbreviations; Yape, Plin and CCI. PSE is separate
  // (CO_PSE below): "PSE&G" and "PSE HOLDINGS" are US payees.
  CO: /\b(?:bre-?b|transfiya|bot[oó]n\s+bancolombia)\b|\bllave\b[\s\S]{0,80}\btransfer|\btransfer[\s\S]{0,80}\bllave\b|\bt\.(?:deb|cred(?:ito)?)\b/iu,
  PE: /\b(?:yape(?:aste|ó|o|aron)?|plin(?:eó|earon)?|cci)(?=$|[^\p{L}\p{N}])/iu,
};

// A symbol whose currency set is unique to one market is that market's
// currency evidence, exactly like its ISO code. A shared `$` is never evidence
// on its own; it only backs a Colombian or Mexican domestic rail.
const UNIQUE_SYMBOL_MARKETS: readonly { pattern: RegExp; market: DetectedMarket }[] = [
  { pattern: /R\$\s?\d/u, market: 'BR' },
  { pattern: /(?<![\p{L}\p{N}/.])S\/\.?\s?\d/u, market: 'PE' },
];
const BARE_DOLLAR = /(?<![\p{L}$])\$\s?\d/u;
// Colombia's PSE rail counts only with Colombian context: a COP figure, a
// Colombian issuer, or Spanish payment wording next to it.
const CO_PSE = /(?<![\p{L}\p{N}&])pse(?![\p{L}\p{N}&])/iu;
const CO_PSE_CONTEXT = /\bCOP\s?\d|\d\s?COP\b|\b(?:bancolombia|davivienda|daviplata|nequi|colpatria|av\s+villas|banco\s+de\s+bogot[aá]|colombia)\b|(?<![\p{L}])(?:pagaste|pago|pagos|compra|transferencia|transferiste|cuenta|ahorros|desde|realizaste|exitos[oa]|aprobad[oa]|tu|su)(?![\p{L}])/iu;
const grammarMatches = (market: DetectedMarket, marker: RegExp | undefined, source: string): boolean =>
  !!marker?.test(source) || (market === 'CO' && CO_PSE.test(source) && CO_PSE_CONTEXT.test(source));
const DOLLAR_RAIL_MARKETS: ReadonlySet<DetectedMarket> = new Set(['CO', 'MX']);

const regionMarket = (hint?: string | null): DetectedMarket | null => {
  if (!hint) return null;
  const parts = hint.replace('_', '-').split('-');
  const region = [...parts].reverse().find((part) => /^[A-Za-z]{2}$/.test(part))?.toUpperCase();
  return region && ALL_MARKETS.includes(region as DetectedMarket)
    ? region as DetectedMarket
    : null;
};

const currencyMarkets = (source: string): Set<DetectedMarket> => {
  // COP and PEN count only next to a figure: "pen" and "cop" are words.
  const codes = new Set(
    source.slice(0, 4096).toUpperCase().match(/\b(?:AED|SAR|USD|GBP|EUR|INR|QAR|KWD|BHD|OMR|EGP|JOD|CAD|AUD|BRL|MXN|SGD)\b|\b(?:COP|PEN)(?=\s?\d)|(?<=\d\s?)(?:COP|PEN)\b/g) ?? [],
  );
  const markets = new Set<DetectedMarket>();
  for (const market of ALL_MARKETS) {
    if (codes.has(MARKET_CURRENCY[market])) markets.add(market);
  }
  for (const { pattern, market } of UNIQUE_SYMBOL_MARKETS) {
    if (pattern.test(source)) markets.add(market);
  }
  return markets;
};

interface MarketRouteEvidenceSummary {
  evidence: Map<DetectedMarket, Set<MarketRouteEvidence>>;
  institutionConflict: boolean;
}

/**
 * Who wrote the alert. An iPhone hands over a text without its sender; the bank's name before the colon says the same
 * ("Chase: You made a $24.86 transaction"). UAE and Saudi banks have their own rule for that (detectLaunchMarketFromAlert).
 */
const HEADED_BY = /^\s*(\p{L}[\p{L}\d&.' -]{1,24}?)(?:\s+alerts?)?\s?:\s/iu;
const signedBy = ({ source, sender }: AlertMarketRoutingInput): string =>
  sender && !/^\s*(?:Wafra (?:Automation|Notification)\s*)?$/.test(sender) ? sender.slice(0, 256) : HEADED_BY.exec(source)?.[1] ?? '';

/** Whether it is known where the bank that signed the alert, as its sender or before its first colon, is at home. */
export const signedByKnownBank = (input: AlertMarketRoutingInput): boolean => countriesOfBank(signedBy(input)).length > 0;

const evidenceFor = (input: AlertMarketRoutingInput): MarketRouteEvidenceSummary => {
  const evidence = new Map<DetectedMarket, Set<MarketRouteEvidence>>();
  let institutionConflict = false;
  const add = (market: DetectedMarket, kind: MarketRouteEvidence) => {
    const kinds = evidence.get(market) ?? new Set<MarketRouteEvidence>();
    kinds.add(kind);
    evidence.set(market, kinds);
  };
  const source = input.source.slice(0, 4096);
  const sender = input.sender?.slice(0, 256) ?? '';

  const signed = signedBy(input);
  for (const market of UNIVERSAL_MARKETS) {
    const review = inspectAlertInstitutionGrammar(source, market, signed);
    for (const candidate of review.candidates) {
      if (candidate.evidence.includes('sender')) add(market, 'sender');
      if (candidate.evidence.includes('body')) add(market, 'institution');
    }
    // The old implementation called inspectAlertInstitutionGrammar a second
    // time for every market solely to derive this boolean. Carry the result
    // out of the same pass so route semantics stay identical while global
    // candidates do half the institution-grammar work.
    if (
      review.decision === 'ambiguous' &&
      review.candidates.some((candidate) => candidate.evidence.includes('sender')) &&
      review.candidates.some((candidate) => candidate.evidence.includes('body'))
    ) {
      institutionConflict = true;
    }
  }
  for (const market of MARKETS) {
    if (!sender || (market.id !== 'AE' && market.id !== 'SA')) continue;
    if (market.banks.some((bank) => bank.re.test(sender))) add(market.id as 'AE' | 'SA', 'sender');
  }
  for (const market of currencyMarkets(source)) add(market, 'currency');
  for (const [market, marker] of Object.entries(GRAMMAR_MARKERS)) {
    if (!grammarMatches(market as DetectedMarket, marker, source)) continue;
    add(market as DetectedMarket, 'grammar');
    // "SPEI ... $500.00" or "Bre-B ... $45.000": the domestic rail says which
    // dollar this is. Neither alone routes anything.
    if (DOLLAR_RAIL_MARKETS.has(market as DetectedMarket) && BARE_DOLLAR.test(source)) {
      add(market as DetectedMarket, 'currency');
    }
  }
  const region = regionMarket(input.regionHint);
  if (region && evidence.has(region)) add(region, 'region-hint');
  return { evidence, institutionConflict };
};

const candidatesFrom = (
  evidence: Map<DetectedMarket, Set<MarketRouteEvidence>>,
): AlertMarketRouteCandidate[] => [...evidence].map(([market, kinds]) => ({
  market,
  evidence: [...kinds].sort(),
})).sort((a, b) => a.market.localeCompare(b.market));

/**
 * "Caixa: a sua conta foi creditada em CVE 68.500,00" in Cabo Verde, "CIB: 5 000 HUF" in Hungary: a short name that repeats
 * around the world, the reader's own money and none of the other country's. That is the bank at home. "Bank Nizwa" is one
 * bank only, and dollars are what every bank's customers pay with abroad.
 */
const isNamesakeAtHome = (input: AlertMarketRoutingInput, market: DetectedMarket): boolean => {
  const { source, homeCountry, homeMoney = [] } = input;
  if (homeCountry === 'AE' || homeCountry === 'SA' || homeMoney.includes(MARKET_CURRENCY[market]) || !/^\p{L}{2,6}$/u.test(signedBy(input).trim())) return false;
  const printed = (code: string): boolean => new RegExp(`(?<!\\p{L})${code}(?=[\\s:.]{0,2}\\d)|(?<=\\d\\s?)${code}(?!\\p{L})`, 'u').test(source);
  return homeMoney.some((code) => code !== 'USD' && printed(code)) && !currencyMarkets(source).has(market);
};

/** Resolve one alert's issuer/grammar market without retaining its source or sender. */
export const routeAlertMarket = (input: AlertMarketRoutingInput): AlertMarketRoute => {
  const route = routeByEvidence(input);
  if (route.decision === 'single' || !input.homeCountry) return route;
  const countries = countriesOfBank(signedBy(input));
  // HSBC's "£" in Jersey and Citi's "$" in Ecuador are the reader's own money, whoever is registered there.
  const sameMoney = (country: string): boolean => input.homeMoney?.includes(WORLD_COUNTRIES[country]?.split('~')[0]) ?? false;
  return countries.length && !countries.some((country) => country === input.homeCountry || sameMoney(country)) ? { ...route, foreignBank: true } : route;
};

const routeByEvidence = (input: AlertMarketRoutingInput): AlertMarketRoute => {
  const { evidence, institutionConflict } = evidenceFor(input);
  const candidates = candidatesFrom(evidence);
  if (institutionConflict) {
    return { decision: 'ambiguous', market: null, candidates, reasons: ['sender-institution-conflict'] };
  }
  const withKind = (kind: MarketRouteEvidence) =>
    candidates.filter((candidate) => candidate.evidence.includes(kind));
  const sender = withKind('sender');
  const institution = withKind('institution');
  const bankOf = (market: DetectedMarket): AlertMarketRoute =>
    input.homeCountry && market !== 'AE' && market !== 'SA' && input.foreignLedger !== MARKET_CURRENCY[market] &&
    (banksAtHomeToo(input.source, market, signedBy(input), input.homeCountry) || isNamesakeAtHome(input, market))
      ? { decision: 'ambiguous', market: null, candidates, reasons: ['bank-of-home-country'] }
      : { decision: 'single', market, candidates, reasons: [] };

  if (sender.length > 1) {
    return { decision: 'ambiguous', market: null, candidates, reasons: ['overlapping-sender'] };
  }
  if (sender.length === 1) {
    const bodyConflict = institution.some((candidate) => candidate.market !== sender[0].market);
    if (bodyConflict) {
      return { decision: 'ambiguous', market: null, candidates, reasons: ['sender-institution-conflict'] };
    }
    return bankOf(sender[0].market);
  }
  if (institution.length === 1) {
    return bankOf(institution[0].market);
  }
  if (institution.length > 1) {
    return { decision: 'ambiguous', market: null, candidates, reasons: ['multiple-institutions'] };
  }

  const grammar = withKind('grammar');
  const grammarWithCurrency = grammar.filter((candidate) => candidate.evidence.includes('currency'));
  // Generic language vocabulary can overlap countries (Spanish "abonado" is
  // ES grammar, but a Mexican SPEI alert uses it too). When exactly one
  // grammar candidate is also backed by its own market's ISO currency, that
  // combined evidence wins. A shared currency such as EUR still yields
  // several currency-backed candidates and stays ambiguous.
  if (grammarWithCurrency.length === 1) {
    return { decision: 'single', market: grammarWithCurrency[0].market, candidates, reasons: [] };
  }
  if (candidates.length > 0) {
    return { decision: 'ambiguous', market: null, candidates, reasons: ['insufficient-market-evidence'] };
  }
  return { decision: 'unknown', market: null, candidates: [], reasons: ['no-market-evidence'] };
};

/** Inspect a global alert only after its route is unambiguous. Never imports. */
export const inspectUniversalAlert = (input: AlertMarketRoutingInput): UniversalAlertReview => {
  const route = routeAlertMarket(input);
  if (route.decision !== 'single' || !route.market || route.market === 'AE' || route.market === 'SA') {
    return { route, review: null };
  }
  return {
    route,
    review: inspectMarketAlert(input.source, route.market, { sender: input.sender }),
  };
};

/** Resolve a capture market from independent alerts; locale alone stays provisional. */
export const inferCaptureMarket = (input: CaptureMarketInferenceInput): CaptureMarketInference => {
  const seen = new Set<string>();
  const routes: AlertMarketRoute[] = [];
  for (const alert of input.alerts.slice(0, 50)) {
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(alert.sourceKey) || seen.has(alert.sourceKey)) continue;
    seen.add(alert.sourceKey);
    routes.push(routeAlertMarket({
      source: alert.source,
      sender: alert.sender,
      regionHint: input.regionHint,
    }));
  }
  const single = routes.filter((route) => route.decision === 'single' && route.market);
  const markets = [...new Set(single.map((route) => route.market as DetectedMarket))].sort();
  if (markets.length > 1) {
    return { decision: 'ambiguous', market: null, candidates: markets, reasons: ['conflicting-alert-markets'] };
  }
  if (markets.length === 1) {
    const market = markets[0];
    const matching = single.filter((route) => route.market === market);
    const oneFullyCorroborated = matching.some((route) => {
      const candidate = route.candidates.find((item) => item.market === market);
      return candidate?.evidence.includes('sender') && candidate.evidence.includes('currency') &&
        candidate.evidence.includes('region-hint');
    });
    return {
      decision: matching.length >= 2 || oneFullyCorroborated ? 'resolved' : 'provisional',
      market,
      candidates: [market],
      reasons: matching.length >= 2 || oneFullyCorroborated ? [] : ['needs-independent-alert'],
    };
  }
  const region = regionMarket(input.regionHint);
  if (region) {
    return { decision: 'provisional', market: region, candidates: [region], reasons: ['region-hint-only'] };
  }
  return { decision: 'unknown', market: null, candidates: [], reasons: ['no-market-evidence'] };
};
