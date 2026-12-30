// The Kotlin patterns, on the engine that actually runs them.
//
// instant-alert.test.js takes these same strings and compiles them with
// JavaScript's regex engine. The app compiles them with Java's. Those are two
// different engines, and nothing was checking that a pattern valid in one is
// valid in the other — or even that it compiles at all, since no test builds
// the Android module and a Kotlin syntax error only surfaces ~18 minutes into
// a release build.
//
// Java is stricter in ways that matter here. Its lookbehind must be bounded;
// its \b is defined over [a-zA-Z0-9_] exactly as JavaScript's is, which is the
// trap the Arabic work kept hitting; and \p{L} means different things
// depending on flags. So the patterns are read out of the Kotlin source,
// compiled by javac, and run against the same cases.
//
// Skipped, loudly, when there is no JDK on the machine.

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { constant, patternSource, rawPatternSource } = require('./kotlin-source');
const { CURRENCY_MINOR_UNITS } = require('./build/currency-metadata.js');

let pass = 0;
let fail = 0;
function ok(name, cond, detail) {
  if (cond) {
    pass++;
    console.log(`✓ ${name}`);
  } else {
    fail++;
    console.log(`✗ ${name}`, detail === undefined ? '' : JSON.stringify(detail));
  }
}

function haveJdk() {
  try {
    execFileSync('javac', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

if (!haveJdk()) {
  console.log('— no JDK on this machine; Kotlin patterns not checked on the JVM');
  console.log('\n0 passed, 0 failed');
  process.exit(0);
}

/* ── the patterns, read out of the Kotlin ────────────────────────────── */

const CUR_AR = constant('InstantAlert', 'CUR_AR');
const CUR = constant('InstantAlert', 'CUR', { CUR_AR });
const vars = { CUR, CUR_AR };

const PATTERNS = [
  ['AMOUNT_RE', patternSource('InstantAlert', 'AMOUNT_RE', vars)],
  ['UNSAFE_AMOUNT_PREFIX_RE', patternSource('InstantAlert', 'UNSAFE_AMOUNT_PREFIX_RE', vars)],
  ['LAST4_RE', patternSource('InstantAlert', 'LAST4_RE', vars)],
  ['MERCHANT_RE', patternSource('InstantAlert', 'MERCHANT_RE', vars)],
  ['DEBIT_RE', patternSource('InstantAlert', 'DEBIT_RE', vars)],
  ['CREDIT_RE', patternSource('InstantAlert', 'CREDIT_RE', vars)],
  ['REFUSE_RE', patternSource('InstantAlert', 'REFUSE_RE', vars)],
  ['BANK_WORD_RE', patternSource('InstantAlert', 'BANK_WORD_RE', vars)],
  ['PURCHASE_PREFIX_RE', patternSource('InstantAlert', 'PURCHASE_PREFIX_RE', vars)],
  ['PROMO_FOOTER_RE', patternSource('InstantAlert', 'PROMO_FOOTER_RE', vars)],
  ['UNSAFE_TRANSACTION_RE', patternSource('InstantAlert', 'UNSAFE_TRANSACTION_RE', vars)],
  ['PAYMENT_MERCHANT_RE', patternSource('InstantAlert', 'PAYMENT_MERCHANT_RE', vars)],
  ...['DIRECTION_MARK_RE', 'SPACES_RE', 'SYMBOL_AMOUNT_RE', 'SYMBOL_DEBIT_RE', 'SYMBOL_DEBIT_EU_RE', 'SYMBOL_CREDIT_RE',
    'SYMBOL_REFUSE_RE', 'SYMBOL_MERCHANT_RE', 'SYMBOL_LAST4_RE', 'UNVERIFIED_SENDER_RE',
  ].map((name) => [name, patternSource('InstantAlert', name, vars)]),
  ['MONEY_RE', patternSource('BankNotificationListenerService', 'MONEY_RE')],
  ['SMS_MONEY_RE', patternSource('SmsDeliveryReceiver', 'MONEY_RE')],
  ['SMS_CREDENTIAL_RE', patternSource('SensitiveMessageFilter', 'CREDENTIAL_RE')],
  ['NOTIFICATION_CREDENTIAL_RE', patternSource('SensitiveNotificationFilter', 'CREDENTIAL_RE')],
  ['CLOCK_RE', rawPatternSource('NotificationRepostIdentity', 'TRANSACTION_DATETIME_RE')],
];

// Two gates decide whether a message is about money at all — one for SMS at
// delivery, one for bank-app notifications. They are separate files and had
// silently drifted: Arabic was added to one and not the other, so an Arabic
// bank SMS was discarded before the parser that had just learned to read it
// ever saw it.
{
  const a = PATTERNS.find(([n]) => n === 'MONEY_RE')[1];
  const b = PATTERNS.find(([n]) => n === 'SMS_MONEY_RE')[1];
  ok('both money gates accept the same currencies', a === b, { notification: a, sms: b });
}

{
  const sms = PATTERNS.find(([n]) => n === 'SMS_CREDENTIAL_RE')[1];
  const notification = PATTERNS.find(([n]) => n === 'NOTIFICATION_CREDENTIAL_RE')[1];
  ok('SMS and notification credential gates are identical', sms === notification);
}

/**
 * The amount cases. Group 1/2 is "AED 150.00", group 3/4 the Arabic order.
 *
 * "ending 001 SR" is the one that matters: allowing a Latin code after digits
 * made a card number read as the charge, and it has to stay wrong on the JVM
 * too, not just in the JavaScript restatement of it.
 */
const AMOUNT_CASES = [
  ['تم خصم مبلغ 150.00 درهم من حسابك', '150.00'],
  ['عملية شراء بمبلغ AED 250.00 لدى نون', '250.00'],
  ['Purchase of AED 10.00 with Card ending 001 SR at CARREFOUR', '10.00'],
  ['Purchase of AED 120.00 at CARREFOUR', '120.00'],
  ['Using your card for GHS 120.00 at SHOP. Avl Limit AED 5,000.00', '120.00'],
];

/**
 * The repost gate's clock, on the engine Android actually runs.
 *
 * This pattern decides whether a bank alert may be DISCARDED as a
 * redelivery, so both directions are load-bearing and neither is a
 * formatting preference:
 *
 *   accepted — every second-precision shape the corpus really contains.
 *     ADCB alone sends two of them, and a slash-only pattern skipped the
 *     guard for its own dash-separated alerts.
 *   refused — minute precision. Two genuine charges at one terminal inside
 *     one minute carry identical text, and suppressing the second would
 *     delete a real charge. Seconds are the discriminator.
 */
/**
 * The native money gate on the JVM: which texts reach the JS parser at all.
 * Admission only (the parser still decides), so the positives are every way a
 * bank spells a currency and the negatives are text that merely looks like it.
 */
const MONEY_ADMIT = [
  'Purchase of AED 120.00 at CARREFOUR', 'Amount:100SR', '250.00 AED debited', 'AED181.00 spent',
  'تم خصم 150.00 درهم', 'تم سحب مبلغ 3,000.00 جم من ماكينة', 'د.ك 12.500 خصم',
  'You paid £23.45 at TESCO', 'Spent €12,00 at LIDL', 'Debited ₹1,250.00 from A/c', 'Rs.1,250.00 spent on card',
  'Amt:Rs 500 debited', 'Card charged RM59.90 at SHOPEE', 'Rp. 125.000 di INDOMARET', 'Rp125.000 di INDOMARET',
  'You sent Ksh 17,500.00 to JOHN', 'Sent Tsh 25,000 to JOHN', 'Charged USh 85,000 at SHOPRITE', 'Charged GH₵ 120.50 at MELCOM',
  '₺145,00 tutarında ödeme yaptın', '456,75 TL harcama', '1,250.00 บาท ที่ TOPS', 'ชำระ ฿1,250.00', '450.000đ tại HIGHLANDS', '₫450.000',
  'Köp 245,00 kr ICA', 'kr 245,00 ICA', 'Platba 459,00 Kč ALBERT', 'Platba 459,00 Kc ALBERT', 'Płatność 129,00 zł ALLEGRO', 'Platnosc 129,00 zl ALLEGRO',
  '山田さんから1,500円を受け取りました', '決済 ¥1,500', '30,000원을 결제', '恒生銀行簽賬港幣52.00', '消費新台幣1,280元', '消费58.00元',
  'Paid $ 6.430 at COTO', 'Compra R$ 58,40 aprovada', 'Te yapeó S/ 20', 'Pago S/.30.00', 'You paid ₱640.00 at SM', 'Debited ₦5,000.00',
  'Charged MYR 45.60', 'Debited ZAR 1,250.00', 'Paid CHF 12.50', 'Paid BRL 10,00', 'Paid 12.50 CHF', 'Paid ¥１５００',
  'Paid RON 25.00', 'Paid VND 450000', 'Paid TZS 5000', 'Paid HUF 1500', '1 500 Ft kártyás vásárlás',
];
const MONEY_REJECT = [
  'all 3 items left in your cart', 'top 10 deals today', 'pen 2 per box', 'cup 4 sizes', 'bob 1 is here', 'CALL 911 now',
  'Your IMPS/627298765432 request', 'towards IMPS/627298765432/SUNIL PATIL', 'NEFTRs500X', 'users 5 hours 3',
  '5 ALLOWED today', '12 krona', 'Your OTP is 481516', 'ending 1234 at 10:45', 'Order 12 of 40 shipped',
  'go.example/s/9Kx', 'Sharma 5 items', 'Room 12 on floor 3',
];

const CLOCK_CASES = [
  // Verbatim shapes from the corpus (parser.test.js:816 is the ADCB dash one).
  ['AED300.00 debited from Acc/Cr.Card XXX7720 for Salik on 11-02-2025 09:03:37 through ADCB Mobile App.', true],
  ['Purchase of AED 110.00 at TABBY with Credit Card 2518 on 11/09/2026 23:53:12.', true],
  ['Purchase of AED 110.00 at TABBY on 03/07/26 05:53:12.', true],
  ['Purchase of AED 110.00 at TABBY on 11.09.2026 17:10:20.', true],
  ['Purchase of AED 110.00 at TABBY on 1/9/2026 7:10:20.', true],
  // Minute precision is refused ON PURPOSE — see above.
  ['Purchase of AED 110.00 at TABBY on 03/07/26 05:53.', false],
  ['Purchase of AED 110.00 at TABBY on 11/09/2026 17:10.', false],
  // No clause resembling a clock at all.
  ['Purchase of AED 110.00 at TABBY with Credit Card 2518.', false],
];

const CREDENTIAL_CASES = [
  ['Use 458213 to authenticate your purchase of AED 500.00 at NOON.', true],
  ['Enter 458213 to confirm the payment of SAR 250.00.', true],
  ['Your OTP is 458213 for an AED 80.00 transaction.', true],
  ['Approve this payment of AED 42.00 to SAMPLE RESTAURANT in the app.', true],
  ['Your credit card transaction is approved. Your Credit Card has been used for AED 42.00 at SAMPLE RESTAURANT.', false],
  ['AED 89.50 spent at CARREFOUR. Do not share your OTP with anyone.', false],
  ['Purchase of AED 89.50 at CARREFOUR authenticated via 3D Secure.', false],
  ['Purchase of AED 89.50 at CARREFOUR with Debit Card ending 1234.', false],
];

/* ── hand it to javac ────────────────────────────────────────────────── */

function javaString(s) {
  return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`;
}

const src = `import java.util.regex.*;
import java.util.*;
public class WafraRegexCheck {
  public static void main(String[] a) throws java.io.IOException {
    int bad = 0;
    Pattern amount = null;
    Pattern credential = null;
    Pattern clock = null;
    Pattern money = null;
    Map<String, Pattern> previewPatterns = new HashMap<>();
${PATTERNS.map(
  ([name, body]) => `    try {
      // What Kotlin's IGNORE_CASE asks Java for.
      Pattern p = Pattern.compile(${javaString(body)}, Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
      previewPatterns.put(${javaString(name)}, p);
      if ("AMOUNT_RE".equals(${javaString(name)})) amount = p;
      if ("SMS_CREDENTIAL_RE".equals(${javaString(name)})) credential = p;
      if ("CLOCK_RE".equals(${javaString(name)})) clock = p;
      if ("MONEY_RE".equals(${javaString(name)})) money = p;
      System.out.println("COMPILES ${name}");
    } catch (Exception e) { bad++; System.out.println("BROKEN ${name} " + e.getMessage()); }`,
).join('\n')}
${MONEY_ADMIT.map(
  (body, index) => `    {
      if (!money.matcher(${javaString(body)}).find()) { bad++; System.out.println("MONEY not admitted ${index}"); }
      else System.out.println("MONEY admitted ${index}");
    }`,
).join('\n')}
${MONEY_REJECT.map(
  (body, index) => `    {
      if (money.matcher(${javaString(body)}).find()) { bad++; System.out.println("MONEY wrongly admitted ${index}"); }
      else System.out.println("MONEY rejected ${index}");
    }`,
).join('\n')}
    // Every ISO 4217 code the JS parser knows must pass the native gate, before
    // and after the figure, and upper case only: a code missing here is a bank
    // app whose alerts are dropped before JS ever sees them.
    for (String code : new String[] {${Object.keys(CURRENCY_MINOR_UNITS).map((c) => `"${c}"`).join(', ')}}) {
      if (!money.matcher(code + " 12.50").find()) { bad++; System.out.println("MONEY ISO prefix missing " + code); }
      if (!money.matcher("Paid 12.50 " + code + ".").find()) { bad++; System.out.println("MONEY ISO suffix missing " + code); }
      if (!money.matcher("Paid " + code + "12.50").find()) { bad++; System.out.println("MONEY ISO glued missing " + code); }
    }
${CLOCK_CASES.map(
  ([body, want], index) => `    {
      boolean got = clock.matcher(${javaString(body)}).find();
      if (got != ${want}) { bad++; System.out.println("CLOCK wrong ${index} " + got); }
      else System.out.println("CLOCK ok ${index}");
    }`,
).join('\n')}
${CREDENTIAL_CASES.map(
  ([body, want], index) => `    {
      boolean got = credential.matcher(${javaString(body)}).find();
      if (got != ${want}) { bad++; System.out.println("CREDENTIAL wrong ${index} " + got); }
      else System.out.println("CREDENTIAL ok ${index}");
    }`,
).join('\n')}
${AMOUNT_CASES.map(
  ([body, want]) => `    {
      Matcher m = amount.matcher(${javaString(body)});
      String got = "(none)";
      if (m.find()) got = m.group(2) != null ? m.group(2) : m.group(3);
      if (!${javaString(want)}.equals(got)) { bad++; System.out.println("WRONG " + got + " want ${want}"); }
      else System.out.println("AMOUNT ok ${want}");
    }`,
).join('\n')}
${require('./fixtures/instant-alert-preview-safety.cjs').map(
  ([body, want], index) => `    {
      String got = previewFigure(${javaString(body)}, previewPatterns);
      if (!${javaString(want ? `${want.currency}:${want.figure}:${want.credit ?? false}` : '(none)')}.equals(got)) {
        bad++; System.out.println("PREVIEW wrong ${index} " + got);
      } else System.out.println("PREVIEW ok ${index}");
    }`,
).join('\n')}
    List<String> symbols = java.nio.file.Files.readAllLines(java.nio.file.Paths.get(a[0]), java.nio.charset.StandardCharsets.UTF_8);
    for (int i = 0; i < symbols.size(); i += 2) {
      String got = shown(symbols.get(i).replace("\\\\n", "\\n"), previewPatterns);
      if (!symbols.get(i + 1).equals(got)) { bad++; System.out.println("SYMBOL wrong " + i / 2 + " " + got); }
      else System.out.println("SYMBOL ok " + i / 2);
    }
    System.exit(bad == 0 ? 0 : 1);
  }

  static boolean has(Map<String, Pattern> p, String name, String text) {
    return p.get(name).matcher(text).find();
  }

  // InstantAlert.read(): what readCode leaves silent goes to readSymbol, whose
  // checks these are, in its order.
  static String shown(String body, Map<String, Pattern> p) {
    String code = previewFigure(body, p);
    if (!code.equals("(none)")) return code.substring(0, code.lastIndexOf(':')).replace(':', ' ');
    if (has(p, "UNSAFE_TRANSACTION_RE", body)) return "(none)";
    String text = has(p, "PURCHASE_PREFIX_RE", body) ? p.get("PROMO_FOOTER_RE").matcher(body).replaceAll("") : body;
    if (has(p, "REFUSE_RE", text)) return "(none)";
    String plain = p.get("SPACES_RE").matcher(p.get("DIRECTION_MARK_RE").matcher(text).replaceAll("")).replaceAll(" ");
    Matcher amount = p.get("SYMBOL_AMOUNT_RE").matcher(plain);
    if (!amount.find()) return "(none)";
    String figure = amount.group(2) != null ? amount.group(2) : amount.group(3);
    if (figure == null || !figure.matches(".*[1-9].*")) return "(none)";
    String before = plain.substring(0, amount.start());
    if (has(p, "UNSAFE_AMOUNT_PREFIX_RE", before) || has(p, "AMOUNT_RE", before) || plain.contains("¤")) return "(none)";
    String said = before + "¤" + plain.substring(amount.end());
    boolean debit = has(p, "SYMBOL_DEBIT_RE", said) || has(p, "SYMBOL_DEBIT_EU_RE", said);
    boolean credit = has(p, "SYMBOL_CREDIT_RE", said);
    if (credit == debit || has(p, "SYMBOL_REFUSE_RE", said) || has(p, debit ? "CREDIT_RE" : "DEBIT_RE", plain)) return "(none)";
    return amount.group();
  }

  // The banner's amount-selection control flow on Android's actual engine.
  // Merchant/card formatting is covered by the shared JS and native fixtures.
  static String previewFigure(String body, Map<String, Pattern> p) {
    if (p.get("UNSAFE_TRANSACTION_RE").matcher(body).find()) return "(none)";
    String text = p.get("PURCHASE_PREFIX_RE").matcher(body).find()
      ? p.get("PROMO_FOOTER_RE").matcher(body).replaceAll("") : body;
    if (p.get("REFUSE_RE").matcher(text).find()) return "(none)";
    boolean credit = p.get("CREDIT_RE").matcher(text).find();
    boolean debit = p.get("DEBIT_RE").matcher(text).find();
    if (credit == debit) return "(none)";
    Matcher amount = p.get("AMOUNT_RE").matcher(text);
    if (!amount.find()) return "(none)";
    if (p.get("UNSAFE_AMOUNT_PREFIX_RE").matcher(text.substring(0, amount.start())).find()) return "(none)";
    String code = amount.group(1) != null ? amount.group(1) : amount.group(4);
    String figure = amount.group(2) != null ? amount.group(2) : amount.group(3);
    if (figure.matches(".*[·*Xx].*") || !figure.matches(".*[0-9].*")) return "(none)";
    return code.toUpperCase(Locale.ROOT) + ":" + figure + ":" + credit;
  }
}
`;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wafra-kt-'));
fs.writeFileSync(path.join(dir, 'WafraRegexCheck.java'), src, 'utf8');
// Two lines each: the text and the amount shown. A file, because this many
// texts would not fit inside one Java method.
const SYMBOL_TEXTS = require('./fixtures/instant-alert-symbols.cjs').texts();
fs.writeFileSync(path.join(dir, 'symbols.txt'),
  SYMBOL_TEXTS.map(([body, want]) => `${body.replace(/\n/g, '\\n')}\n${want ?? '(none)'}`).join('\n'), 'utf8');

let out = '';
let compiled = false;
try {
  execFileSync('javac', ['-encoding', 'UTF-8', 'WafraRegexCheck.java'], { cwd: dir, stdio: 'pipe' });
  compiled = true;
  out = execFileSync('java', ['-Dfile.encoding=UTF-8', 'WafraRegexCheck', 'symbols.txt'], {
    cwd: dir,
    encoding: 'utf8',
  });
} catch (e) {
  out = `${e.stdout ?? ''}${e.stderr ?? ''}`;
}

ok('the generated check compiles', compiled, out.slice(0, 400));

for (const [name] of PATTERNS) {
  ok(`${name} compiles as a Java regex`, out.includes(`COMPILES ${name}`),
    out.split('\n').find((l) => l.startsWith(`BROKEN ${name}`)));
}

for (const [, want] of AMOUNT_CASES) {
  ok(`Java reads the amount as ${want}`, out.includes(`AMOUNT ok ${want}`),
    out.split('\n').filter((l) => l.startsWith('WRONG')));
}

for (const [index, [body]] of require('./fixtures/instant-alert-preview-safety.cjs').entries()) {
  ok(`Java preview amount is grounded: ${body}`,
    out.includes(`PREVIEW ok ${index}\n`),
    out.split('\n').find((line) => line.startsWith(`PREVIEW wrong ${index} `)));
}

for (const [index, [body, want]] of SYMBOL_TEXTS.entries()) {
  ok(`Java ${want === null ? 'stays silent on' : `reads ${want} in`}: ${body.replace(/\n/g, ' ⏎ ').slice(0, 90)}`,
    out.includes(`SYMBOL ok ${index}\n`),
    out.split('\n').find((line) => line.startsWith(`SYMBOL wrong ${index} `)));
}

ok('the native money gate admits every spelling in the table',
  MONEY_ADMIT.every((_, index) => out.includes(`MONEY admitted ${index}\n`)),
  out.split('\n').filter((line) => line.startsWith('MONEY not admitted')).map((line) => MONEY_ADMIT[Number(line.split(' ').pop())]));
ok('the native money gate refuses text that only looks like money',
  MONEY_REJECT.every((_, index) => out.includes(`MONEY rejected ${index}\n`)),
  out.split('\n').filter((line) => line.startsWith('MONEY wrongly')).map((line) => MONEY_REJECT[Number(line.split(' ').pop())]));
ok('the native money gate knows every ISO 4217 code, before, after and glued to the figure',
  !out.includes('MONEY ISO'), out.split('\n').filter((line) => line.startsWith('MONEY ISO')).slice(0, 6));

for (let index = 0; index < CLOCK_CASES.length; index++) {
  const [body, want] = CLOCK_CASES[index];
  ok(`Java repost clock ${want ? 'accepts' : 'refuses'}: ${body.slice(-28)}`,
    out.includes(`CLOCK ok ${index}`),
    out.split('\n').filter((line) => line.startsWith(`CLOCK wrong ${index} `)));
}

// The SMS carrier-duplicate fold (auto-import.ts) decides whether to DISCARD
// an identical SMS on the same clock the notification re-post guard uses. If
// the two drifted, one channel would fold a same-minute double charge the
// other keeps. Same source, same flags, same verdict on every clock case.
{
  const kotlin = PATTERNS.find(([n]) => n === 'CLOCK_RE')[1];
  const { CARRIER_DUPLICATE_DATETIME_RE } = require('./build/auto-import.js');
  ok('SMS carrier-duplicate clock is byte-identical to the notification re-post clock',
    CARRIER_DUPLICATE_DATETIME_RE.source === kotlin && CARRIER_DUPLICATE_DATETIME_RE.flags === '',
    { kotlin, js: CARRIER_DUPLICATE_DATETIME_RE.source, flags: CARRIER_DUPLICATE_DATETIME_RE.flags });
  const disagreements = CLOCK_CASES.filter(([body, want]) =>
    CARRIER_DUPLICATE_DATETIME_RE.test(body) !== want);
  ok('SMS carrier-duplicate clock gives the JVM verdict on every clock case',
    disagreements.length === 0, disagreements);
  // The ledger's own event identity (dedupe.ts) reads the same clock, so a
  // notification the native guard treats as clockless never gets a JS
  // identity either, and vice versa.
  const { CAPTURE_EVENT_CLOCK_RE } = require('./build/dedupe.js');
  ok('ledger event-identity clock is byte-identical to the notification re-post clock',
    CAPTURE_EVENT_CLOCK_RE.source === kotlin && CAPTURE_EVENT_CLOCK_RE.flags === '',
    { kotlin, js: CAPTURE_EVENT_CLOCK_RE.source, flags: CAPTURE_EVENT_CLOCK_RE.flags });
}

for (let index = 0; index < CREDENTIAL_CASES.length; index++) {
  ok(`Java credential gate handles case ${index + 1}`,
    out.includes(`CREDENTIAL ok ${index}`),
    out.split('\n').filter((line) => line.startsWith('CREDENTIAL wrong')));
}

fs.rmSync(dir, { recursive: true, force: true });

/* ── the pure notification policies, compiled by kotlinc when present ── */
//
// NotificationTextSurfaces is deliberately free of Android types so its
// DECISIONS — which conversation entry is the posting — run here as real
// Kotlin, not as a restatement. kotlinc is not part of the usual toolchain, so
// this section is skipped (loudly) without it; set KOTLINC to its path.
function findKotlinc() {
  for (const candidate of [process.env.KOTLINC, 'kotlinc'].filter(Boolean)) {
    try {
      execFileSync(candidate, ['-version'], { stdio: 'ignore' });
      return candidate;
    } catch {
      // try the next
    }
  }
  return null;
}
const kotlinc = findKotlinc();
if (!kotlinc) {
  console.log('— no kotlinc (set KOTLINC); pure notification policies not executed as Kotlin');
} else {
  const kdir = fs.mkdtempSync(path.join(os.tmpdir(), 'wafra-ktc-'));
  const cases = [
    // [expression, expected printed value]
    // History entries: the newest by its own timestamp; without one, never
    // guess — only a single amount-bearing entry is used.
    [`NotificationTextSurfaces.newest(listOf("old AED 900.00", "new AED 5.00"), emptyList(), amt)`, 'null'],
    [`NotificationTextSurfaces.newest(listOf("Your statement is ready", "new AED 5.00"), emptyList(), amt)`, 'new AED 5.00'],
    [`NotificationTextSurfaces.newest(listOf("line AED 1.00"), listOf(NotificationTextSurfaces.Message(200L, "newest AED 5.00"), NotificationTextSurfaces.Message(100L, "older and much longer AED 900.00")), amt)`, 'newest AED 5.00'],
    [`NotificationTextSurfaces.newest(emptyList(), listOf(NotificationTextSurfaces.Message(100L, "first AED 1.00"), NotificationTextSurfaces.Message(100L, "second AED 2.00")), amt)`, 'null'],
    [`NotificationTextSurfaces.newest(emptyList(), listOf(NotificationTextSurfaces.Message(100L, "hello"), NotificationTextSurfaces.Message(100L, "second AED 2.00")), amt)`, 'second AED 2.00'],
    [`NotificationTextSurfaces.newest(emptyList(), listOf(NotificationTextSurfaces.Message(0L, "a AED 1.00"), NotificationTextSurfaces.Message(0L, "b AED 2.00")), amt)`, 'null'],
    [`NotificationTextSurfaces.newest(emptyList(), emptyList(), amt)`, 'null'],
    // A group summary is redundant only while one of its children is visible.
    [`NotificationTextSurfaces.summaryHasVisibleChild("s", "g", listOf(NotificationTextSurfaces.Member("s", "g", true), NotificationTextSurfaces.Member("c", "g", false)))`, 'true'],
    [`NotificationTextSurfaces.summaryHasVisibleChild("s", "g", listOf(NotificationTextSurfaces.Member("s", "g", true)))`, 'false'],
    [`NotificationTextSurfaces.summaryHasVisibleChild("s", "g", listOf(NotificationTextSurfaces.Member("s", "g", true), NotificationTextSurfaces.Member("c", "other", false), NotificationTextSurfaces.Member("t", "g", true)))`, 'false'],
    [`NotificationTextSurfaces.summaryHasVisibleChild("s", null, listOf(NotificationTextSurfaces.Member("c", null, false)))`, 'false'],
    // The re-post identity (NotificationRepostIdentity): an owner's ADCB app
    // posted this alert three times and a byte-exact digest let a copy with
    // another title/text surface through. Owner-consented, already masked.
    [`same("ADCBAlert", ADCB, "ADCB", ADCB)`, 'true'],
    [`same("ADCBAlert", ADCB, "ADCBAlert", "  " + ADCB.replace(" was used", "\\n was  used") + " ")`, 'true'],
    [`same("ADCBAlert", ADCB, "ADCBAlert", ADCB.replace("AED290.00", "AED\\u00A0290.00").replace("Credit", "\\u200BCredit"))`, 'true'],
    [`same("ADCBAlert", ADCB, "ADCBAlert", "ADCBAlert: " + ADCB)`, 'true'],
    [`same("ADCBAlert", ADCB, "ADCBAlert", ADCB.uppercase())`, 'true'],
    // A copy cut off before the limit still states the same charge.
    [`same("ADCBAlert", ADCB, "ADCBAlert", ADCB.substringBefore(". Available"))`, 'true'],
    // Two genuine charges: another second, or a same-second repeat whose
    // limit moved, never collide.
    [`same("ADCBAlert", ADCB, "ADCBAlert", ADCB.replace("17:38:39", "17:39:02"))`, 'false'],
    [`same("ADCBAlert", ADCB, "ADCBAlert", ADCB.replace("58823.09", "58533.09"))`, 'false'],
    [`same("ADCBAlert", ADCB, "ADCBAlert", ADCB.replace("AED290.00", "AED29.00"))`, 'false'],
    [`same("ADCBAlert", ADCB, "ADCBAlert", ADCB.replace("XX2518", "XX2519"))`, 'false'],
    [`same("ADCBAlert", ADCB, "ADCBAlert", "Reversal: " + ADCB)`, 'false'],
    [`NotificationRepostIdentity.of("p", "a", ADCB) == NotificationRepostIdentity.of("q", "a", ADCB)`, 'false'],
    // Financial facts alone are insufficient: retain merchant and movement words.
    [`same("ADCBAlert", ADCB, "ADCBAlert", ADCB.replace("SOUTHERN FRIED CHICK", "TEST COFFEE HOUSE"))`, 'false'],
    [`same("ADCBAlert", ADCB.substringBefore(". Available"), "ADCBAlert", ADCB.substringBefore(". Available").replace("SOUTHERN FRIED CHICK", "TEST COFFEE HOUSE"))`, 'false'],
    [`same("ADCBAlert", ADCB, "ADCBAlert", ADCB.replace("was used for", "was credited with"))`, 'false'],
    [`same("Merchant A", ADCB, "Merchant B", ADCB)`, 'false'],
    [`NotificationRepostIdentity.of("com.adcb.nexgen", "ADCBAlert", ADCB.replace("XX2518", "card"))`, 'null'],
    // Shared batch timestamps and multiple clocks do not identify one purchase.
    [`NotificationRepostIdentity.of("p", "ADCBAlert", ADCB.replace("17:38:39", "00:00:00"))`, 'null'],
    [`NotificationRepostIdentity.of("p", "ADCBAlert", ADCB.replace("17:38:39", "23:59:59"))`, 'null'],
    [`NotificationRepostIdentity.of("p", "ADCBAlert", ADCB + " Processed 25/09/2026 18:02:11")`, 'null'],
    [`NotificationRepostIdentity.of("p", "ADCBAlert", ADCB.replace("17:38:39", "05:38:39 PM"))`, 'null'],
    // No clock with seconds, no identity: two same-minute charges both stand.
    [`NotificationRepostIdentity.of("p", "ADCBAlert", ADCB.replace("17:38:39", "17:38"))`, 'null'],
    [`NotificationRepostIdentity.of("p", "ADCBAlert", "Purchase on card XX2518 of AED 10.00 on 1-9-26 7:10:20")?.core?.contains("1/9/2026 7:10:20")`, 'true'],
  ];
  fs.writeFileSync(path.join(kdir, 'Check.kt'), `package expo.modules.notificationreader
const val ADCB = "Credit Card XX2518 was used for AED290.00 on 25/09/2026 17:38:39 at SOUTHERN FRIED CHICK, Sharjah-AE. Available limit AED58823.09"
fun same(titleA: String, textA: String, titleB: String, textB: String): Boolean {
  val a = NotificationRepostIdentity.of("com.adcb.nexgen", titleA, textA) ?: return false
  val b = NotificationRepostIdentity.of("com.adcb.nexgen", titleB, textB) ?: return false
  return NotificationRepostIdentity.samePosting(a.core, a.extra, b.core, b.extra)
}
fun main() {
  val amt: (String) -> Boolean = { it.contains("AED") }
${cases.map(([expr], index) => `  println("CASE ${index} " + (${expr}).toString())`).join('\n')}
}
`, 'utf8');
  let kout = '';
  let kcompiled = false;
  try {
    execFileSync(kotlinc, [
      path.join(__dirname, '../../modules/notification-reader/android/src/main/java/expo/modules/notificationreader/NotificationTextSurfaces.kt'),
      path.join(__dirname, '../../modules/notification-reader/android/src/main/java/expo/modules/notificationreader/NotificationRepostIdentity.kt'),
      path.join(kdir, 'Check.kt'),
      '-include-runtime', '-d', path.join(kdir, 'check.jar'),
    ], { cwd: kdir, stdio: 'pipe' });
    kcompiled = true;
    kout = execFileSync('java', ['-Dfile.encoding=UTF-8', '-cp', path.join(kdir, 'check.jar'),
      'expo.modules.notificationreader.CheckKt'], { cwd: kdir, encoding: 'utf8' });
  } catch (e) {
    kout = `${e.stdout ?? ''}${e.stderr ?? ''}`;
  }
  ok('the pure notification policies compile as Kotlin', kcompiled, kout.slice(0, 400));
  cases.forEach(([expr, want], index) => {
    const line = kout.split('\n').find((l) => l.startsWith(`CASE ${index} `));
    ok(`Kotlin: ${expr.slice(0, 70)} → ${want}`, line === `CASE ${index} ${want}`, line);
  });
  fs.rmSync(kdir, { recursive: true, force: true });

  // The real NotificationCaptureStore, run against small Android/org.json
  // stubs and an in-memory "AndroidKeyStore" JCA provider, so the re-post
  // guard's append()/admissionBlockReason() decisions — not a restatement of
  // them — are exercised here. See kotlin-harness/notification-store.
  const sdir = fs.mkdtempSync(path.join(os.tmpdir(), 'wafra-kts-'));
  const nr = path.join(__dirname, '../../modules/notification-reader/android/src/main/java/expo/modules/notificationreader');
  const harness = path.join(__dirname, 'kotlin-harness/notification-store');
  let sout = '';
  let scompiled = false;
  try {
    execFileSync(kotlinc, [
      ...fs.readdirSync(harness).filter((f) => f.endsWith('.kt')).map((f) => path.join(harness, f)),
      ...['NotificationCaptureStore.kt', 'NotificationRepostIdentity.kt', 'NotificationCapturePolicy.kt', 'ComplimentaryClock.kt',
        'SensitiveNotificationFilter.kt'].map((f) => path.join(nr, f)),
      '-include-runtime', '-d', path.join(sdir, 'store.jar'),
    ], { cwd: sdir, stdio: 'pipe' });
    scompiled = true;
    sout = execFileSync('java', ['-Dfile.encoding=UTF-8', '-cp', path.join(sdir, 'store.jar'),
      'expo.modules.notificationreader.NotificationCaptureStoreCheckKt'],
    { cwd: sdir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    sout = `${e.stdout ?? ''}${e.stderr ?? ''}`;
  }
  ok('NotificationCaptureStore compiles and runs against the off-device stubs', scompiled, sout.slice(-600));
  const storeLines = sout.split('\n').filter((line) => /^(ok|FAIL) /.test(line));
  ok('the store harness ran every case', storeLines.length >= 17 && sout.includes('STORE ALL OK'), storeLines);
  for (const line of storeLines) ok(`Kotlin store: ${line.replace(/^(ok|FAIL)\s+/, '')}`, line.startsWith('ok '));
  fs.rmSync(sdir, { recursive: true, force: true });
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
