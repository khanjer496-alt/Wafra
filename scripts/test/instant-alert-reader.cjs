// The control flow around InstantAlert.kt's patterns, restated once for every
// suite that needs it: instant-alert.test.js runs it over the corpus, and
// export-instant-alert-fixture.cjs records what it says so the iPhone reader
// (WafraInstantAlertReader.swift) can be checked against it. Keep in step with
// InstantAlert.read(), readCode(), readSymbol() and merchant().

const fs = require('fs');
const path = require('path');
const { constant, patternSource } = require('./kotlin-source');

/** Every pattern the reader needs, by its name in InstantAlert.kt. */
const PATTERNS = [
  'UNSAFE_TRANSACTION_RE', 'PURCHASE_PREFIX_RE', 'PROMO_FOOTER_RE', 'REFUSE_RE', 'CREDIT_RE', 'DEBIT_RE', 'AMOUNT_RE',
  'UNSAFE_AMOUNT_PREFIX_RE', 'LAST4_RE', 'MERCHANT_RE', 'PAYMENT_MERCHANT_RE', 'BANK_WORD_RE',
  'DIRECTION_MARK_RE', 'SPACES_RE', 'SYMBOL_AMOUNT_RE', 'SYMBOL_DEBIT_RE', 'SYMBOL_DEBIT_EU_RE', 'SYMBOL_CREDIT_RE',
  'SYMBOL_REFUSE_RE', 'SYMBOL_MERCHANT_RE', 'SYMBOL_LAST4_RE', 'UNVERIFIED_SENDER_RE',
];

/** Those patterns as the Kotlin builds them. Kotlin's IGNORE_CASE is Unicode-aware, hence "iu". */
function kotlinPatterns() {
  // `constant` gives a literal as written in the .kt file, and Kotlin undoes
  // its double backslashes before a pattern is built.
  const text = (value) => value.replace(/\\\\/g, '\\');
  const written = constant('InstantAlert', 'CUR_AR');
  const CUR_AR = text(written);
  const CUR = text(constant('InstantAlert', 'CUR', { CUR_AR: written }));
  return Object.fromEntries(PATTERNS.map((name) => [name, phonePattern(patternSource('InstantAlert', name, { CUR, CUR_AR }))]));
}

/**
 * A pattern as a phone reads it. Android and iOS both run ICU, whose \d also
 * takes Arabic digits (٥٠٠); JavaScript's takes 0-9 only.
 */
const phonePattern = (source) => new RegExp(source.replace(/\\d/g, '\\p{Nd}').replace(/\\D/g, '\\P{Nd}'), 'iu');

const every = (re) => new RegExp(re.source, `${re.flags}g`);

function createReader(re) {
  function merchantOf(body) {
    const m = re.PAYMENT_MERCHANT_RE.exec(body) || re.MERCHANT_RE.exec(body);
    return shopName(m?.[1]);
  }

  function shopName(raw) {
    if (!raw) return null;
    const name = raw.trim().replace(/[,.\- ]+$/, '');
    if (name.length < 3 || name.length > 28) return null;
    // Kotlin's Char.isLetter() is Unicode-aware, so this restatement has to be
    // too — /[a-z]/i said an Arabic shop name contained no letters and threw it
    // away, which the Kotlin never did.
    if (!/\p{L}/u.test(name)) return null;
    if (re.BANK_WORD_RE.test(name.split(' ')[0])) return null;
    return name;
  }

  /** What the banner would say, or null for "post nothing". */
  function read(body) {
    if (body.length > 2000) return null;
    if (re.UNSAFE_TRANSACTION_RE.test(body)) return null;
    if (re.PURCHASE_PREFIX_RE.test(body)) {
      body = body.replace(new RegExp(re.PROMO_FOOTER_RE.source, `${re.PROMO_FOOTER_RE.flags}g`), '');
    }
    if (re.REFUSE_RE.test(body)) return null;
    return readCode(body) ?? readSymbol(body);
  }

  /** "AED 150.00" and "150.00 درهم". */
  function readCode(body) {
    const credit = re.CREDIT_RE.test(body);
    const debit = re.DEBIT_RE.test(body);
    if (credit === debit) return null;
    const amount = re.AMOUNT_RE.exec(body);
    if (!amount) return null;
    if (re.UNSAFE_AMOUNT_PREFIX_RE.test(body.slice(0, amount.index))) return null;
    // Groups 1/2 are "AED 150.00"; groups 3/4 are the Arabic order, "150.00 درهم".
    const currency = amount[1] || amount[4];
    const figure = amount[2] || amount[3];
    if (/[·*Xx]/.test(figure)) return null;
    if (!/\p{Nd}/u.test(figure)) return null;
    return {
      amount: `${currency.toUpperCase()} ${figure}`,
      currency: currency.toUpperCase(),
      figure,
      credit,
      merchant: merchantOf(body),
      last4: re.LAST4_RE.exec(body)?.[1] ?? null,
      symbol: false,
    };
  }

  /** "$45.20" and "12,50 €". Groups 1/2 are the sign in front, 3/4 the sign behind. */
  function readSymbol(body) {
    const plain = body.replace(every(re.DIRECTION_MARK_RE), '').replace(every(re.SPACES_RE), ' ');
    const amount = re.SYMBOL_AMOUNT_RE.exec(plain);
    if (!amount) return null;
    const figure = amount[2] || amount[3] || '';
    if (!/[1-9]/.test(figure)) return null;
    const before = plain.slice(0, amount.index);
    if (re.UNSAFE_AMOUNT_PREFIX_RE.test(before)) return null;
    if (re.AMOUNT_RE.test(before)) return null;
    if (plain.includes('¤')) return null;
    const after = plain.slice(amount.index + amount[0].length);
    const said = `${before}¤${after}`;
    const debit = re.SYMBOL_DEBIT_RE.test(said) || re.SYMBOL_DEBIT_EU_RE.test(said);
    const credit = re.SYMBOL_CREDIT_RE.test(said);
    if (credit === debit) return null;
    if (re.SYMBOL_REFUSE_RE.test(said)) return null;
    if ((debit ? re.CREDIT_RE : re.DEBIT_RE).test(plain)) return null;
    return {
      amount: `\u2066${amount[0]}\u2069`,
      currency: amount[1] || amount[4],
      figure,
      credit,
      merchant: shopName(re.SYMBOL_MERCHANT_RE.exec(after)?.[1]),
      last4: re.SYMBOL_LAST4_RE.exec(said)?.[1] ?? null,
      symbol: true,
    };
  }

  /** What InstantAlert.post() shows for a text from this sender. */
  function announce(sender, body) {
    const got = read(body);
    return got?.symbol && re.UNVERIFIED_SENDER_RE.test(sender.trim()) ? null : got;
  }

  return { read, merchantOf, announce };
}

/** The amount a person sees: without the marks that keep "$45.20" in order inside Arabic. */
const shownAmount = (got) => (got ? got.amount.replace(/[\u2066\u2069]/g, '') : null);

/** Real-derived fixtures plus labelled synthetic transfer regressions. */
function corpusMessages() {
  const out = [];
  for (const name of ['uae-accuracy-report.txt', 'uae-accuracy-report-2.txt']) {
    const lines = fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8').split('\n');
    let cur = [];
    const flush = () => {
      const s = cur.join('\n').trim();
      if (s.length >= 40) out.push(s);
      cur = [];
    };
    for (const line of lines) {
      if (/^#\d+ \(seen/.test(line)) {
        flush();
        continue;
      }
      if (line.trim() === '') {
        flush();
        continue;
      }
      cur.push(line);
    }
    flush();
  }
  const namedBankFormats = require('./fixtures/uae-bank-formats');
  return [...out, ...namedBankFormats.map((row) => row.body),
    ...require('./fixtures/enbd-transfer-capture.js').map(row => row.body)];
}

module.exports = { PATTERNS, phonePattern, kotlinPatterns, createReader, shownAmount, corpusMessages };
