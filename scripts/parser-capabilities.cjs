const CLAIM_EVIDENCE = new Set(['public-redacted', 'repository-redacted']);

const languageSignal = (body) => body
  .replace(/\b(?:AED|SAR|USD|INR)\b/gi, ' ')
  .replace(/\bSome (?:merchant|restaurant)\b/gi, ' ')
  .replace(/\b(?:X{2,}[A-Z0-9]*|[A-Z0-9]*X{2,})\b/gi, ' ');

const languageOf = (body) => {
  const signal = languageSignal(body);
  const arabic = /\p{Script=Arabic}/u.test(signal);
  const latin = /[A-Za-z]/u.test(signal);
  if (arabic && latin) return 'Arabic + English';
  if (arabic) return 'Arabic';
  return 'English';
};

const familyOf = (fixture) => {
  const kind = fixture.expect?.kind ?? 'transaction';
  if (kind !== 'transaction') return kind;
  return fixture.expect?.type === 'income' ? 'income transaction' : 'expense transaction';
};

function buildCapabilityRows(fixtures) {
  const groups = new Map();
  for (const fixture of fixtures) {
    if (!CLAIM_EVIDENCE.has(fixture.evidence)) continue;
    const key = `${fixture.market}\u0000${fixture.bank}`;
    const group = groups.get(key) ?? {
      market: fixture.market,
      institution: fixture.bank,
      languages: new Set(),
      eventFamilies: new Set(),
      evidence: new Set(),
      formatCount: 0,
    };
    group.languages.add(languageOf(fixture.body));
    group.eventFamilies.add(familyOf(fixture));
    group.evidence.add(fixture.evidence);
    group.formatCount += 1;
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      languages: [...group.languages].sort(),
      eventFamilies: [...group.eventFamilies].sort(),
      evidence: [...group.evidence].sort(),
    }))
    .sort((a, b) => a.market.localeCompare(b.market) || a.institution.localeCompare(b.institution));
}

const evidenceLabel = (values) => values.map((value) =>
  value === 'public-redacted' ? 'public redacted' : 'repository redacted').join(', ');

/** Describe the shipping platform-model boundary, not research-model downloads. */
function aiReadingLines() {
  return [
    '## AI reading of unrecognised alerts',
    '',
    'Platform-model alert Review is disabled by default because extraction usefulness has not qualified for launch. An explicit experimental build flag can enable one bounded inference attempt per capture session using an already-ready model on the device. It proposes a transaction family and exact merchant/date source quotes; deterministic readers own money, currency, direction, status and normalized dates. It never runs for UAE/Saudi senders or routes and never adds a ledger row. No research model weights or runtime are bundled, no capture-triggered model download occurs, and no SMS is sent to cloud inference. See [evaluation boundaries](test-evidence/2026-10-12-parser-reverse-engineering.md).',
    '',
  ];
}

function renderCapabilityMarkdown(rows) {
  const lines = [
    '# Bank-alert parser capability evidence',
    '',
    'Manual tracking is available regardless of country or ledger currency. Automatic bank-alert import is not worldwide bank coverage: it varies by country, institution, alert language, and exact message format.',
    '',
    'This matrix reports only public-redacted or repository-redacted acceptance fixtures that are exercised by the automated parser suite. Synthetic and reconstructed grammar probes are excluded. A row means the listed format specimens pass; it does not claim every alert from that institution works. There is deliberately no single parser coverage percentage.',
    '',
    '| Market | Institution | Alert language evidence | Event-family evidence | Passing redacted formats | Evidence source |',
    '| --- | --- | --- | --- | ---: | --- |',
  ];
  for (const row of rows) {
    lines.push(`| ${row.market} | ${row.institution} | ${row.languages.join(', ')} | ${row.eventFamilies.join(', ')} | ${row.formatCount} | ${evidenceLabel(row.evidence)} |`);
  }
  lines.push(
    '',
    '## Country conventions',
    '',
    'The user\'s country (any ISO 3166-1 country, defaulting from the device Region and changeable in onboarding and Settings) is separate from the parser market pack. Only AE and SA have launch-tested packs with bank registries; every other country uses the neutral pack and the worldwide parser. Choosing a country never adds institution coverage.',
    '',
    '- Unverified ordinary movements (every country and message format other than the UAE/Saudi launch grammar and certified templates) are added automatically only when one best-effort policy proves a single completed movement: posted wording with no pending, hold, request, decline, reversal, OTP, promotion, statement, bill or scheduled language, and no link that asks the reader to dispute, verify, cancel or claim; money that is a new movement (not an instalment conversion, airtime received, a merchant’s order receipt or fund units; a payment to the person’s own credit card is added as “Card payment”, which is neither spending nor income); one principal amount; a direction that matches the payment type; an explicit currency, or a shared symbol (`$`, `¥`, `Rs`) that matches the user\'s own country; no future date; and, for foreign money, a dated rate already on the device. Lure wording (money owed or waiting to be released, "verify your details", "sent by mistake, send it back") refuses whoever sent the message. A text from an ordinary telephone number always waits in Review. From a company number of seven or more digits, an e-mail address or a generic word such as INFO, or from no sender at all (an iOS Messages History record, pasted text), a credit must also name the user\'s own card or account tail, or carry what only a bank\'s or wallet\'s own receipt carries, or it waits in Review and is never auto-added. Banks that alert from a full phone number (for example US toll-free numbers) send untailed credits to Review. Each such entry is marked “Auto-added — check” so it can be confirmed, corrected or undone, and an undone reading is not added again. Everything else waits in Review. Turning off “Add new kinds of bank alerts automatically” (on by default) returns every unverified format to review-first. This is not verified coverage of any bank outside AE and SA. Android SMS, Android bank-app notifications, live capture on iOS (a text from a bank’s sender ID or short code, or a notice passed on by the person’s own notification automation, which is judged like a text without a sender) and the iOS Messages History import use the policy; the iPhone\'s instant notice only says what an alert states and never adds a row.',
    '',
    '- One worldwide reader understands short bank alerts in 83 languages and in the money of 190 countries, for that policy and for Review. It was built and measured on realistic lines written from knowledge (`scripts/parser-global-eval/world/`, `scripts/parser-global-eval/holdout-world/`), not on alerts banks sent, so it adds no row to this matrix and supports no claim about a bank. See "The worldwide reader" in `docs/universal-parser-rollout.md`.',
    '',
    '- A completed repayment that names a credit card is added on every capture path with the “Auto-added — check” marker and is accounted for as a settlement, not spending; what the text leaves open (which card, whether it was a credit card, the currency) keeps the payment\'s facts in typed Review. Unverified statements stay in typed Review on every capture path because their debt records do not yet support that marker and Undo flow. UAE/Saudi handling is unchanged.',
    '',
    '- Review-only alert vocabularies (not coverage in this matrix) exist for the US, UK, France, Germany, Spain, Italy, Netherlands, India, Qatar, Kuwait, Bahrain, Oman, Egypt and Jordan, and for Canada, Australia, Brazil, Mexico, Singapore, Colombia and Peru. The second group is evidenced only by standard- or community-derived reconstructions with fictional values (`scripts/test/fixtures/public-alert-evidence.js`, `scripts/test/fixtures/latam-alert-fixtures.js`), not by consented real alerts, so it is excluded from the rows above. Exact Brazilian, Colombian, Mexican and Peruvian bank templates (`src/lib/latam-alert-templates.ts`) may auto-add an alert with the \"Auto-added — check\" marker, including an authorisation-time card alert that carries a masked card; that is a best-effort reading, not verified coverage of any of those banks. See `docs/universal-parser-rollout.md`.',
    '',
    '- Numeric dates: a qualified sender and its source-owned principal or statement total in the issuer\'s currency may supply the issuer\'s convention; otherwise the selected country supplies it. Ambiguous dates such as 03/04/2026 are month-first for the United States, its territories and the Philippines, year-first countries are left undecided, Canada and countries whose banks print local-calendar dates are left undecided, and every other country reads day-first. Unknown or conflicting issuer context leaves ambiguous dates undecided. A file\'s own evidence (a field above 12) always wins over the country. These conventions do not certify a bank format.',
    '- Statements (PDF, CSV, forwarded email): amounts are parsed in decimal-comma form (`1.234,56`, `1 234,56` in a CSV cell or with a no-break space in a PDF) only when the file\'s own figures prove that convention and none contradicts it; apostrophe grouping (`1\'234.56`) is read in decimal-point files, and Indian lakh grouping (`1,85,000.00`) only in a rupee ledger. Named-month dates are read in English, French, German, Spanish, Portuguese, Italian, Dutch, Turkish, Indonesian and Arabic; year-first dates (`2026/09/01`, Dutch `20260901`) and a clock time after the date are read in any country. CSV and Excel (.xlsx) column headers are recognised in English, Arabic, German, Dutch, French, Spanish, Catalan, Portuguese and Italian from the exact header text of published exports, and in Turkish and Indonesian from standard statement vocabulary with no bank export yet on file; a money column header that names a currency by code or symbol (`Amount (GBP)`, `Betrag (€)`, `Debit ($)`) must be able to name the ledger\'s, or the file is refused. Recognising a header is not certification of a bank: `docs/statement-import-formats-2026-10-11.md` lists the published layouts this was checked against (fictional values in each bank\'s exact layout), and which of them are still refused. A CSV/Excel row\'s direction comes only from separate debit/credit columns, a direction column, an explicit sign, or a plain figure whose meaning the file itself proves; a signed file that fits both an account and a card reading is refused, and when a headerless PDF table\'s running balance contradicts the assumed Debit-first order (and never confirms it) the rows read through that order are refused. Legacy `.xls` and SpreadsheetML exports (Emirates NBD, HDFC, ICICI, UOB, CaixaBank) are not read, and headerless CSV exports (HSBC UK, Wells Fargo, CommBank) are refused.',
    '- Forwarded statement emails: the relay can read them in the ledger currency recorded when a forwarding address is created, but the app does not yet offer a way to create one, so this path is not user-reachable today; existing addresses keep the launch AED/SAR reading.',
    '',
    ...aiReadingLines(),
    '## Personal bank formats',
    '',
    'On iOS and Android, **Import bank activity → Teach a bank format** lets a person confirm a layout using two distinct received alerts. Device-bound keyed formats can fill missing fields in eligible Review entries while capture, History or paste still has the source. They require Review confirmation and never upgrade a bank\'s coverage in this matrix. Existing parsed rows and UAE/Saudi routes retain their current handling. Ambiguous money, absent dates and changed status/layouts remain unresolved. Personal teaching currently requires its own supported money spelling; routed JD/dinar aliases that the normal Jordan reader recognizes are not yet teachable. No cloud inference is involved. See [implementation and validation](test-evidence/2026-10-12-private-bank-formats.md).',
    '',
    '## How new evidence enters the matrix',
    '',
    'Wafra’s parser-sample screen prepares a local, redacted JSON file. Wafra uploads nothing; the user chooses Save/Share and can attach that file to a Codex task. A new format is added only with a failing positive test, a conservative parser change, and a paired non-posting or adversarial negative. After the reviewed fixture lands, regenerate this document with `npm run report:parser-capabilities`.',
    '',
    '_Generated from `scripts/test/fixtures/uae-bank-formats.js` and `scripts/test/fixtures/saudi-bank-formats.js`._',
    '',
  );
  return lines.join('\n');
}

module.exports = { buildCapabilityRows, renderCapabilityMarkdown };
