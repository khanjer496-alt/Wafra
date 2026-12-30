/**
 * Review-only institution and alert-template evidence for the first- and
 * second-wave worldwide review markets.
 *
 * This module does not parse money, classify transactions, or authorize an
 * import. It only answers which institution/template grammar a redacted alert
 * may belong to. Callers must keep ambiguous and unknown outcomes in review.
 * Neither the source nor sender is ever returned.
 */

export type InstitutionGrammarMarket =
  | 'US' | 'GB' | 'FR' | 'DE' | 'ES' | 'IT' | 'NL'
  | 'IN' | 'QA' | 'KW' | 'BH' | 'OM' | 'EG' | 'JO'
  | 'CA' | 'AU' | 'BR' | 'MX' | 'SG'
  | 'CO' | 'PE';

export type InstitutionEvidenceKind = 'sender' | 'body';
export type InstitutionGrammarStatus = 'experimental' | 'verified';

export interface InstitutionGrammarMetadata {
  id: string;
  version: number;
  channel: 'bank-alert';
  status: InstitutionGrammarStatus;
  provenance: 'synthetic-seed' | 'consented-redacted' | 'public-template' | 'launch-registry';
}

export type AlertTemplateId =
  | 'authentication'
  | 'card-activity'
  | 'cash-withdrawal'
  | 'fund-transfer'
  | 'recurring-debit'
  | 'fee'
  | 'balance'
  | 'account-debit'
  | 'account-credit';

export interface InstitutionGrammarCandidate {
  institution: string;
  evidence: InstitutionEvidenceKind[];
  grammar: InstitutionGrammarMetadata;
}

export interface AlertTemplateEvidence {
  template: AlertTemplateId;
  evidence: 'source-pattern';
}

export interface AlertInstitutionGrammarReview {
  market: InstitutionGrammarMarket;
  decision: 'identified' | 'ambiguous' | 'unknown';
  institution: string | null;
  template: AlertTemplateEvidence | null;
  candidates: InstitutionGrammarCandidate[];
  reasons: string[];
}

interface InstitutionGrammar {
  institution: string;
  senders: readonly string[];
  body: RegExp;
  /**
   * Numeric short codes a bank sends from but does not own exclusively (a
   * carrier reassigns them, and one code can serve two banks). They count as
   * sender evidence only when the body names the same institution.
   */
  bodyBoundSenders?: readonly string[];
  metadata?: InstitutionGrammarMetadata;
  /**
   * Country qualifier for a brand that also banks in another country (QNB in
   * Egypt, NBK in Egypt, KFH in Bahrain and Turkey, BBK in Kuwait, HSBC
   * everywhere). When present, neither the sender nor the body counts as this
   * market's evidence unless the alert ALSO states the market's own currency
   * (or names the country next to the brand). The name alone never routes.
   */
  qualifier?: RegExp;
  /**
   * The reverse guard, for a brand routed by name in its home market: when
   * this matches, neither the sender nor the body counts as evidence. Citi
   * sends as "CITI" in the US and in the Gulf; a Citi alert stating Qatari,
   * Kuwaiti, Bahraini or Omani money (and no USD) is not a US alert.
   */
  disqualifier?: RegExp;
}

/*
 * Own-currency evidence for the Gulf neighbours: the ISO code, the unique
 * Arabic abbreviation, the spelled-out currency with its country adjective,
 * and the Latin abbreviation only directly beside a figure ("KD 12.500",
 * "12.500 KD"; "QR 150.00", never "QR code"). A bare ريال or دينار is shared
 * by several countries and is never evidence here.
 */
const beside = (token: string): string =>
  String.raw`(?<![\p{L}\p{N}])${token}\s{0,3}\d|\d\s{0,3}${token}(?![\p{L}\p{N}])`;
const QAR_EVIDENCE = new RegExp(String.raw`\bQAR\b|ر\.\s?ق|ريال\s+قطري|${beside('QR')}`, 'iu');
const KWD_EVIDENCE = new RegExp(String.raw`\bKWD\b|د\.\s?ك|دينار\s+كويتي|${beside('KD')}`, 'iu');
const BHD_EVIDENCE = new RegExp(String.raw`\bBHD\b|د\.\s?ب|دينار\s+بحريني|${beside('BD')}`, 'iu');
const OMR_EVIDENCE = new RegExp(String.raw`\bOMR\b|ر\.\s?ع|ريال\s+عماني|${beside(String.raw`R\.O\.?`)}|${beside('RO')}`, 'iu');
const or = (...patterns: RegExp[]): RegExp =>
  new RegExp(patterns.map((pattern) => pattern.source).join('|'), 'iu');
/** Gulf-neighbour own money with no US dollar anywhere in the alert. */
const NEIGHBOUR_MONEY_WITHOUT_USD = new RegExp(
  String.raw`^(?![\s\S]*(?:\bUSD\b|\$))[\s\S]*(?:${or(QAR_EVIDENCE, KWD_EVIDENCE, BHD_EVIDENCE, OMR_EVIDENCE).source})`, 'iu');

const experimentalGrammar = (institution: string): InstitutionGrammarMetadata => ({
  id: `${institution}-sms-v1`,
  version: 1,
  channel: 'bank-alert',
  status: 'experimental',
  provenance: 'synthetic-seed',
});

const grammar = (
  institution: string,
  senders: readonly string[],
  body: RegExp,
): InstitutionGrammar => ({
  institution,
  senders,
  body,
  metadata: experimentalGrammar(institution),
});

const INSTITUTIONS: Record<InstitutionGrammarMarket, readonly InstitutionGrammar[]> = {
  IN: [
    grammar('state-bank-of-india', ['sbi', 'sbibnk', 'sbiinb'], /\b(?:state bank of india|sbi)\b/iu),
    grammar('hdfc-bank', ['hdfcbk', 'hdfcbank'], /\bhdfc bank\b/iu),
    grammar('icici-bank', ['icicib', 'icicibank'], /\bicici bank\b/iu),
    grammar('axis-bank', ['axisbk', 'axisbank'], /\baxis bank\b/iu),
    grammar('kotak-mahindra-bank', ['kotakb', 'kotakbank'], /\bkotak(?: mahindra)? bank\b/iu),
    grammar('punjab-national-bank', ['pnb', 'pnbbank'], /\bpunjab national bank\b/iu),
  ],
  US: [
    { institution: 'jpmorgan-chase', senders: ['chase', 'chasebank'], body: /\b(?:jpmorgan chase|chase bank)\b/iu },
    { institution: 'bank-of-america', senders: ['bankofamerica', 'bofa'], body: /\bbank of america\b/iu },
    { institution: 'wells-fargo', senders: ['wellsfargo'], body: /\bwells fargo\b/iu },
    { institution: 'citi-us', senders: ['citibank', 'citi'], body: /\b(?:citibank|citi bank)\b/iu,
      disqualifier: NEIGHBOUR_MONEY_WITHOUT_USD },
    { institution: 'discover-card-us', senders: ['discover', 'discovercard'], body: /\bdiscover card\b/iu },
  ],
  GB: [
    { institution: 'barclays-uk', senders: ['barclays', 'barclaysuk'], body: /\bbarclays\b/iu },
    { institution: 'hsbc-uk', senders: ['hsbcuk', 'hsbc'], body: /\bhsbc(?: uk)?\b/iu },
    { institution: 'lloyds-bank', senders: ['lloyds', 'lloydsbank'], body: /\blloyds bank\b/iu },
    { institution: 'natwest', senders: ['natwest'], body: /\bnatwest\b/iu },
  ],
  FR: [
    { institution: 'bnp-paribas-fr', senders: ['bnpparibas', 'bnp'], body: /\bbnp paribas\b/iu },
    { institution: 'societe-generale-fr', senders: ['societegenerale', 'sg'], body: /\bsoci(?:é|e)té générale\b|\bsociete generale\b/iu },
    { institution: 'credit-agricole-fr', senders: ['creditagricole', 'ca'], body: /\bcrédit agricole\b|\bcredit agricole\b/iu },
  ],
  DE: [
    { institution: 'deutsche-bank-de', senders: ['deutschebank'], body: /\bdeutsche bank\b/iu },
    { institution: 'commerzbank-de', senders: ['commerzbank'], body: /\bcommerzbank\b/iu },
    { institution: 'sparkasse-de', senders: ['sparkasse'], body: /\bsparkasse\b/iu },
    { institution: 'n26-de', senders: ['n26'], body: /\bn26\b/iu },
  ],
  ES: [
    // Santander and BBVA are multinational. "Banco Santander México/Brasil",
    // "BBVA México" and "BBVA Perú" are those issuers' own brands and must not
    // be read as Spanish body evidence; plain "Banco Santander"/"BBVA" stays ES.
    { institution: 'santander-es', senders: ['santander', 'bancosantander'], body: /\bbanco santander\b(?!\s+(?:m[eé]xico|brasil)\b)/iu },
    { institution: 'bbva-es', senders: ['bbva'], body: /\bbbva\b(?!\s+(?:m[eé]xico|per[uú]|continental|colombia)(?=$|[^\p{L}\p{N}]))/iu },
    { institution: 'caixabank-es', senders: ['caixabank'], body: /\bcaixabank\b/iu },
  ],
  IT: [
    { institution: 'intesa-sanpaolo-it', senders: ['intesasanpaolo', 'intesa'], body: /\bintesa sanpaolo\b/iu },
    { institution: 'unicredit-it', senders: ['unicredit'], body: /\bunicredit\b/iu },
    { institution: 'banco-bpm-it', senders: ['bancobpm', 'bpm'], body: /\bbanco bpm\b/iu },
  ],
  NL: [
    { institution: 'ing-nl', senders: ['ingnl', 'ingbank'], body: /\b(?:ing nederland|ing bank)\b/iu },
    { institution: 'rabobank-nl', senders: ['rabobank', 'rabo'], body: /\brabobank\b/iu },
    { institution: 'abn-amro-nl', senders: ['abnamro'], body: /\babn amro\b/iu },
  ],
  // Gulf neighbours. Every brand here that also banks in another country
  // carries a currency qualifier (see InstitutionGrammar.qualifier). Sender
  // keys exist only where the spec's evidence names one; the rest are
  // body-only until a sender id is verified.
  QA: [
    { institution: 'qnb-qatar', senders: ['qnb', 'qnbqatar'], body: /\bqnb(?: qatar)?\b|بنك قطر الوطني/iu,
      qualifier: or(QAR_EVIDENCE, /\bqnb\s+qatar\b/iu) },
    { institution: 'commercial-bank-qatar', senders: ['cbq', 'cbqbank'], body: /\bcommercial bank(?: of)? qatar\b|البنك التجاري القطري/iu },
    { institution: 'doha-bank', senders: [], body: /\bdoha bank\b|بنك الدوحة/iu, qualifier: QAR_EVIDENCE },
    { institution: 'qatar-islamic-bank', senders: ['qib', 'qibbank'], body: /\bqatar islamic bank\b|مصرف قطر الإسلامي/iu,
      qualifier: QAR_EVIDENCE },
    { institution: 'masraf-al-rayan', senders: [], body: /\bmasraf al[ -]?rayan\b|مصرف الريان/iu },
    { institution: 'dukhan-bank', senders: [], body: /\bdukhan bank\b|بنك دخان/iu },
  ],
  KW: [
    { institution: 'national-bank-of-kuwait', senders: ['nbk', 'nbkbank'], body: /\bnational bank of kuwait\b|بنك الكويت الوطني/iu,
      qualifier: KWD_EVIDENCE },
    { institution: 'kuwait-finance-house', senders: ['kfh', 'kfhonline'], body: /\bkuwait finance house\b|بيت التمويل الكويتي/iu,
      qualifier: KWD_EVIDENCE },
    { institution: 'gulf-bank-kuwait', senders: [], body: /\bgulf bank\b|بنك الخليج/iu, qualifier: KWD_EVIDENCE },
    { institution: 'burgan-bank', senders: [], body: /\bburgan bank\b|بنك برقان/iu, qualifier: KWD_EVIDENCE },
    { institution: 'boubyan-bank', senders: ['boubyan', 'boubyanbank'], body: /\bboubyan bank\b|بنك بوبيان/iu },
    { institution: 'warba-bank', senders: [], body: /\bwarba bank\b|بنك وربة/iu },
    { institution: 'commercial-bank-of-kuwait', senders: [], body: /\bcommercial bank of kuwait\b|البنك التجاري الكويتي/iu },
  ],
  BH: [
    { institution: 'national-bank-of-bahrain', senders: ['nbb', 'nbbonline'], body: /\bnational bank of bahrain\b|بنك البحرين الوطني/iu },
    { institution: 'bank-of-bahrain-and-kuwait', senders: ['bbk', 'bbkbank'], body: /\bbank of bahrain and kuwait\b|بنك البحرين والكويت/iu,
      qualifier: BHD_EVIDENCE },
    { institution: 'ahli-united-bank', senders: [], body: /\bahli united bank\b|البنك الأهلي المتحد/iu, qualifier: BHD_EVIDENCE },
    { institution: 'bahrain-islamic-bank', senders: [], body: /\bbahrain islamic bank\b|بنك البحرين الإسلامي/iu },
    // The Bahraini KFH shares its name with the Kuwaiti one; only BHD decides.
    { institution: 'kuwait-finance-house-bahrain', senders: [], body: /\bkuwait finance house\b|بيت التمويل الكويتي/iu,
      qualifier: BHD_EVIDENCE },
    { institution: 'bank-abc-bahrain', senders: ['bankabc', 'abcbahrain'], body: /\bbank abc\b|بنك\s+abc/iu, qualifier: BHD_EVIDENCE },
  ],
  OM: [
    { institution: 'bank-muscat', senders: ['bankmuscat', 'bmuscat', 'bkmuscat'], body: /\bbank muscat\b|بنك مسقط/iu },
    { institution: 'bank-dhofar', senders: ['bankdhofar', 'dhofarbank'], body: /\bbank dhofar\b|بنك ظفار/iu },
    { institution: 'national-bank-of-oman', senders: [], body: /\bnational bank of oman\b|البنك الوطني العماني/iu },
    { institution: 'sohar-international', senders: ['soharintl', 'soharinternational'], body: /\bsohar international\b|صحار الدولي/iu },
    { institution: 'bank-nizwa', senders: [], body: /\bbank nizwa\b|بنك نزوى/iu },
    // HSBC sends as "HSBC" in the UAE and the UK: only body text naming
    // HSBC Oman, with OMR, is Omani evidence. No sender key.
    { institution: 'hsbc-oman', senders: [], body: /\bhsbc\s+oman\b/iu, qualifier: OMR_EVIDENCE },
  ],
  EG: [
    { institution: 'national-bank-of-egypt', senders: ['nbe', 'nbeegypt'], body: /\bnational bank of egypt\b|البنك الأهلي المصري/iu },
    { institution: 'banque-misr', senders: ['banquemisr', 'bmisr'], body: /\bbanque misr\b|بنك مصر/iu },
    { institution: 'cib-egypt', senders: ['cibegypt', 'cibeg'], body: /\b(?:commercial international bank|cib egypt)\b|البنك التجاري الدولي/iu },
  ],
  JO: [
    { institution: 'arab-bank-jordan', senders: ['arabbank', 'arabbankjo'], body: /\barab bank\b|البنك العربي/iu },
    { institution: 'bank-al-etihad', senders: ['bankaletihad', 'aletihad'], body: /\bbank al etihad\b|بنك الاتحاد/iu },
    { institution: 'housing-bank-jordan', senders: ['housingbank', 'hbtf'], body: /\b(?:housing bank|hbtf)\b|بنك الإسكان/iu },
  ],
  // Second-wave markets. A route to one of these markets lets a bare `$` mean
  // that market's dollar, so brands shared with another SUPPORTED market need
  // country-qualified evidence: TD and BMO also bank in the US, BBVA and
  // Santander in Spain, and Scotiabank in Mexico (left out entirely because
  // neither its sender nor its body names the country). Generic short senders
  // such as "BB" and "NU" are omitted for the same reason.
  CA: [
    { institution: 'royal-bank-of-canada', senders: ['rbc', 'rbcroyalbank'], body: /\b(?:rbc|royal bank of canada)\b/iu },
    { institution: 'td-canada-trust', senders: ['tdcanadatrust', 'tdcanada'], body: /\btd canada trust\b/iu },
    { institution: 'bmo-canada', senders: ['bmocanada', 'bankofmontreal'], body: /\bbank of montreal\b/iu },
  ],
  AU: [
    { institution: 'commonwealth-bank-australia', senders: ['commbank', 'cba'], body: /\b(?:commonwealth bank|commbank)\b/iu },
    { institution: 'anz-australia', senders: ['anz', 'anzbank'], body: /\banz(?: bank)?\b/iu },
    { institution: 'westpac-australia', senders: ['westpac'], body: /\bwestpac\b/iu },
    { institution: 'nab-australia', senders: ['nab', 'nationalaustraliabank'], body: /\bnational australia bank\b/iu },
  ],
  BR: [
    { institution: 'itau-brasil', senders: ['itau', 'itaubank'], body: /(?:^|[^\p{L}\p{N}])ita[uú](?:\s+unibanco)?(?=$|[^\p{L}\p{N}])/iu },
    { institution: 'bradesco-brasil', senders: ['bradesco'], body: /\bbradesco\b/iu },
    // Ourocard is Banco do Brasil's own card brand; a bare "BB" is not evidence.
    { institution: 'banco-do-brasil', senders: ['bancodobrasil'], body: /\bbanco do brasil\b|\bourocard\b/iu },
    { institution: 'nubank-brasil', senders: ['nubank'], body: /\bnubank\b/iu },
    // "Inter" alone is an ordinary word: only the bank's own prefix or names.
    { institution: 'inter-brasil', senders: ['bancointer'], body: /\bbanco\s+inter\b|^\s*inter\s*:|\binter\s+(?:mastercard|shop)\b/iu },
    { institution: 'c6-bank-brasil', senders: ['c6bank'], body: /\bc6\s*bank\b/iu },
    // "caixa eletrônico" is an ATM, not the bank.
    { institution: 'caixa-brasil', senders: ['caixa'], body: /^\s*caixa\s*:|\bcaixa\s+econ[oô]mica\b/iu },
    // Shared brands (Santander also banks in Spain and Mexico, Mercado Pago in
    // most of Latin America) are Brazilian only next to an R$ amount.
    { institution: 'santander-brasil', senders: ['santanderbrasil'], body: /\bsantander\s+brasil\b|\bsantander\b(?=[\s\S]{0,200}R\$)/iu },
    { institution: 'mercado-pago-brasil', senders: [], body: /\bmercado\s*pago\b(?=[\s\S]{0,240}R\$)|R\$[\s\S]{0,240}\bmercado\s*pago\b/iu },
    { institution: 'picpay-brasil', senders: ['picpay'], body: /\bpicpay\b/iu },
  ],
  MX: [
    { institution: 'bbva-mexico', senders: ['bbvamexico', 'bbvamx'], body: /\bbbva\s+m[eé]xico(?=$|[^\p{L}\p{N}])/iu },
    { institution: 'banorte-mexico', senders: ['banorte'], body: /\bbanorte\b/iu },
    { institution: 'santander-mexico', senders: ['santandermx', 'santandermexico'], body: /\bsantander\s+m[eé]xico(?=$|[^\p{L}\p{N}])/iu },
    { institution: 'citibanamex', senders: ['citibanamex', 'banamex'], body: /\b(?:citibanamex|banamex)\b/iu },
  ],
  // Colombia. Numeric short codes are shared between banks (87188 is used for
  // Davivienda and fits the Bancolombia range), so they only agree with a body
  // that names the bank. Nu's app package and brand also serve Brazil and
  // Mexico: only "Nu Colombia" is Colombian evidence.
  CO: [
    { institution: 'bancolombia', senders: ['bancolombia'], bodyBoundSenders: ['85540', '85784', '87400'], body: /\bbancolombia\b/iu },
    { institution: 'davivienda', senders: ['davivienda'], bodyBoundSenders: ['890077', '891000', '87188'], body: /\bdavivienda\b/iu },
    { institution: 'daviplata', senders: ['daviplata'], body: /\bdaviplata\b/iu },
    { institution: 'nequi', senders: ['nequi'], body: /\bnequi\b/iu },
    { institution: 'banco-de-bogota', senders: ['bancodebogota'], body: /\bbanco\s+de\s+bogot[aá](?=$|[^\p{L}\p{N}])/iu },
    { institution: 'nu-colombia', senders: ['nucolombia'], body: /\bnu\s+colombia\b/iu },
  ],
  // Peru. Plin is a wallet rail hosted by several banks; BBVA and Scotiabank
  // count only with "Perú" (or BBVA's former Continental brand).
  PE: [
    { institution: 'bcp', senders: ['bcp', 'viabcp'], bodyBoundSenders: ['19896'], body: /(?<!\bmillennium\s)\bbcp\b|\bbanco\s+de\s+cr[eé]dito\s+del\s+per[uú](?=$|[^\p{L}\p{N}])/iu },
    { institution: 'yape', senders: ['yape'], body: /\byape\b/iu },
    // "Interbank transfer" is ordinary banking English: the Peruvian bank's
    // name counts as body evidence only next to soles, PEN or Perú.
    { institution: 'interbank', senders: ['interbank'], body: /\binterbank\b(?=[\s\S]{0,240}(?:S\/\.?\s?\d|\bPEN\b|\bper[uú](?![\p{L}])))|(?:S\/\.?\s?\d|\bPEN\b|\bper[uú](?![\p{L}]))[\s\S]{0,240}\binterbank\b/iu },
    { institution: 'plin', senders: ['plin'], body: /\bplin\b/iu },
    { institution: 'bbva-peru', senders: ['bbvaperu'], body: /\bbbva\s+(?:per[uú]|continental)(?=$|[^\p{L}\p{N}])/iu },
    { institution: 'scotiabank-peru', senders: ['scotiabankperu'], body: /\bscotiabank\s+per[uú](?=$|[^\p{L}\p{N}])/iu },
  ],
  SG: [
    { institution: 'dbs-singapore', senders: ['dbs', 'dbssg', 'posb'], body: /\b(?:dbs(?!\s+bank\s+(?:india|\(?hong\s+kong\)?|taiwan|indonesia|china)\b)|posb)(?: bank)?\b/iu },
    { institution: 'ocbc-singapore', senders: ['ocbc', 'ocbcsg'], body: /\bocbc(?: bank)?\b/iu },
    { institution: 'uob-singapore', senders: ['uob', 'uobsg'], body: /\buob(?: bank)?\b/iu },
  ],
};

/**
 * The same name over the door in another country. ANZ is New Zealand's bank as much as Australia's, RBC is Trinidad's,
 * DBS is Hong Kong's, and "PNB" is Philippine National Bank in Manila. A person who lives in one of these countries
 * banks with that country's branch: its "$" or "Rs" is their own money, its dates are in their own order and its shops
 * are theirs. Only countries where people hold everyday accounts or cards under the name: an American's Citi card in
 * Germany stays American. The UAE and Saudi Arabia are not listed; markets.ts decides their shared names.
 */
const ALSO_BANKS_IN: Readonly<Record<string, string>> = {
  'state-bank-of-india': 'LK NP MU MV BD ZA CA US GB SG HK BH',
  'icici-bank': 'CA GB LK',
  'hdfc-bank': 'LK',
  'punjab-national-bank': 'PH',
  'jpmorgan-chase': 'GB',
  'citi-us': 'AU HK SG TW KR CN TH MY ID PH VN IN PL RU',
  'barclays-uk': 'US KE GH ZM BW UG TZ MU SC MZ ZW EG',
  'hsbc-uk': 'HK SG AU CA US MX IN CN TW MY ID PH VN LK BD MU EG TR MT AR UY BM AM KR JP',
  'bnp-paribas-fr': 'BE LU PL TR MA DZ TN SN CI BF GN GA ML NC PF RE GP MQ GF MC',
  'societe-generale-fr': 'MA DZ TN SN CI BF BJ TG GN CM GA CG TD GQ MR MG GH NC PF RE GP MQ GF MC',
  'credit-agricole-fr': 'IT PL EG UA MA SN CI CM MG RE GP MQ GF MC',
  'deutsche-bank-de': 'IT ES BE PL IN PT LU',
  'sparkasse-de': 'AT LU',
  'n26-de': 'AT FR ES IT NL BE IE PT GR FI SE DK NO PL CH LU LV LT EE SI SK IS LI',
  'santander-es': 'GB PT PL DE MX BR CL AR UY PE CO US NO SE DK FI NL IT AT BE FR CH',
  'bbva-es': 'MX PE CO AR UY VE PY CL TR IT DE PT US',
  'caixabank-es': 'PT',
  'intesa-sanpaolo-it': 'RS HR SK SI HU AL RO MD UA EG BA CZ',
  'unicredit-it': 'DE AT CZ SK HU RO BG HR RS BA SI RU',
  'ing-nl': 'BE LU DE ES IT PL RO TR AU FR PH',
  'rabobank-nl': 'AU NZ US BE IE',
  'abn-amro-nl': 'DE BE',
  'cib-egypt': 'KE',
  'national-bank-of-egypt': 'SD GB',
  'banque-misr': 'LB DJ',
  // NBK's branches in Jordan were sold: its "دينار" is no Jordanian one.
  'national-bank-of-kuwait': 'EG BH LB IQ',
  'kuwait-finance-house': 'BH EG TR',
  // Burgan's Algerian bank is AGB, "Gulf Bank Algérie".
  'gulf-bank-kuwait': 'DZ',
  'burgan-bank': 'TR TN DZ IQ',
  'bank-of-bahrain-and-kuwait': 'KW IN',
  'ahli-united-bank': 'KW EG GB IQ LY OM',
  'bank-abc-bahrain': 'JO EG DZ TN LY',
  'qnb-qatar': 'EG TR TN ID KW OM LB SY',
  'doha-bank': 'KW IN',
  'qatar-islamic-bank': 'GB LB',
  'arab-bank-jordan': 'PS EG LB QA BH YE MA DZ TN SY AU',
  'housing-bank-jordan': 'PS BH DZ SY',
  'royal-bank-of-canada': 'US TT BB BS KY TC AG DM LC VC KN GD MS AI AW CW SX BQ SR GB',
  // "CBA" is also the Commercial Bank of Africa.
  'commonwealth-bank-australia': 'KE TZ UG RW',
  'anz-australia': 'NZ FJ PG SB VU WS TO KI CK AS GU TL',
  'westpac-australia': 'NZ FJ PG',
  'itau-brasil': 'CL UY PY CO AR US',
  'bradesco-brasil': 'US',
  'banco-do-brasil': 'US',
  'nubank-brasil': 'MX CO',
  'inter-brasil': 'US',
  'caixa-brasil': 'PT ES CV AO',
  bancolombia: 'PA PR',
  davivienda: 'SV HN CR PA US',
  nequi: 'PA',
  'banco-de-bogota': 'PA',
  // Millennium bcp in Portugal, Banque Centrale Populaire in Morocco, Banco de Crédito de Bolivia.
  bcp: 'BO PT MA PA US',
  yape: 'BO',
  interbank: 'PA',
  // "POSB" is also the People's Own Savings Bank of Zimbabwe.
  'dbs-singapore': 'HK TW IN ID CN ZW',
  'ocbc-singapore': 'HK MO MY ID CN',
  'uob-singapore': 'MY TH ID VN CN HK TW',
};

/** Whether every bank of `market` this alert names also serves people in `country`, where the person lives. */
export const banksAtHomeToo = (
  source: string,
  market: InstitutionGrammarMarket,
  sender: string | null | undefined,
  country: string,
): boolean => {
  if (country === market) return false;
  const { candidates } = inspectAlertInstitutionGrammar(source, market, sender);
  return candidates.length > 0 &&
    candidates.every(({ institution }) => ALSO_BANKS_IN[institution]?.split(' ').includes(country));
};

/**
 * Where other banks and wallets hold people's accounts, for names no alert format is kept for. Only countries whose money
 * is written with a sign another country uses too ("$", "kr", "¥", "£", "Rs", "دينار", "ريال", "Sh") need to be here, and
 * only names that mean one bank. It is asked when such a sign has to be told apart, and can only make the app ask.
 */
const OTHER_BANKS: Readonly<Record<string, string>> = {
  'CA MX CL PE CO UY CR PA DO TT JM BS BB KY GY AG': 'scotiabank|scotia bank',
  CA: 'tangerine|simplii|desjardins|banque nationale|national bank of canada|eq bank|koho|wealthsimple|neo financial|laurentian|vancity|meridian|atb financial|interac',
  'CA US': 'bmo|td bank|td canada', 'CA US BB TT JM BS KY AG LC GD VC': 'cibc|rbc|royal bank of canada',
  NZ: 'kiwibank|asb|bnz|tsb nz', AU: 'commbank|commonwealth bank|nab|bankwest|bendigo|macquarie|ubank|up bank|suncorp|me bank',
  AR: 'galicia|banco macro|supervielle|brubank|naranja x|credicoop|patagonia|cuenta dni|banco provincia|banco ciudad|banco nacion|personal pay|lemon cash', 'AR MX CO': 'uala', 'AR BR MX CL CO UY PE': 'mercado pago',
  CL: 'banco de chile|bancoestado|banco estado|mach|tenpo', 'CL US CK': 'bci', 'CL PE CO': 'falabella', CO: 'nequi|daviplata|banco de bogota|bancolombia|av villas|colpatria', 'CO CR SV HN PA': 'davivienda', 'BR CL CO UY PY': 'itau', 'BR MX CO': 'nubank|nu',
  MX: 'banorte|banamex|citibanamex|banregio|hey banco|banco azteca|bancoppel|klar|stori|spin by oxxo', UY: 'brou|prex',
  'HK CN MO': 'hang seng|恒生', 'HK CN SG MO TW': 'bank of east asia|bea|東亞', HK: 'bochk|中銀香港|za bank|mox|livi|welab|payme|alipayhk|octopus|八達通|airstar|ant bank|wewa|dah sing|大新',
  TW: 'cathay united|國泰世華|ctbc|中國信託|e.sun|esun|玉山|taishin|台新|sinopac|永豐|第一銀行|兆豐|合作金庫|華南|彰化銀行|中華郵政|richart|街口|全支付|台灣銀行|土地銀行|聯邦銀行|遠東', 'TW HK': 'fubon|富邦',
  JP: '三井住友|smbc|三菱ufj|mufg|みずほ|mizuho|りそな|resona|ゆうちょ|楽天|paypay|住信sbi|sbi新生|イオン銀行|jcb|セゾン|saison|エポス|epos|dカード|d払い|au pay|auじぶん|セブン銀行|ソニー銀行|オリコ|orico|ジャックス|メルペイ|メルカード|三井住友銀行',
  CN: '工商银行|建设银行|农业银行|中国银行|交通银行|招商银行|支付宝|alipay|云闪付|平安银行|浦发|兴业银行|民生银行|中信银行|光大银行|邮储', 'CN HK': '微信支付|wechat pay|wechat',
  SG: 'trust bank|gxs|posb', 'SE EE LV LT': 'swedbank|seb', 'SE NO GB NL DK FI': 'handelsbanken', 'SE NO DK FI': 'nordea|resurs', SE: 'lansforsakringar|skandia|skandiabanken|ica banken|sbab|avanza|swish|ikano',
  'DK NO SE FI GB': 'danske bank', 'DK NO SE': 'lunar', DK: 'jyske|nykredit|sydbank|arbejdernes landsbank|spar nord|dankort', 'DK FI': 'mobilepay', NO: 'dnb|sparebank|sparebanken|sparebank 1|sbanken|bulder', 'NO DK FI SE': 'vipps', IS: 'islandsbanki|landsbankinn|arion|audur|indo|kvika',
  'EG KE': 'cib', EG: 'instapay|fawry|alexbank|banque du caire|telda|valu', 'JO PS IQ BH SY': 'bank of jordan', 'JO PS BH': 'cairo amman|housing bank', JO: 'jordan ahli|etihad bank|cliq', 'JO PS EG QA AE BH YE LB DZ MA SY SD': 'arab bank|arabbank',
  IQ: 'rafidain|rasheed|fastpay|first iraqi bank|fib|qi card|zaincash iraq', OM: 'bank dhofar|sohar|bank nizwa|alizz|national bank of oman|nbo', 'OM SA KW': 'bank muscat', 'SA BH': 'snb|alahli', 'SA KW JO MY': 'al rajhi|alrajhi', 'SA BH KW': 'stc pay|stc bank', SA: 'alinma|riyad bank|albilad|urpay|sab',
  LY: 'jumhouria|ncb libya|sahara bank|wahda', TN: 'biat|stb|attijari bank|amen bank|bna tunisie|zitouna|uib|flouci', DZ: 'baridimob|badr|cpa algerie|algerie poste',
  'KE UG TZ RW BI SS CD': 'kcb', 'KE UG TZ RW CD SS': 'equity bank|equitybank', KE: 'co-op bank|co-operative bank|family bank', 'KE RW TZ UG MU': 'i&m', 'KE UG TZ RW': 'ncba', 'KE UG TZ BI': 'dtb|diamond trust', 'TZ BI CD': 'crdb', TZ: 'nbc tanzania', 'TZ NP ZW': 'nmb', UG: 'centenary|dfcu',
  'NG GH KE UG RW TZ CI SL GM LR GB': 'gtbank|gtb|guaranty trust', PK: 'hbl|ubl|meezan|jazzcash|easypaisa|nayapay|sadapay|allied bank|faysal|askari|bank al habib|bankislami', 'PK BD AF AE BH': 'bank alfalah', 'PK LK MU SC MV MG': 'mcb', 'LK BD MV MM': 'combank|commercial bank of ceylon', LK: 'sampath|hnb|hatton|seylan|dfcc|ndb|nations trust|peoples bank lk', NP: 'nabil|nic asia|global ime|esewa|khalti|himalayan bank|siddhartha|laxmi',
  JM: 'ncb jamaica|jn bank', 'TT GY BB GD SR GH': 'republic bank', 'PG FJ SB WS TO VU': 'bsp', NA: 'bank windhoek|nampost', 'AU NZ FJ PG SB VU WS TO KI CK TL GU': 'anz|westpac',
};
/** "VM-HDFCBK", "JM-JIOPAY-S": the header every Indian operator puts before a sender's name. */
const INDIAN_HEADER = /^[A-Z]{2}-[A-Z0-9]{3,9}(?:-[STGP])?$/;
let otherHomes: { names: RegExp; countries: string[] }[] | null = null;
const homesOf = (name: string): string[] => {
  otherHomes ??= Object.entries(OTHER_BANKS).map(([countries, names]) => ({ countries: countries.split(' '),
    names: new RegExp(names.split('|').map((text) => (/[a-z]/.test(text) && !/[^\x20-\x7e]/.test(text) ? `(?<![\\p{L}\\p{N}])${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])` : text)).join('|'), 'u') }));
  const plain = name.normalize('NFKC').normalize('NFD').replace(/([A-Za-z])\p{M}+/gu, '$1').normalize('NFC').toLowerCase();
  return otherHomes.filter(({ names }) => names.test(plain)).flatMap(({ countries }) => countries);
};

/** Every country where a bank of this name holds people's accounts, as far as this register knows; none for a name it does not hold. */
export const countriesOfBank = (name: string): string[] => name.trim() === '' ? [] : INDIAN_HEADER.test(name.trim()) ? ['IN'] : [
  ...(Object.keys(INSTITUTIONS) as InstitutionGrammarMarket[]).flatMap((market) => INSTITUTIONS[market]
    .filter(({ senders, body }) => senders.some((alias) => senderMatches(market, name, alias)) || body.test(name.normalize('NFKC')))
    .flatMap(({ institution }) => [market, ...(ALSO_BANKS_IN[institution]?.split(' ') ?? [])])),
  ...homesOf(name)];

const TEMPLATE_RULES: readonly { template: AlertTemplateId; pattern: RegExp }[] = [
  { template: 'authentication', pattern: /\b(?:otp|one[ -]?time password|verification code|security code)\b|رمز (?:التحقق|التأكيد)/iu },
  { template: 'cash-withdrawal', pattern: /\b(?:cash withdrawal|atm withdrawal|geldautomat|retrait d['’]?espèces|retiro de efectivo|prelievo contanti|geldopname|saque(?: em)? caixa eletr[oô]nico)\b|سحب نقدي|صراف آلي/iu },
  { template: 'recurring-debit', pattern: /\b(?:recurring|autopay|auto[ -]?debit|direct debit|standing order|pre-authorized debit|payto|pix autom[aá]tico|d[eé]bito autom[aá]tico|prélèvement|lastschrift|domiciliación|addebito diretto|automatische incasso)\b|خصم (?:تلقائي|دوري)/iu },
  { template: 'card-activity', pattern: /\b(?:card (?:purchase|payment|charged|used)|paiement par carte|kartenzahlung|compra con tarjeta|compra com cart[aã]o|pagamento con carta|pagamento com cart[aã]o|pasbetaling|pinbetaling)\b|شراء[^.\n]{0,24}بطاقة|دفع بالبطاقة/iu },
  { template: 'fund-transfer', pattern: /\b(?:fund transfer|bank transfer|wire transfer|zelle|interac e-?transfer|osko|payid|pix|spei|paynow|upi|imps|neft|rtgs|faster payments|sepa|virement|überweisung|transferencia|bonifico|overboeking)\b|تحويل/iu },
  { template: 'fee', pattern: /\b(?:annual fee|monthly fee|service charge|bank fee|frais|gebühr|comisión|commissione|kosten)\b|رسوم|عمولة/iu },
  { template: 'balance', pattern: /\b(?:available balance|current balance|account balance|solde|kontostand|saldo)\b|الرصيد (?:الحالي|المتاح)/iu },
  { template: 'account-debit', pattern: /\b(?:debited|charged|withdrawn|débité|belastet|abgebucht|cargado|addebitato|afgeschreven|debitad[oa])\b|تم الخصم|خُصم/iu },
  { template: 'account-credit', pattern: /\b(?:credited|deposited|received|crédité|gutgeschrieben|abonado|accreditato|bijgeschreven|creditad[oa]|recebid[oa])\b|تم الإيداع|أودع/iu },
];

const senderKey = (sender: string): string =>
  sender.normalize('NFKC').toLocaleLowerCase('en-US').replace(/[^\p{L}\p{N}]+/gu, '');

interface IndiaSenderEnvelope {
  core: string;
  route: 'S' | 'T' | 'G' | 'P' | null;
}

const indiaSenderEnvelope = (sender: string): IndiaSenderEnvelope | null => {
  const normalized = sender.slice(0, 256).normalize('NFKC').trim().toUpperCase();
  const match = /^(?:[A-Z]{2}-)([A-Z0-9]+)(?:-([STGP]))?$/.exec(normalized);
  if (!match) return null;
  return { core: senderKey(match[1]), route: (match[2] as IndiaSenderEnvelope['route']) ?? null };
};

// The registry's own aliases, compared for every message. No sender of a message enters this table.
const aliasKeys = new Map<string, string>();
const aliasKey = (alias: string): string => {
  let key = aliasKeys.get(alias);
  if (key === undefined) aliasKeys.set(alias, key = senderKey(alias));
  return key;
};

const senderMatches = (
  market: InstitutionGrammarMarket,
  sender: string,
  alias: string,
): boolean => {
  const expected = aliasKey(alias);
  if (senderKey(sender) === expected) return true;
  if (market !== 'IN') return false;
  // Indian DLT headers may include a two-letter telecom prefix and an exact
  // S/T/G route suffix. P is promotional and is vetoed before matching.
  const envelope = indiaSenderEnvelope(sender);
  return !!envelope && envelope.route !== 'P' && envelope.core === expected;
};

// Compare a saved bank name with the registered issuer, using only whole
// names or its own sender aliases. Account nicknames are not bank names.
export function institutionMatchesBankName(market: InstitutionGrammarMarket, institution: string, name: string): boolean {
  const key = senderKey(name);
  if (!key) return false;
  if (key === senderKey(institution)) return true;
  const entry = INSTITUTIONS[market]?.find(candidate => candidate.institution === institution);
  return !!entry?.senders.some(alias => senderKey(alias) === key);
}

export const UNIVERSAL_SENDER_KEYS: ReadonlySet<string> = new Set(
  Object.values(INSTITUTIONS).flatMap((institutions) =>
    institutions.flatMap((institution) => institution.senders.map(senderKey))),
);
const INDIA_SENDER_KEYS = new Set(
  INSTITUTIONS.IN.flatMap((institution) => institution.senders.map(senderKey)),
);

/**
 * Cheap sender-only guard for the Gulf launch fast path.
 *
 * A name such as HSBC is valid in the UAE registry and a worldwide registry.
 * Those senders must still run full market routing because the body may prove
 * that the alert belongs to the global institution. Exact non-overlapping
 * Gulf senders can safely avoid that work.
 */
export const hasUniversalInstitutionSender = (sender?: string | null): boolean => {
  const bounded = sender?.slice(0, 256) ?? '';
  if (!bounded) return false;
  if (UNIVERSAL_SENDER_KEYS.has(senderKey(bounded))) return true;
  const indiaEnvelope = indiaSenderEnvelope(bounded);
  return !!indiaEnvelope && indiaEnvelope.route !== 'P' && INDIA_SENDER_KEYS.has(indiaEnvelope.core);
};

/** Which kind of alert the wording is, whoever sent it: the same question in every market. */
export const templateEvidence = (source: string): AlertTemplateEvidence | null => {
  const normalized = source.normalize('NFKC');
  const rule = TEMPLATE_RULES.find(({ pattern }) => pattern.test(normalized));
  return rule ? { template: rule.template, evidence: 'source-pattern' } : null;
};

/** Inspect one alert without retaining or returning its source or sender. */
export const inspectAlertInstitutionGrammar = (
  source: string,
  market: InstitutionGrammarMarket,
  sender?: string | null,
  templateOf: (source: string) => AlertTemplateEvidence | null = templateEvidence,
): AlertInstitutionGrammarReview => {
  const normalizedSource = source.slice(0, 4096).normalize('NFKC');
  const boundedSender = sender?.slice(0, 256) ?? '';
  const normalizedSender = boundedSender ? senderKey(boundedSender) : '';
  const indiaEnvelope = market === 'IN' && boundedSender
    ? indiaSenderEnvelope(boundedSender)
    : null;
  if (indiaEnvelope?.route === 'P') {
    return {
      market,
      decision: 'unknown',
      institution: null,
      template: templateOf(normalizedSource),
      candidates: [],
      reasons: ['promotional-sender-route'],
    };
  }
  const candidates = INSTITUTIONS[market].flatMap((grammar) => {
    // A shared brand without its country qualifier is not this market's evidence.
    if (grammar.qualifier && !grammar.qualifier.test(normalizedSource)) return [];
    if (grammar.disqualifier?.test(normalizedSource)) return [];
    const evidence: InstitutionEvidenceKind[] = [];
    const bodyMatches = grammar.body.test(normalizedSource);
    if (normalizedSender && (grammar.senders.some(
      (alias) => senderMatches(market, boundedSender || normalizedSender, alias),
    ) || (bodyMatches && grammar.bodyBoundSenders?.includes(normalizedSender)))) {
      evidence.push('sender');
    }
    if (bodyMatches) evidence.push('body');
    return evidence.length ? [{
      institution: grammar.institution,
      evidence,
      grammar: grammar.metadata ?? experimentalGrammar(grammar.institution),
    }] : [];
  });
  const template = templateOf(normalizedSource);

  if (candidates.length === 0) {
    return {
      market, decision: 'unknown', institution: null, template, candidates: [],
      reasons: [
        'no-institution-evidence',
        ...(source.length > 4096 ? ['input-too-long'] : []),
      ],
    };
  }
  if (candidates.length > 1) {
    const senderConflict = candidates.some(({ evidence }) => evidence.includes('sender'));
    return {
      market, decision: 'ambiguous', institution: null, template, candidates,
      reasons: [
        senderConflict ? 'sender-body-conflict' : 'multiple-institution-evidence',
        ...(source.length > 4096 ? ['input-too-long'] : []),
      ],
    };
  }
  return {
    market,
    decision: 'identified',
    institution: candidates[0].institution,
    template,
    candidates,
    reasons: [
      ...(template ? [] : ['no-template-evidence']),
      ...(source.length > 4096 ? ['input-too-long'] : []),
    ],
  };
};
