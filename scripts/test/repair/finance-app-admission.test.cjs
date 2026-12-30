'use strict';
/**
 * The Android phone filter, compiled and run: an app that is a bank, a card or a wallet by its own
 * name hands over its alerts whatever language they are in, and every other app stays behind the
 * old money and finance-word gates. The name rule exists twice (Kotlin admits, JavaScript trusts),
 * so both run here on the same names. JavaScript is the stricter one: "Lipa Cash" is handed over,
 * and waits in Review until the person has confirmed one of its alerts.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { ensureKotlinc, compilerEnv } = require('../kotlin-compiler.cjs');
const { financeAppSender, financeName, isFinanceAppName, isFinanceTitle, tellsOfPayment, WALLET_TAP_APPS } = require('../build/finance-app-identity.js');
const { getActiveCountry, setActiveCountry } = require('../build/country.js');

const root = path.resolve(__dirname, '../../..');
const reader = path.join(root, 'modules/notification-reader/android/src/main/java/expo/modules/notificationreader');
const sms = path.join(root, 'modules/sms-reader/android/src/main/java/expo/modules/smsreader');

const HOLD_MONEY = [
  'ENBD X', 'ADCB', 'FAB Mobile', 'Al Rajhi Bank', 'الإنماء', 'مصرف الراجحي', 'بنك مسقط', 'NBK Mobile', 'Boubyan', 'QIB Mobile', 'محفظة Google', 'stc pay', 'barq',
  'Kuda', 'Moniepoint', 'OPay', 'KCB Mobile', 'telebirr', 'WAAFI', 'Capitec Bank', 'M-PESA', 'MTN MoMo', 'Orange Money', 'Wave', 'Masrvi', 'BaridiMob',
  'Chase', 'Chase Mobile', 'Bank of America Mobile Banking', 'Wells Fargo Mobile', 'Citi Mobile®', 'Capital One Mobile', 'Venmo', 'Cash App', 'PayPal', 'Zelle', 'Chime – Mobile Banking', 'RBC Mobile', 'TD Canada', 'Tangerine',
  'Nubank', 'Nu', 'Itaú', 'Bradesco', 'Mercado Pago', 'Ualá', 'Naranja X', 'BBVA México', 'Nequi', 'DaviPlata', 'Yape', 'Banco Pichincha', 'Bancolombia Personas', 'Yappy',
  'Monzo', 'Starling Bank', 'Revolut', 'Wise', 'N26 — The Mobile Bank', 'Sparkasse Ihre mobile Filiale', 'comdirect', 'DKB', 'Trade Republic', 'BNP Paribas Mes Comptes', 'Crédit Agricole Ma Banque', 'Lydia', 'bunq', 'Rabo Bankieren', 'ING Bankieren', 'KBC Mobile', 'Intesa Sanpaolo Mobile', 'Satispay', 'BBVA España', 'CaixaBankNow', 'imagin', 'MB WAY',
  'Swish betalningar', 'Swedbank private', 'Nordea Mobile', 'Vipps', 'DNB', 'MobilePay', 'Lunar', 'S-mobiili', 'IKO', 'mBank PL', 'VeloBank', 'Česká spořitelna - George', 'Tatra banka', 'OTP SmartBank', 'BT Pay', 'myPiraeus', 'NLB Klik',
  'Приват24', 'monobank — банк у телефоні', 'Сбербанк Онлайн', 'Альфа-Банк', 'ВТБ Онлайн', 'Kaspi.kz', 'Halyk Bank', 'Payme', 'Click', 'Ziraat Mobil', 'Garanti BBVA', 'Papara', 'Akbank',
  'ბანკის აპი', 'TBC Bank', 'Ameriabank', 'HDFC Bank MobileBanking', 'PhonePe', 'Paytm', 'BHIM', 'Google Pay', 'JazzCash', 'easypaisa', 'bKash', 'Nagad', 'eSewa', 'FriMi',
  'KBank', 'K PLUS', 'SCB EASY', 'Krungthai NEXT', 'Vietcombank', 'MoMo', 'ZaloPay', 'BCA mobile', "Livin' by Mandiri", 'GoPay', 'OVO', 'DANA', 'GCash', 'Maya', 'DBS digibank', 'UOB TMRW', "Touch 'n Go eWallet", 'MAE by Maybank2u', 'ABA Mobile', 'Wing Bank', 'KBZPay',
  '支付宝', '招商银行', '中国工商银行', 'HSBC HK', '八達通', 'PayPay', '三菱UFJ銀行', '楽天カード', '토스', 'KB스타뱅킹', '신한 SOL뱅크', '카카오뱅크', '카카오페이',
  'CommBank', 'Westpac', 'ANZ Australia', 'Up', 'ASB Mobile Banking', 'Bank Leumi', 'Bit', 'بلو بانک', 'آپ - کیف پول', 'Samsung Wallet', '삼성월렛', 'Google Wallet',
  // A word of a place, a pastime or a trade spoils an app's name, not a bank's.
  'Park National Bank', 'Bridgewater Bank', 'Stillwater Bank', 'Clearwater Credit Union', 'Baldwin Bank', 'Win Bank', 'Revolut Business', 'Wise Business', 'Tide Business', 'Monzo Business', 'PayPal Business', 'Santander Business Banking',
  'ZainCash', 'Airtel Money', 'TrueMoney', 'Flash Money', 'Marcus',
];
/** "Money" and "cash" alone promise little: spending trackers are called that too. Handed over by the phone, not trusted by the app. */
const HOLD_PERHAPS = ['Bokun Money', 'Lipa Cash', 'Zetu Money', 'Kesho Cash', 'Cash'];
const HOLD_NONE = [
  'NerdWallet', 'My Money', '1Money', 'Money Pro', 'Money+', 'Money OK', 'Money Keeper', 'Money Mate', 'AndroMoney', 'ET Money', 'WeMoney', 'MoneyMoney', 'Cash Book', 'Cash Counter', 'Toshl Finance', 'YNAB', 'ParkPay', 'Business Card Holder',
  'WhatsApp', 'Instagram', 'Gmail', 'YouTube', 'Uber', 'Talabat', 'Noon', 'Temu', 'Shopee', 'Grab', 'Careem', 'Spotify', 'Netflix', 'Google Maps', 'Phone', 'Clock',
  'Cash Tycoon', 'Idle Bank Tycoon', 'Bank Robbery Simulator', 'Money Heist', 'Money Run 3D', 'Cash Clicker', 'Card Wars', 'Gift Card', 'Credit Score',
  'Riverbank Cafe', 'Burbank Water', 'Bankstown Sports', 'Banksy', 'Bankrate', 'Rocket Money', 'Monarch Money', 'Money Lover',
  'Power Bank Finder', 'Blood Bank', 'Piggy Bank Goals', 'Question Bank', 'Expense Manager', 'Money Manager Expense & Budget', 'Budget Planner', 'Credit Card Validator Calculator', 'Bank Exam Prep', 'Bank Holiday Calendar',
  'Solitaire Cash', 'Slots Money', 'Earn Money Rewards', 'Business Card Scanner', 'Greeting Cards Maker', 'SIM Card Info', 'Flash Cards', 'Parking Pay', 'Currency Converter', 'Crypto News', 'Up Next Podcasts', 'Click Counter', 'Trust Me Quiz', 'Wave Music', 'Lunar Calendar', 'Bit Learning',
  'Wafra', 'Truecaller', 'Smart-ID', 'itsme', 'S-pushTAN',
];

/** Banks and wallets by names that are a word, a town or a few letters elsewhere: they count where the reader lives, and nowhere else. */
const HOLD_AT_HOME = [
  ['Next', 'GR'], ['Next Mobile', 'GR'], ['Alpha', 'GR'], ['VCB', 'VN'], ['K+', 'TH'], ['Naranja', 'AR'], ['Pago Facil', 'AR'], ['Victoria', 'KE'], ['OK$', 'MM'], ['Hala', 'AE'], ['Alt', 'AE'],
];
/** The same names with something behind them that no bank writes there. */
const HOLD_NOT_AT_HOME = [['Next Shoes', 'GR'], ['Alpha Fitness', 'GR'], ['Victoria Secrets', 'KE'], ['Naranja Delivery', 'AR'], ['Hala Shopping', 'AE'], ['Alt Radio', 'AE']];

const quote = (text) => JSON.stringify(text).replace(/\$/g, '\\$');
const stubs = {
  'Context.kt': `package android.content
open class Context {
  val packageManager = android.content.pm.PackageManager()
  val phone = android.telephony.TelephonyManager()
  fun getSystemService(name: String): Any? = if (name == TELEPHONY_SERVICE) phone else null
  companion object { const val TELEPHONY_SERVICE = "phone" }
}
`,
  'Resources.kt': `package android.content.res
class LocaleList(private val all: List<java.util.Locale>) { fun size() = all.size; operator fun get(index: Int): java.util.Locale = all[index] }
class Configuration { var locales = LocaleList(listOf(java.util.Locale("en", "US"))) }
class Resources { val configuration = Configuration(); companion object { private val shared = Resources(); @JvmStatic fun getSystem() = shared } }
`,
  'TelephonyManager.kt': `package android.telephony
class TelephonyManager { var simCountryIso: String? = ""; var networkCountryIso: String? = "" }
`,
  'Intent.kt': `package android.content
class Intent(val action: String) { fun setPackage(name: String): Intent = this }
`,
  'PackageManager.kt': `package android.content.pm
class ApplicationInfo(val label: String, @JvmField val flags: Int) { companion object { const val FLAG_SYSTEM = 1 } }
class InstallSourceInfo(val installingPackageName: String?)
class PackageManager {
  data class App(val label: String, val installer: String?, val system: Boolean = false)
  val apps = HashMap<String, App>()
  var labelReads = 0
  private fun app(pkg: String): App = apps[pkg] ?: throw IllegalArgumentException("not installed")
  fun queryBroadcastReceivers(intent: android.content.Intent, flags: Int): List<String> = emptyList()
  fun getInstallSourceInfo(pkg: String) = InstallSourceInfo(app(pkg).installer)
  fun getInstallerPackageName(pkg: String): String? = app(pkg).installer
  fun getApplicationInfo(pkg: String, flags: Int) = app(pkg).let { ApplicationInfo(it.label, if (it.system) ApplicationInfo.FLAG_SYSTEM else 0) }
  fun getApplicationLabel(info: ApplicationInfo): CharSequence { labelReads++; return info.label }
}
`,
  'Build.kt': `package android.os
object Build { object VERSION { var SDK_INT = 35 }; object VERSION_CODES { const val R = 30 } }
`,
  'Telephony.kt': `package android.provider
object Telephony { object Sms { object Intents { const val SMS_DELIVER_ACTION = "android.provider.Telephony.SMS_DELIVER" }; fun getDefaultSmsPackage(context: android.content.Context): String? = null } }
`,
  'BuildConfig.kt': `package expo.modules.notificationreader
object BuildConfig { const val WAFRA_ANDROID_NOTIFICATION_CAPTURE_ENABLED = true }
`,
};
/** [package, label, installer or null, came with the phone, alert, expected class] */
const PLAY = 'com.android.vending';
const ADMISSION = [
  ['an alert in Georgian from a bank', 'ge.bank', 'TBC Bank', PLAY, false, '25.40 ლარი SPAR ••4417', 'financial-candidate'],
  ['an alert with no finance word at all', 'de.n26', 'N26 — The Mobile Bank', PLAY, false, '−12,90 € REWE', 'financial-candidate'],
  ['Arabic digits count as a figure', 'eg.bank', 'بنك مصر', PLAY, false, 'تم خصم ٢٥٠ ج.م', 'financial-candidate'],
  ['a bank alert with no figure', 'de.n26', 'N26 — The Mobile Bank', PLAY, false, 'Your statement is ready', null],
  ['a bank from the Galaxy Store', 'kr.toss', '토스', 'com.sec.android.app.samsungapps', false, '12,000원 결제', 'financial-candidate'],
  ['a bank from RuStore', 'ru.bank', 'Альфа-Банк', 'ru.vk.store', false, 'Покупка 1120р', 'financial-candidate'],
  ['a bank app that came with the phone', 'th.bank', 'K PLUS', null, true, 'ใช้จ่าย 85.00 บ.', 'financial-candidate'],
  ['a side-loaded app with a bank name is asked about', 'x.fake', 'Chase Mobile', null, false, 'You paid $20.00', 'unverified-finance'],
  ['a file manager install is side-loaded too', 'x.fake2', 'Halkbank', 'com.google.android.packageinstaller', false, '250,00 TL', 'unverified-finance'],
  ['Google Wallet in any language', 'com.google.android.apps.walletnfcrel', 'محفظة', PLAY, false, 'Tesco £12.50', 'financial-candidate'],
  ['Samsung Wallet came with the phone', 'com.samsung.android.spay', '삼성월렛', null, true, 'GS25 3,200원', 'financial-candidate'],
  ['a shop app keeps needing a finance word', 'com.shop', 'Noon', PLAY, false, 'AED 20 off today', null],
  ['a shop app with one is a candidate, as before', 'com.shop', 'Noon', PLAY, false, 'Refund of AED 20.00 to your card', 'financial-candidate'],
  ['the same shop app from another store', 'com.shop2', 'Noon', 'com.huawei.appmarket', false, 'Refund of AED 20.00 to your card', null],
  ['a money game is not a bank', 'com.game', 'Solitaire Cash', PLAY, false, 'You won $20.00', null],
  ['a bank only its package id names is handed over', 'com.leumi.wallet', 'Our National', PLAY, false, '₪ 45.90', 'financial-candidate'],
  ['mobilebanking inside a package id', 'ro.brd.mobilebanking', 'YOU', PLAY, false, '45,90 lei', 'financial-candidate'],
  ['a quiz about banks', 'com.quiz.bankexam', 'Bank Exam Prep', PLAY, false, 'Score 45', null],
  ['a battery finder', 'com.tools.powerbank', 'Charge Finder', PLAY, false, '45 % left', null],
  ['a pay slip app', 'com.paylocity.mobile', 'Paylocity', PLAY, false, 'Week 45', null],
  ['chat apps stay out', 'com.whatsapp', 'WhatsApp', PLAY, false, 'paid you AED 20.00', null],
  ['a curated bank needs no store', 'com.adcb.nexgen', 'ADCB', null, false, 'Card used', 'trusted-bank'],
];
/** What a bank's app may say, with a code or a password in it, and what only looks like one. Every notice comes from "N26 — The Mobile Bank". */
const CODES = [
  ['OTP for your transaction of AED 349.00 at AMAZON.AE with card ending 5785 is 582913. Do not share your OTP.', true],
  ['482 913 is your Monzo code', true],
  ['Twój kod logowania: 482913', true],
  ['Kod 583920 za potvrdu plaćanja 45,00 EUR', true],
  ['CSOB: Kod pro potvrzeni platby kartou na DATART.CZ, castka 3 290,00 CZK: 481207. Kod nikomu nesdelujte!', true],
  ['Операция на 1 200.00 RUB, irknet.ru; пароль: 482913. Не сообщайте его никому', true],
  ['Ο κωδικός μιας χρήσης για την αγορά 118,00€ είναι 629417', true],
  ['Код подтверждения 4829. Никому не говорите', true],
  ['رمز التحقق لعملية الدفع بمبلغ 45.000 د.ك هو 274545', true],
  ['【招商银行】您正在使用尾号7702信用卡支付人民币1,299.00元，验证码604182，请于5分钟内填写', true],
  ['세븐일레븐 결제 인증번호 [482913]를 입력해 주세요', true],
  ['รหัสยืนยัน 482913 ใช้ได้ 5 นาที', true],
  ['Ihre pushTAN lautet 482913', true],
  ['Kode OTP 482913 transaksi Rp450.000. JANGAN BERIKAN KE SIAPAPUN', true],
  ['İşlem kodu 123456 MIGROS 250,00 TL harcama', false],
  ['You paid $20.00 at SHELL. Auth code 482913', false],
  ['Transaction from 4417 for MVR348.50 at REDWAVE MEGA MALL was processed. Approval Code:482917.', false],
  ['Pokupka, Summa:531.70 RUR, Inf:BURGER KING, Kod:181879. Dostupno:22780.27 RUR', false],
  ['Код операции 123456 Покупка 500р MAGNIT', false],
  ['Kode bayar 88012345 sebesar Rp150.000 berhasil dibayar', false],
  ['รหัสอ้างอิง 123456 ชำระเงิน 85.00 บาท', false],
  ['رمز العملية 123456 تم خصم 45.00 د.أ لدى كارفور', false],
  ['Never share your OTP or PIN. You paid 4500 KES to NAIVAS', false],
  ['OTP Bank: 4500 HUF card payment at SPAR', false],
  ['Token 4567 8901 2345 6789 1234, 12.5 units, KES 500 paid to KPLC', false],
  ['BPAY payment made $182.40 to AGL SALES (biller code 20396)', false],
  ['You have sent SGD 50.00 via PayNow to TAN 91234567', false],
];
const TEXTS = [
  ['Kenya', 'Dear JOSEPH, Kshs 4,800.00 has been deducted from A/C 01109XXXXX8800', true],
  ['South Africa', 'FNB:-) R850.00 paid to cheq a/c..204417', true],
  ['Zambia', 'Dear Customer, K8,420.00 has been credited to a/c ***5518', true],
  ['Botswana', 'You have received P350.00 from 72***118', true],
  ['Cameroon', 'Your payment of 8500 FCFA to SANTA LUCIA has been completed', true],
  ['Madagascar', 'Vous avez recu 40 000 Ar de la part de RASOA', true],
  ['Mozambique', 'Confirmado. levantaste 1,500.00MT no agente', true],
  ['Russia', 'Оплата 1120р Карта*3307 MAGNIT', true],
  ['Tajikistan', 'Ба ҳисоби шумо маблағи 1 200.00 сомонӣ ворид шуд', true],
  ['Bosnia', 'Isplata na bankomatu 200,00 KM karticom', true],
  ['Thailand', 'จ่ายบิล กฟน. 1,842.50 บ. ใช้ได้ 9,310.22 บ.', true],
  ['Israel', 'חויב חשבונך ב-4,812.36 ש"ח', true],
  ['Iraq', 'تم تحويل 50,000 د.ع الى الرقم 0781', true],
  ['Iran', 'برداشت 7,800,000 ریال از حساب', true],
  ['Kuwait', 'NBK: Purchase of KD 8.750 at THE SULTAN CENTER', true],
  ['Guatemala', 'Consumo por Q.385.50 en LA TORRE', true],
  ['no currency printed', 'Dear UPI user A/C X1234 debited by 250.0 on date 09Oct26', true],
  ['Argentine dollars', 'Consumo con tu tarjeta terminada en 4406 en STEAMGAMES por U$S 15,99', true],
  ['Benin, franc without a space', 'Transfert 10000F a HOUNGBEDJI PAUL Frais: 50F', true],
  ['Chinese runs into the code', '恒生銀行：閣下尾號7730之信用卡於10月11日在惠康超級市場簽賬HKD256.40', true],
  ['Korean account, no currency', '신한10/12 07:11 110-***-728145 출금 184,320 대출이자', true],
  ['Persian account, no currency', 'خرید:1,850,000- حساب:73922 مانده:24,316,905', true],
  ['a masked phone number', 'Missed call from +971 50 ***1234 at 10:30', false],
  ['a temperature', 'Today 31C, tonight 24C, wind 12 km/h', false],
  ['a parcel', 'Your parcel 48213377 arrives today between 10:00 and 12:00', false],
  ['a visit', 'Dr Khan will see you on 12.10.2026 at 10:30, room 5', false],
  ['a reference number', 'Ref ID 12345 for your ticket', false],
  ['a friend', 'See you at 7, bring all 3 bags', false],
];
const kotlin = `package expo.modules.notificationreader
import android.content.Context
import android.content.pm.PackageManager
fun main() {
  var checks = 0
  var failures = 0
  fun expect(label: String, actual: Any?, expected: Any?) {
    checks++
    if (actual != expected) { failures++; println("FAIL " + label + ": " + actual + " instead of " + expected) }
  }
${[...HOLD_MONEY, ...HOLD_PERHAPS, ...HOLD_NONE].map((name) => `  expect(${quote(name)}, FinanceAppNames.holdsMoney(${quote(name)}), ${financeName(name) !== null})`).join('\n')}
${HOLD_AT_HOME.map(([name, country]) => `  expect(${quote(`${name} in ${country}`)}, FinanceAppNames.holdsMoney(${quote(name)}, setOf("US", ${quote(country)})), true)
  expect(${quote(`${name} in Japan`)}, FinanceAppNames.holdsMoney(${quote(name)}, setOf("JP")), false)`).join('\n')}
${HOLD_NOT_AT_HOME.map(([name, country]) => `  expect(${quote(`${name} in ${country}`)}, FinanceAppNames.holdsMoney(${quote(name)}, setOf(${quote(country)})), false)`).join('\n')}
  val context = Context()
${ADMISSION.map(([label, pkg, name, installer, system, body, expected]) => `  context.packageManager.apps[${quote(pkg)}] = PackageManager.App(${quote(name)}, ${installer ? quote(installer) : 'null'}, ${system})
  expect(${quote(label)}, TrustedBankNotificationPackages.sourceClass(context, ${quote(pkg)}, ${quote(body)}), ${expected ? quote(expected) : 'null'})`).join('\n')}
${CODES.map(([body, code]) => `  expect(${quote(`code: ${body.slice(0, 60)}`)}, TrustedBankNotificationPackages.sourceClass(context, "de.n26", ${quote(body)}), ${code ? 'null' : quote('financial-candidate')})`).join('\n')}
  expect("the longest text is read quickly", run { val body = "code ".repeat(400) + "482913"; val from = System.nanoTime(); repeat(20) { OneTimeCodes.appearIn(body) }; (System.nanoTime() - from) / 20_000_000 < 200 }, true)
  expect("an app that is gone", TrustedBankNotificationPackages.sourceClass(context, "com.gone", "paid 20.00"), null)
  val reads = context.packageManager.labelReads
  repeat(50) { TrustedBankNotificationPackages.sourceClass(context, "de.n26", "12") }
  expect("a name is looked up once", context.packageManager.labelReads, reads)
  context.packageManager.apps["gr.next"] = PackageManager.App("Next", "com.android.vending", false)
  expect("Next on a phone from nowhere near", TrustedBankNotificationPackages.sourceClass(context, "gr.next", "−12,90 € MARKET"), null)
  context.phone.simCountryIso = "gr"
  expect("Next once a Greek SIM is read", TrustedBankNotificationPackages.sourceClass(context, "gr.next", "−12,90 € MARKET"), "financial-candidate")
  context.phone.simCountryIso = null
  context.phone.networkCountryIso = "gr"
  expect("Next on a Greek network", TrustedBankNotificationPackages.sourceClass(context, "gr.next", "−12,90 € MARKET"), "financial-candidate")
  context.phone.networkCountryIso = ""
  android.content.res.Resources.getSystem().configuration.locales = android.content.res.LocaleList(listOf(java.util.Locale("en", "US"), java.util.Locale("el", "GR")))
  expect("Next with Greece among the phone's languages", TrustedBankNotificationPackages.sourceClass(context, "gr.next", "−12,90 € MARKET"), "financial-candidate")
  expect("the wallet list", TrustedBankNotificationPackages.walletTapPackages.sorted().joinToString(","), ${quote([...WALLET_TAP_APPS.keys()].sort().join(','))})
${TEXTS.map(([label, body, expected]) => `  expect(${quote(`text: ${label}`)}, expo.modules.smsreader.LocalMoneyTest.appears(${quote(body)}), ${expected})`).join('\n')}
  println("CHECKS " + checks + " FAILURES " + failures)
}
`;

test('the names below are what they claim to be for the app itself', () => {
  assert.deepEqual(HOLD_MONEY.filter((name) => financeAppSender(name) === null), []);
  assert.deepEqual(HOLD_NONE.filter((name) => financeName(name) !== null), []);
  assert.deepEqual(HOLD_PERHAPS.filter((name) => financeAppSender(name) !== null || financeName(name) === null), []);
  for (const name of [...HOLD_MONEY, ...HOLD_NONE]) assert.equal(financeAppSender(name), financeName(name), name);
});

test('a name only the package id gives away is not trusted by the app', () => {
  // The phone hands these over (ADMISSION below); without a known name the first alert waits in Review.
  for (const label of ['Our National', 'YOU', 'Charge Finder']) assert.equal(financeAppSender(label), null, label);
});

test('a name that says nothing abroad counts at home, for the installed app only', () => {
  const before = getActiveCountry();
  try {
    for (const [name, country] of HOLD_AT_HOME) {
      setActiveCountry(country);
      assert.equal(financeAppSender(name), name, `${name} in ${country}`);
      // Over a notice the same word is a shop or somebody's name.
      if (name === 'Victoria' || name === 'Next' || name === 'Alpha') assert.equal(isFinanceTitle(name), false, `${name} as a title in ${country}`);
      setActiveCountry('JP');
      assert.equal(financeAppSender(name), null, `${name} in Japan`);
      setActiveCountry(null);
      assert.equal(financeAppSender(name), null, `${name} with no country chosen`);
    }
    for (const [name, country] of HOLD_NOT_AT_HOME) { setActiveCountry(country); assert.equal(financeAppSender(name), null, `${name} in ${country}`); }
  } finally { setActiveCountry(before); }
});

test('the generated Kotlin lists are up to date', () => {
  execFileSync(process.execPath, [path.join(root, 'scripts/generate-android-capture-names.cjs'), '--check'], { stdio: 'pipe' });
});

test('the listener keeps an alert of a named bank or wallet that shows only a figure', () => {
  const listener = fs.readFileSync(path.join(reader, 'BankNotificationListenerService.kt'), 'utf8');
  // Not in a running notice (a live price, an upload, a timer), whose figure changes all the time.
  assert.match(listener, /val running = \(sbn\.notification\.flags and\s*\(Notification\.FLAG_ONGOING_EVENT or Notification\.FLAG_FOREGROUND_SERVICE\)\) != 0 \|\|\s*extras\.getInt\(Notification\.EXTRA_PROGRESS_MAX, 0\) > 0 \|\|\s*extras\.getBoolean\(Notification\.EXTRA_PROGRESS_INDETERMINATE, false\)/);
  assert.match(listener, /val financeApp = !trustedPackage && !running &&\s*TrustedBankNotificationPackages\.isFinanceApp\(this, sbn\.packageName\)/);
  assert.match(listener, /!MONEY_RE\.containsMatchIn\("\$title \$text"\) &&\s*!\(financeApp && TrustedBankNotificationPackages\.holdsFigure\("\$title \$text"\)\)/);
  const receiver = fs.readFileSync(path.join(sms, 'SmsDeliveryReceiver.kt'), 'utf8');
  assert.match(receiver, /!\(MONEY_RE\.containsMatchIn\(body\) \|\| LocalMoneyWords\.appearIn\(body\)\)/);
});

test('the phone filter admits banks and wallets by name in every language', async () => {
  const compiler = await ensureKotlinc();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wafra-finance-admission-'));
  try {
    for (const [name, text] of Object.entries(stubs)) fs.writeFileSync(path.join(dir, name), text);
    fs.writeFileSync(path.join(dir, 'AdmissionCheck.kt'), kotlin);
    fs.writeFileSync(path.join(dir, 'LocalMoneyTest.kt'), 'package expo.modules.smsreader\nobject LocalMoneyTest { fun appears(body: String): Boolean = LocalMoneyWords.appearIn(body) }\n');
    execFileSync(compiler, [
      ...['TrustedBankNotificationPackages.kt', 'FinanceAppNames.kt', 'FinanceAppNameRules.kt', 'OneTimeCodes.kt'].map((file) => path.join(reader, file)),
      path.join(sms, 'LocalMoneyWords.kt'),
      ...Object.keys(stubs).map((file) => path.join(dir, file)),
      path.join(dir, 'LocalMoneyTest.kt'), path.join(dir, 'AdmissionCheck.kt'), '-include-runtime', '-d', path.join(dir, 'check.jar'),
    ], { cwd: dir, env: compilerEnv(), stdio: 'pipe', timeout: 90000 });
    const output = execFileSync(process.env.JAVA || 'java', ['-Dfile.encoding=UTF-8', '-Dstdout.encoding=UTF-8', '-jar', path.join(dir, 'check.jar')],
      { cwd: dir, stdio: 'pipe', encoding: 'utf8', timeout: 20000 });
    assert.match(output, /^CHECKS \d+ FAILURES 0$/m, output);
    console.log(output.trim());
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a bank\'s bare name is told from a line about a payment and from a person', () => {
  const wrong = [];
  for (const name of ['DKB', 'BBVA', 'HSBC UK', 'Cash App', 'Google Pay', 'PayPal', 'Garanti BBVA', 'Kroo', 'Monzo']) if (!isFinanceAppName(name)) wrong.push(`no bank: ${name}`);
  for (const name of ['Card declined', 'Revolut payment', 'HSBC Card payment', 'Credit posted', 'Tesco', 'Sam', 'Daily Mail', '']) if (isFinanceAppName(name)) wrong.push(`a bank: ${name}`);
  for (const line of ['Transakcja kartą', '簽賬通知', 'عملية شراء', 'Оплата картой', 'Kortköp', 'Card payment', 'Carte bancaire']) if (!tellsOfPayment(line)) wrong.push(`no payment: ${line}`);
  for (const name of ['Leo Carter', 'Jakob Meier', 'سحبان', 'Анна Картер', 'Sam', 'Tesco', 'Daily Mail']) if (tellsOfPayment(name)) wrong.push(`a payment: ${name}`);
  assert.deepEqual(wrong, []);
});
