package expo.modules.notificationreader

import android.content.Intent
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.res.Resources
import android.os.Build
import android.provider.Telephony
import android.telephony.TelephonyManager
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

/**
 * Exact package identities from current official bank listings plus
 * launch-tested legacy bank packages. Known bank ids may come from Play, an OEM
 * store or an Android restore/clone. An app that calls itself a bank, a card or
 * a wallet enters the encrypted queue whatever language its alerts are in; any
 * other app still requires Google Play as installer plus financial context.
 * JS parses every candidate. Curated package ids remain strongest; previously
 * unseen store-installed apps may also auto-import when their installed app
 * identity is independently bank/finance-like and the real parser produces a
 * confident posted transaction. Ambiguous app identity remains review-only.
 *
 * Keep this map byte-for-byte aligned with
 * src/lib/trusted-bank-notification-packages.ts; contracts.test.js enforces it.
 */
object TrustedBankNotificationPackages {
  // Ordinary Android builds expose the listener. Exact Play-installed package
  // identity and the user's Notification access remain mandatory.
  val CAPTURE_ENABLED = BuildConfig.WAFRA_ANDROID_NOTIFICATION_CAPTURE_ENABLED

  const val SOURCE_TRUSTED_BANK = "trusted-bank"
  const val SOURCE_FINANCIAL_CANDIDATE = "financial-candidate"
  /** A bank or a wallet by its own name, but no known store installed it: always asked about first. */
  const val SOURCE_UNVERIFIED_FINANCE = "unverified-finance"
  private val FINANCIAL_CONTEXT_RE = Regex(
    "\\b(?:debit(?:ed)?|credit(?:ed)?|purchase|payment|transaction|transfer|spent|withdraw(?:al|n)?|refund|card|account|balance|statement|merchant|pos|atm|iban|swift" +
      "|paid|deposit(?:ed)?|top(?:ped)?[-\\s]?up|cash\\s?back|interest|dividends?|charged|sent\\s+you)\\b" +
      "|بطاق[هة]|حساب|رصيد|معامل[هة]|عملي[هة]|شراء|دفع|تحويل|سحب|استرداد" +
      // Existing European parser packs must be able to see native candidates.
      // These bounded words only admit to parsing; they confer no package trust.
      "|(?<![\\p{L}\\p{N}])(?:" +
      "lastschrift(?:en)?|kartenbelastung|kartenzahlung|gutschrift(?:en)?|gutgeschrieben|abgebucht|belastet|bezahlt|zahlung(?:en)?|[uü]berweisung(?:en)?|kontostand|konto|karte(?:n)?|abhebung(?:en)?|erstattet" +
      "|d[eé]bit[eé]e?s?|cr[eé]dit[eé]e?s?|effectu[eé]e?|pay[eé]e?|paiements?|virements?|achats?|retraits?|remboursements?|cartes?|comptes?|solde|op[eé]rations?" +
      "|d[eé]bitos?|cargos?|cargad[oa]|abonos?|abonad[oa]|pagos?|pagad[oa]|transferencias?|compras?|retiradas?|retiros?|reembolsos?|tarjetas?|cuentas?|saldo|transacci(?:[oó]n|ones)" +
      "|addebito|addebitat[oa]|accredito|accreditat[oa]|pagament[oi]|pagat[oa]|bonific[oi]|acquist[oi]|preliev[oi]|rimbors[oi]|carta|carte|conto|transazion[ei]" +
      "|afgeschreven|bijgeschreven|betaald|betaling(?:en)?|overboeking(?:en)?|overschrijving(?:en)?|kaart(?:betaling)?|rekening(?:en)?|geldopname|terugbetaling" +
      // The same words in the other languages the parser reads: an app nobody has listed is asked about there too.
      "|p[łl]atno[śs][ćc]|przelew|karta|kart[ąy]|transakcj[aęi]|obci[ąa][żz]eni[ea]|uznani[ea]|wyp[łl]ata|wp[łl]ata|pl[aá]tba|z[uů]statek|transakce|transakcia" +
      "|harcama|[öo]deme|kart[ıi]n[ıi]z|hesab[ıi]n[ıi]z|bakiye|havale|i[şs]lem|plat[ăa]|tranzac[țt]i[ea]|sold|v[aá]s[aá]rl[aá]s|fizet[eé]s|egyenleg|sz[aá]mla" +
      "|betalning|k[öo]p|belopp|betaling|kj[øo]p|k[øo]b|bel[øo]b|kortbetaling|maksu|osto|korttimaksu|pembayaran|transaksi|rekening|kartu|pembelian|bayaran|akaun|malipo|salio|akaunti" +
      "|giao\\s+d[ịi]ch|thanh\\s+to[áa]n|s[ốo]\\s+d[ưu]|t[àa]i\\s+kho[ảa]n" +
      "|[Оо]плата|[Оо]плачено|[Пп]лат[её]ж|[Пп]латіж|[Пп]еревод|[Пп]ереказ|[Кк]арт[аыеоіу]|[Сс]ч[её]т|[Рр]ахунок|[Сс]писан\\p{L}+|[Зз]ачислен\\p{L}+|[Бб]аланс|[Пп]окупка|[Оо]статок|[Зз]алишок" +
      "|[Ππ]ληρωμ[ήη]|[Αα]γορ[άα]|[Κκ]άρτα|[Λλ]ογαριασμ[όο]|[Υυ]πόλοιπο" +
      ")(?![\\p{L}\\p{N}])" +
      "|پرداخت|خرید|موجودی|کارت|تراکنش|واریز|برداشت|תשלום|חיוב|חשבון|כרטיס|יתרה|भुगतान|खाते|खाता|পেমেন্ট|লেনদেন|ব্যালেন্স|ชำระ|โอนเงิน|บัญชี|บัตร|ยอดเงิน" +
      "|支付|付款|收款|消费|消費|余额|餘額|账户|帳戶|转账|轉帳|信用卡|決済|お支払|入金|出金|残高|口座|ご利用|振込|결제|승인|입금|출금|잔액|계좌|이체",
    RegexOption.IGNORE_CASE,
  )

  val markets: Map<String, String> = mapOf(
    "com.emiratesnbd.android" to "AE",
    "com.adcb.nexgen" to "AE",
    "com.adcb.bank" to "AE",
    "com.fab.personalbanking" to "AE",
    "com.vipera.ts.starter.MashreqAE" to "AE",
    "io.wio.retail" to "AE",
    "ae.wio.personal" to "AE",
    "ae.hsbc.hsbcuae" to "AE",
    "com.alrajhiretailapp" to "SA",
    "com.BankAlBilad" to "SA",
    "com.bankalbilad.NewRMB" to "SA",
    "com.riyadbank.digitalmobile" to "SA",
    "com.AamalTech.alinmaBank" to "SA",
    "net.bnpparibas.mescomptes" to "FR",
    "com.barclays.android.barclaysmobilebanking" to "GB",
    "com.hdfcbank.android.now" to "IN",
  )

  // Keep these fallback lists aligned with JS to discard pre-upgrade queued rows.
  val smsAppPackages: Set<String> = setOf(
    "com.google.android.apps.messaging",
    "com.samsung.android.messaging",
    "com.android.mms",
    "com.android.messaging",
    "com.oneplus.mms",
    "com.microsoft.android.smsorganizer",
    "com.truecaller",
  )

  val chatAppPackages: Set<String> = setOf(
    "com.whatsapp",
    "com.whatsapp.w4b",
    "org.telegram.messenger",
    "org.thoughtcrime.securesms",
    "com.facebook.orca",
    "com.viber.voip",
    "jp.naver.line.android",
    "com.tencent.mm",
    "com.imo.android.imoim",
    "com.botim.im",
  )

  /** Phone wallets that report a tap that went through. Keep aligned with WALLET_TAP_APPS in src/lib/finance-app-identity.ts. */
  val walletTapPackages: Set<String> = setOf(
    "com.google.android.apps.walletnfcrel",
    "com.samsung.android.spay",
  )

  private const val GOOGLE_PLAY = "com.android.vending"
  /**
   * The phone makers' and countries' own app stores, and the makers' tools that
   * move apps to a new phone: many people never get their bank's app from Play.
   */
  private val appStores: Set<String> = setOf(
    GOOGLE_PLAY,
    "com.sec.android.app.samsungapps",
    "com.sec.android.easyMover",
    "com.huawei.appmarket",
    "com.hicloud.android.clone",
    "com.hihonor.appmarket",
    "com.xiaomi.mipicks",
    "com.xiaomi.market",
    "com.miui.huanji",
    "com.heytap.market",
    "com.oppo.market",
    "com.coloros.backuprestore",
    "com.vivo.appstore",
    "com.bbk.appstore",
    "com.transsnet.store",
    "com.tencent.android.qqdownloader",
    "com.amazon.venezia",
    "ru.vk.store",
    "com.farsitel.bazaar",
    "ir.mservices.market",
  )

  private val figure = Regex("\\p{Nd}")
  private val financeApps = ConcurrentHashMap<String, Boolean>()

  /** Exclude SMS and chat gateways before reading notification content, even if READ_SMS was denied.
   * Also recognize non-default/OEM SMS handlers by their package-scoped SMS_DELIVER receiver. */
  fun isMessagingApp(context: Context, packageName: String): Boolean {
    if (packageName in smsAppPackages || packageName in chatAppPackages) return true
    return try {
      Telephony.Sms.getDefaultSmsPackage(context) == packageName ||
        context.packageManager.queryBroadcastReceivers(
          Intent(Telephony.Sms.Intents.SMS_DELIVER_ACTION).setPackage(packageName), 0
        ).isNotEmpty()
    } catch (_: Exception) {
      true // If the source cannot be classified safely, skip it.
    }
  }

  private fun installer(context: Context, packageName: String): String? = try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        context.packageManager.getInstallSourceInfo(packageName).installingPackageName
      } else {
        @Suppress("DEPRECATION")
        context.packageManager.getInstallerPackageName(packageName)
      }
    } catch (_: Exception) {
      null
    }

  /** Came with the phone, so no store is named as its installer. */
  private fun isPreinstalled(context: Context, packageName: String): Boolean = try {
    (context.packageManager.getApplicationInfo(packageName, 0).flags and ApplicationInfo.FLAG_SYSTEM) != 0
  } catch (_: Exception) {
    false
  }

  /**
   * The countries this phone belongs to, by its region settings, its SIM and the network it is on, none of which
   * needs a permission. "Next" is a bank in Greece and a shop elsewhere. JavaScript asks for the country the person chose.
   */
  private fun homes(context: Context): Set<String> {
    val found = HashSet<String>()
    try {
      val locales = Resources.getSystem().configuration.locales
      for (i in 0 until locales.size()) found.add(locales[i].country)
    } catch (_: Exception) {
    }
    try {
      (context.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager)?.let {
        found.add(it.simCountryIso.orEmpty())
        found.add(it.networkCountryIso.orEmpty())
      }
    } catch (_: Exception) {
    }
    return found.map { it.uppercase(Locale.ROOT) }.filterTo(HashSet()) { it.length == 2 }
  }

  /** The app is a phone wallet, or says by its own name or package id that it is a bank, a card or a wallet. */
  fun isFinanceApp(context: Context, packageName: String): Boolean {
    if (packageName in walletTapPackages) return true
    // The SIM may only be read some time after the phone was switched on, so the answer is kept for these countries.
    val homes = homes(context)
    return financeApps.getOrPut("$packageName ${homes.sorted()}") {
      val label = applicationLabel(context, packageName)
      FinanceAppNames.holdsMoney(label, homes) || FinanceAppNames.saysSoInItsPackage(label, packageName)
    }
  }

  /** An alert says something about money only if it holds a figure, in any script. */
  fun holdsFigure(text: String): Boolean = figure.containsMatchIn(text)

  /**
   * The user-visible label Android itself shows for this installed package.
   * This is package metadata, not notification text. It gives JS a second
   * identity surface for previously unseen banks without persisting any raw
   * financial content or making a network request to Play.
   */
  fun applicationLabel(context: Context, packageName: String): String = try {
    val info = context.packageManager.getApplicationInfo(packageName, 0)
    context.packageManager.getApplicationLabel(info).toString().trim()
      .take(MAX_APPLICATION_LABEL_CHARS)
  } catch (_: Exception) {
    ""
  }

  fun isTrusted(context: Context, packageName: String): Boolean =
    CAPTURE_ENABLED && markets.containsKey(packageName)

  /**
   * Notification access is device-wide. Rank sources locally before queueing:
   * exact known banks are strongest. An app that is a bank or a wallet by its
   * own name needs only a figure: its words are its country's, and the parser
   * reads them; its one-time codes stay out. Any other app must come from Google Play and carry clear
   * financial context. Android does not expose the Google Play "Finance"
   * store category through ApplicationInfo, so never infer trust from an app
   * category that the platform cannot actually provide.
   */
  fun sourceClass(context: Context, packageName: String, body: String): String? {
    if (isMessagingApp(context, packageName)) return null
    if (isTrusted(context, packageName)) return SOURCE_TRUSTED_BANK
    if (!CAPTURE_ENABLED || !holdsFigure(body)) return null
    if (isFinanceApp(context, packageName)) {
      if (OneTimeCodes.appearIn(body)) return null
      // Anyone can give a side-loaded app a bank's name, so one that no store installed is asked about first.
      return if (installer(context, packageName) in appStores || isPreinstalled(context, packageName)) {
        SOURCE_FINANCIAL_CANDIDATE
      } else SOURCE_UNVERIFIED_FINANCE
    }
    return if (installer(context, packageName) == GOOGLE_PLAY && FINANCIAL_CONTEXT_RE.containsMatchIn(body)) {
      SOURCE_FINANCIAL_CANDIDATE
    } else null
  }

  private const val MAX_APPLICATION_LABEL_CHARS = 120
}
