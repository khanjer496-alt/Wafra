package expo.modules.notificationreader

import java.text.Normalizer
import java.util.Locale

/**
 * Whether an installed app is a bank, a card or a wallet, judged only by the
 * name Android shows for it. No list of package ids can hold every bank in the
 * world, and a bank writes in its country's words, so the app's own name is
 * what lets its alerts reach the parser.
 *
 * Mirrors financeName() in src/lib/finance-app-identity.ts. Whether an alert may
 * be added is decided there alone, by the stricter financeAppSender().
 * finance-app-admission.test.cjs runs both on the same names.
 */
internal object FinanceAppNames {
  // What plain() uses comes first: an object is built top to bottom.
  private val SPACES = Regex("\\s+")
  private val MARKS = Regex("\\p{M}+")
  private val NOT_A_NAME = Regex("[^\\p{L}\\p{N}]+")
  private val ALEF = Regex("[\\u0625\\u0623\\u0622]")
  private val WORD_BREAK = Regex("[\\s.,:|\\u00b7\\u2013\\u2014()-]+")
  private val BANKING_APP_WORDS = Regex("\\b(?:mobile|personal|digital|online)\\s+(?:banking|bank)\\b", RegexOption.IGNORE_CASE)
  private val APP_WORDS = Regex("\\b(?:mobile|banking|bank|app)\\b", RegexOption.IGNORE_CASE)

  private val BANK = Regex(FinanceAppNameRules.BANK, RegexOption.IGNORE_CASE)
  private val MONEY = Regex(FinanceAppNameRules.MONEY, RegexOption.IGNORE_CASE)
  private val OTHER_BUSINESS = Regex(FinanceAppNameRules.OTHER_BUSINESS, RegexOption.IGNORE_CASE)
  private val FOLLOWS_A_NAME = Regex(FinanceAppNameRules.FOLLOWS_A_NAME, RegexOption.IGNORE_CASE)
  private val GULF = Regex(FinanceAppNameRules.GULF, RegexOption.IGNORE_CASE)
  private val REGISTERED = FinanceAppNameRules.REGISTERED.split(' ').toHashSet()
  /** Name to whether it must be the whole label. */
  private val KNOWN: Map<String, Boolean> =
    FinanceAppNameRules.KNOWN.split(' ').associate { plain(it) to it.endsWith("!") }
  /** Country to the names that count there only: "next" in Greece, "alpha", "vcb". */
  private val AT_HOME: Map<String, Set<String>> by lazy {
    FinanceAppNameRules.AT_HOME.split(';').associate { it.substringBefore(':') to it.substringAfter(':').split(' ').toHashSet() }
  }

  /** "com.leumi.leumiwallet", "ro.brd.mobilebanking", "com.kbzbank.pay": what the developer called the app, in no language but its own. */
  private val PACKAGE = Regex(
    "(?<!power|blood|food|question|piggy|word|image|seed|memory|test)(?:bank|banco|banca|banque)|wallet|credit_?union|fintech|" +
      "(?:^|[._])(?:pay|epay|mpay|upay|momo|finance|creditcard)(?:$|[._])",
    RegexOption.IGNORE_CASE,
  )

  private const val MAX_LABEL_CHARS = 120
  private const val MAX_NAME_WORDS = 4
  private const val MAX_HOME_WORDS = 6

  /**
   * The app's package id names a bank although its label does not ("Leumi", "ZKB"). Enough to hand its
   * alerts over; JavaScript does not know the name, so they wait in Review until the person confirms one.
   */
  fun saysSoInItsPackage(appLabel: String, packageName: String): Boolean =
    PACKAGE.containsMatchIn(packageName) && !OTHER_BUSINESS.containsMatchIn(appLabel)

  /** [countries] are the phone's own, as two capital letters: a name that is only a word or a town elsewhere counts there. */
  fun holdsMoney(appLabel: String, countries: Set<String> = emptySet()): Boolean {
    val label = Normalizer.normalize(appLabel, Normalizer.Form.NFKC).replace(SPACES, " ").trim().take(MAX_LABEL_CHARS)
    if (label.isEmpty()) return false
    if (isRegistered(label) || isRegistered(label.replace(BANKING_APP_WORDS, "").trim()) ||
      isRegistered(label.replace(APP_WORDS, "").trim())) return true
    if (countries.any { isAtHome(label, it) }) return true
    if (OTHER_BUSINESS.containsMatchIn(label)) return false
    return BANK.containsMatchIn(label) || MONEY.containsMatchIn(label) || isKnown(label)
  }

  private fun isRegistered(name: String): Boolean = name.length >= 2 &&
    (GULF.containsMatchIn(name) || NOT_A_NAME.replace(name.lowercase(Locale.ROOT), "") in REGISTERED)

  private fun isKnown(label: String): Boolean {
    val words = label.split(WORD_BREAK).filter { it.isNotEmpty() }
    for (take in minOf(words.size, MAX_NAME_WORDS) downTo 1) {
      val wholeLabel = KNOWN[plain(words.take(take).joinToString(""))] ?: continue
      if (take == words.size || !wholeLabel || FOLLOWS_A_NAME.containsMatchIn(words[take])) return true
    }
    return false
  }

  /** The whole label, or with nothing behind it but "Mobile", "App" or a country. As written too: "K+", "OK$". */
  private fun isAtHome(label: String, country: String): Boolean {
    val names = AT_HOME[country] ?: return false
    if (label.lowercase(Locale.ROOT).replace(SPACES, "") in names) return true
    val words = label.split(WORD_BREAK).filter { it.isNotEmpty() }
    for (take in minOf(words.size, MAX_HOME_WORDS) downTo 1) {
      if (plain(words.take(take).joinToString("")) in names && words.drop(take).all { FOLLOWS_A_NAME.containsMatchIn(it) }) return true
    }
    return false
  }

  private fun plain(text: String): String =
    Normalizer.normalize(text, Normalizer.Form.NFKD).replace(MARKS, "").lowercase(Locale.ROOT)
      .replace(ALEF, "\u0627").replace('\u0131', 'i').replace(NOT_A_NAME, "")
}
