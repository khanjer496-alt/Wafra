'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const markets = load('@/lib/markets');
const country = load('@/lib/country');
const { parseSms, nonPostingReason } = load('@/lib/sms-parser');
const { createLaunchAlertSession } = load('@/lib/launch-alert-parser');
const { parseHistoricalMessageRecords } = load('@/lib/historical-import');
const { isNotAutoPostableMoney } = load('@/lib/best-effort-autopost');
const at = Date.parse('2026-11-05T10:00:00Z');
const resources = path.resolve(__dirname, '../../../modules/wafra-live-capture/ios/Resources');
const meta = JSON.parse(fs.readFileSync(path.join(resources, 'WafraBackgroundParser.meta.json')));
const sandbox = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(resources, 'WafraBackgroundParser.js'), 'utf8'), sandbox);
const prefix = 'Your card ending 1354 was used for AED 37.00 at CARREFOUR.';
const footers = ['Do not share your verification code.', 'Do not share your verification code with anyone.',
  'Please do not disclose your security code.', 'Keep your one-time code confidential.',
  'Never share your OTP.', 'Do not share the code with anyone, including bank staff.'];

function session() {
  country.setActiveCountry('AE');
  markets.setActiveMarket('AE');
  markets.setLedgerCurrency('AED', 2);
  return createLaunchAlertSession({ overrides: {}, activeMarket: 'AE', pinnedCurrency: 'AED',
    bestEffort: { enabled: true, country: 'AE' } });
}
function native(body, sender) {
  return JSON.parse(sandbox.wafraNativeAlertParse(JSON.stringify({ v: 1, body, sender, observedAt: at,
    context: { v: 1, country: 'AE', parserMarket: 'AE', ledgerMoney: { currency: 'AED', exponent: 2 },
      sourceHash: meta.sourceHash } })));
}
function purchase(parsed) {
  assert.equal(parsed?.kind, 'transaction');
  assert.equal(parsed.type, 'expense');
  assert.equal(parsed.amountFils, 3700);
  assert.equal(parsed.currency, 'AED');
  assert.equal(parsed.card?.last4, '1354');
}

for (const footer of footers) for (const balance of ['', ' Avl Bal AED 5,000.00.']) {
  for (const sender of ['ENBD', '']) for (const spaced of [false, true]) {
    test(`QA-029 posted warning footer: ${footer}/${!!balance}/${sender || 'blank'}/${spaced}`, () => {
      const body = `${prefix}${balance} ${footer}`.replace(/ /g, spaced ? '  ' : ' ');
      const reader = session();
      purchase(parseSms(body, {}, { sender, observedAt: at }));
      assert.equal(nonPostingReason(body), null);
      assert.equal(isNotAutoPostableMoney(body), false);
      purchase(reader.parse(body, sender, reader.inspect(body, sender), undefined, at));
      const history = parseHistoricalMessageRecords([JSON.stringify({ v: 1, id: '6'.repeat(64), text: body,
        sender, receivedAt: new Date(at).toISOString() })], {}, new Date(at), new Set(), reader);
      assert.equal(history.parsed.length, 1);
      purchase(history.parsed[0]);
      assert.equal(history.reviewCandidates.length, 0);
      const preview = native(body, sender);
      assert.equal(preview.route, 'parsed');
      assert.equal(preview.notification.style, 'movement');
      assert.deepEqual(preview.notification.amount, { currency: 'AED', minorUnits: '3700', exponent: 2 });
    });
  }
}
for (const footer of footers) for (const sender of ['ENBD', '']) {
  test(`QA-029 warning plus a separate reference stays posted: ${footer}/${sender || 'blank'}`, () => {
    const reader = session(), body = `${prefix} ${footer} Ref: 123456.`;
    purchase(reader.parse(body, sender, reader.inspect(body, sender), undefined, at));
  });
  test(`QA-029 warning without money cannot create a posting: ${footer}/${sender || 'blank'}`, () => {
    const reader = session();
    assert.equal(parseSms(footer, {}, { sender, observedAt: at }), null);
    assert.equal(reader.parse(footer, sender, reader.inspect(footer, sender), undefined, at), null);
    assert.equal(native(footer, sender).route, 'ignore');
  });
}
for (const body of [
  'Your verification code 482913 for purchase of AED 37.00 at CARREFOUR. Do not share your verification code.',
  `${prefix} Do not share your verification code. Use code 482913 to proceed with your AED 37.00 purchase.`,
  `${prefix} Do not share your verification code 482913.`,
  `${prefix} Keep your one-time code 482913 confidential.`,
  `${prefix} Do not share your security code; enter code 482913 to confirm your purchase.`,
  `${prefix} Never share your OTP. Confirm AED 37.00 purchase with code 482913.`,
]) for (const sender of ['ENBD', '']) {
  test(`QA-029 an actual challenge survives warning masking: ${body}/${sender || 'blank'}`, () => {
    const reader = session();
    assert.equal(parseSms(body, {}, { sender, observedAt: at }), null);
    assert.equal(nonPostingReason(body), 'security-challenge');
    assert.equal(reader.parse(body, sender, reader.inspect(body, sender), undefined, at), null);
    assert.equal(native(body, sender).route, 'ignore');
  });
}

const { hasLocalizedVerificationCode } = load('@/lib/principal-posting-guards');
const { inspectUniversalBankEvent } = load('@/lib/universal-parser');
const { inspectSourceFreeRefusedAlert } = load('@/lib/auto-import');

for (const challenge of [
  'Your OTP for purchase of AED 37.00 at NOON.COM is १२३४५६.', 'Use code 123 456 to proceed.',
  'ＯＴＰ：１２３４５６.', 'Your OTP is ＃１２３４５６.', 'O\u200bTP: 12\u200f3456.',
  'Your OTP is 123 456.', 'OTP: 98-76-54.', '１２３４５６ is your OTP.',
  'رمز التحقق الخاص بك ١٢٣٤٥٦', 'رمز المرور لمرة واحدة ١٢٣٤٥٦', 'رمز التأكيد الخاص بك هو ١٢٣ ٤٥٦',
  'كلمة المرور لمرة واحدة الخاصة بك هي ١٢٣٤٥٦', 'رَمْز التحقـق الخاص بك: ١٢٣٤٥٦',
  'Ваш код: 123456', '銀行の認証番号：１２３４５６',
  'رمز التحقق هو ١٢٣‑٤٥٦.', 'ओटीपी: १२३४५६.', 'ওটিপি: ১২৩৪৫৬.',
  'Votre code de vérification est 123 456.', 'Código de verificación: 123456.',
  'Ihre mobileTAN lautet １２３４５６.', 'รหัสยืนยัน: ๑๒๓๔๕๖.',
  '您的验证码是123456。', '認証コード：１２３４５６。', '인증번호 123456.',
  'کد تأیید: ۱۲۳۴۵۶.',
]) test(`localized verification code blocks a separate purchase quote: ${challenge}`, () => {
  const reader = session();
  for (const body of [`${challenge}\n${prefix}`, `${prefix} ${challenge}`]) {
    assert.equal(nonPostingReason(body), 'security-challenge');
    assert.equal(parseSms(body, {}, { sender: 'ENBD', observedAt: at }), null);
    assert.equal(inspectUniversalBankEvent(body).decision, 'ignore');
    assert.equal(reader.parse(body, 'ENBD', reader.inspect(body, 'ENBD'), undefined, at), null);
    assert.equal(native(body, 'ENBD').route, 'ignore');
    const history = parseHistoricalMessageRecords([JSON.stringify({ v: 1, id: '8'.repeat(64), text: body,
      receivedAt: new Date(at).toISOString() })], {}, new Date(at), new Set(), reader);
    assert.equal(history.parsed.length, 0);
    assert.equal(history.reviewCandidates.length, 0);
    const push = inspectSourceFreeRefusedAlert({ source: body, sender: 'ENBD', observedAt: at, channel: 'push', session: reader });
    assert.equal(push.reason, 'security-challenge');
  }
});

test('a code after a signed receipt or native card charge cannot be offered in Review or announced', () => {
  const { inspectGenericBankEventForReview } = load('@/lib/launch-alert-parser');
  const reader = session();
  const charge = 'Your card ending 1234 was charged AED 12.50 at MARINA.';
  const receipt = 'VISA ••4588 | -EUR 25.10 | CAFE';
  assert.equal(reader.parse(charge, 'ENBD', reader.inspect(charge, 'ENBD'), undefined, at)?.amountFils, 1250);
  for (const label of ['رمز التحقق الخاص بك ١٢٣٤٥٦', 'رمز المرور لمرة واحدة ١٢٣٤٥٦', 'Ваш код: 123456', '銀行の認証番号：１２３４５６']) {
    assert.equal(native(`${charge}\n${label}`, 'ENBD').route, 'ignore');
    assert.equal(inspectGenericBankEventForReview(`${receipt}\n${label}`), null);
  }
});

test('localized verification prompts cannot post through an unverified international format', () => {
  country.setActiveCountry('IN');
  markets.setActiveMarket('ZZ');
  markets.setLedgerCurrency('INR', 2);
  const reader = createLaunchAlertSession({ overrides: {}, activeMarket: 'ZZ', pinnedCurrency: 'INR',
    bestEffort: { enabled: true, country: 'IN' } });
  const parse = body => reader.parseUnproven(body, 'VM-HDFCBK', reader.inspect(body, 'VM-HDFCBK'), at);
  const receipt = 'A/C X1234 debited by INR 450.00 trf to ZOMATO.';
  assert.equal(parse(receipt)?.amountFils, 45000);
  for (const label of ['ＯＴＰ：１２３４５６.', 'รหัสยืนยัน: 123456.', 'mobileTAN １２３４５６.', 'کد تأیید: 123456.']) {
    assert.equal(parse(`${label} ${receipt}`), null);
  }
});

test('a reminder, receipt reference, amount, date or long identifier is not a quoted verification code', () => {
  for (const text of [
    'Never share your OTP. Ref: 123 456.', 'Approval code: 123456.', 'Auth code: 123456.', 'Use code 123 456 to get 10% off.',
    'ＯＴＰ：①②③④⑤⑥', 'MobileTAN: 1234.50', 'MobileTAN: 1234,50', 'MobileTAN: 2026-11-05', 'mobileTAN: 123456789',
    'رمز العملية الخاص بك ١٢٣٤٥٦', 'لا تشارك رمز التحقق الخاص بك. المرجع ١٢٣٤٥٦', 'Ваш код операции: 123456',
    'Verification code: １２３４．５０', 'رمز التحقق: ١٢٣٤٫٥٠',
  ]) assert.equal(hasLocalizedVerificationCode(text), false, text);
});

test('a final status in ordinary or full-width letters vetoes a charge without changing the money span', () => {
  const parser = session();
  for (const verdict of ['NEVER CHARGED', 'ＮＥＶＥＲ ＣＨＡＲＧＥＤ', 'ＤＥＣＬＩＮＥＤ', 'ＰＥＮＤＩＮＧ']) {
    for (const money of ['12.50', '１２．５０']) {
      const body = 'Your card ending 1234 was charged AED ' + money + ' at MARINA.\n' + verdict;
      assert.equal(parseSms(body, {}, { sender: 'ENBD' }), null);
      assert.equal(parser.parse(body, 'ENBD'), null);
      assert.equal(native(body, 'ENBD').route, 'ignore');
    }
  }
  purchase(parser.parse(prefix + '\nYour monthly fee was never charged.', 'ENBD'));
});

test('a code-shaped seller token does not hide an instruction or a separate verification code', () => {
  const reader = session();
  const atMerchant = 'Purchase of AED 37.00 with Debit Card ending 1354 at ';
  for (const seller of ['OTP58213 MARKET', 'USE OTP958342 STORE']) {
    const receipt = atMerchant + seller + '. Never disclose your PIN.';
    purchase(reader.parse(receipt, 'ENBD', reader.inspect(receipt, 'ENBD'), undefined, at));
    assert.equal(native(receipt, 'ENBD').route, 'parsed');
    for (const challenge of ['OTP223344.', 'رمز التحقق ١٢٣٤٥٦', 'Votre code de vérification est 123 456.']) {
      const body = receipt + ' ' + challenge;
      assert.equal(nonPostingReason(body), 'security-challenge');
      assert.equal(native(body, 'ENBD').route, 'ignore');
    }
  }
  for (const field of ['USE OTP958342 to verify.', 'OTP958342 valid for 2 minutes.', 'OTP958342 FOR STORE.',
    'LOCAL CAFE requires OTP958342.', 'OTP958342\nMARKET.', 'OTP 958342 STORE.']) {
    assert.equal(hasLocalizedVerificationCode(atMerchant + field), true, field);
  }
});
