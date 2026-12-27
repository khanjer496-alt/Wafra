package expo.modules.smsreader

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import java.util.UUID

/**
 * The banner the user sees the second a bank SMS lands.
 *
 * This runs inside a broadcast receiver, where there is no JavaScript engine
 * and therefore no access to the real parser. It reads the message with a
 * handful of deliberately blunt patterns instead.
 *
 * That is only acceptable because of one rule, which the rest of this file
 * exists to keep: NOTHING HERE IS EVER STORED. The row that reaches the
 * ledger is always the TypeScript parser's, produced later from the same
 * message. Preview formatting may differ, but its amount must still name an
 * unambiguous completed movement.
 *
 * What is NOT acceptable is announcing something that never happened. A
 * promo, an OTP, a declined card, a statement reminder — each names an amount
 * and none of them is a charge. So the bar for posting is high and the
 * failure is deliberately one-sided: unless the message plainly states that
 * money MOVED, post nothing. The app still imports it on the next scan, so a
 * skipped banner costs the user nothing. A banner saying they just spent
 * AED 20,918 when they did not costs their trust in every banner after it.
 *
 * Framework notification APIs only, no androidx: this module is a library
 * inside someone else's app, and pinning a support-library version here is a
 * good way to break the host build.
 */
object InstantAlert {
  // v2 intentionally creates a new Android channel. Channel importance/sound
  // cannot be raised programmatically after a user/device has created v1 as
  // silent, so keeping the old id would make the code look fixed while every
  // upgraded phone stayed quiet forever.
  const val CHANNEL_ID = "instant-transactions-v2"
  const val PREFS = "wafra_alert_prefs"
  const val KEY_ENABLED = "instant_alerts"

  // Android can retain or auto-grant permissions in the SMS group. The receiver
  // must also have Wafra's separate affirmative consent before it inspects any SMS.
  private const val KEY_LIVE_SMS_CONSENT = "live_sms_consent_v1"
  fun hasLiveSmsConsent(context: Context): Boolean =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_LIVE_SMS_CONSENT, false)

  fun setLiveSmsConsent(context: Context, enabled: Boolean): Boolean =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
      .putBoolean(KEY_LIVE_SMS_CONSENT, enabled).commit()

  /** On by default; the OS notification permission still controls delivery. */
  fun isEnabled(context: Context): Boolean =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_ENABLED, true)

  fun setEnabled(context: Context, enabled: Boolean) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .edit().putBoolean(KEY_ENABLED, enabled).apply()
  }

  /** Erase is synchronous: no delivery broadcast may observe stale consent. */
  fun clear(context: Context): Boolean {
    val disabled = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .edit().putBoolean(KEY_ENABLED, false).remove(KEY_LIVE_SMS_CONSENT).commit()
    // Erase should also remove any bank banner already visible in the shade.
    try {
      (context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager)?.cancelAll()
    } catch (_: Exception) {
      // The durable consent flag above is the security boundary. A platform
      // notification-service failure must not re-enable future banners.
    }
    return disabled
  }

  /**
   * Post a banner for this message, or do nothing if it is not plainly a
   * completed transaction. Never throws.
   */
  fun post(context: Context, sender: String, body: String) {
    try {
      if (SensitiveMessageFilter.shouldReject(body)) return
      if (!isEnabled(context)) return
      val manager =
        context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
      if (!manager.areNotificationsEnabled()) return

      val read = read(body) ?: return
      // Anyone can text "You spent $45.20". Without a bank's own sender name or
      // short code, leave it to the parser.
      if (read.symbol && UNVERIFIED_SENDER_RE.containsMatchIn(sender.trim())) return
      ensureChannel(context, manager)

      // The second line names the bank and the card: the two facts that tell
      // the user WHICH card just moved, which is the whole reason to look.
      val account = listOfNotNull(
        bankName(sender),
        read.last4?.let { context.getString(R.string.wafra_alert_card, it) },
      ).joinToString(" ").ifEmpty { context.getString(R.string.wafra_alert_fallback) }

      val title = when {
        read.merchant != null && read.credit ->
          context.getString(R.string.wafra_alert_title_credit_named, read.amount, read.merchant)
        read.merchant != null ->
          context.getString(R.string.wafra_alert_title_named, read.amount, read.merchant)
        read.credit -> context.getString(R.string.wafra_alert_title_credit, read.amount)
        else -> context.getString(R.string.wafra_alert_title, read.amount)
      }

      // A tap opens Transactions. React Native passes a link on only from a
      // VIEW intent; the component stays Wafra's own activity. The random
      // value tells one tap from the next, and nothing of the message is in it.
      val open = context.packageManager.getLaunchIntentForPackage(context.packageName)
        ?.apply {
          action = Intent.ACTION_VIEW
          removeCategory(Intent.CATEGORY_LAUNCHER)
          data = Uri.parse("wafra://open?to=transactions&tap=${UUID.randomUUID()}")
          flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
      val pending = open?.let {
        PendingIntent.getActivity(
          context, body.hashCode(), it,
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
      }

      val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Notification.Builder(context, CHANNEL_ID)
      } else {
        @Suppress("DEPRECATION")
        Notification.Builder(context)
      }
      builder
        .setSmallIcon(context.applicationInfo.icon)
        .setContentTitle(title)
        .setContentText(account)
        .setCategory(Notification.CATEGORY_STATUS)
        .setAutoCancel(true)
        .setOnlyAlertOnce(true)
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
        @Suppress("DEPRECATION")
        builder.setPriority(Notification.PRIORITY_HIGH)
        builder.setDefaults(Notification.DEFAULT_SOUND or Notification.DEFAULT_VIBRATE)
      }
      if (pending != null) builder.setContentIntent(pending)

      // One id per message text: two different charges in the same minute get
      // two banners, while a carrier re-delivering the identical alert lands
      // on the one already there instead of stacking a duplicate.
      manager.notify(TAG, body.hashCode(), builder.build())
    } catch (_: Exception) {
      // A banner is never worth crashing the SMS pipeline for.
    }
  }

  private const val TAG = "wafra-instant"

  private fun ensureChannel(context: Context, manager: NotificationManager) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return
    // This is the user's explicit "Alert every charge" channel. A transaction
    // alert that quietly disappears into the shade does not satisfy that
    // setting, so use a heads-up-capable channel with normal sound/vibration.
    // Android still gives the user per-channel control in system settings.
    manager.createNotificationChannel(
      NotificationChannel(
        CHANNEL_ID,
        context.getString(R.string.wafra_alert_channel),
        NotificationManager.IMPORTANCE_HIGH,
      ).apply {
        description = context.getString(R.string.wafra_alert_channel_description)
        enableVibration(true)
      },
    )
  }

  private data class Read(
    val amount: String,
    val credit: Boolean,
    val merchant: String?,
    val last4: String?,
    /** The amount was written with a symbol, not a currency code. */
    val symbol: Boolean = false,
  )

  /**
   * No bank alert is this long (the longest sample has under 700 characters),
   * and a text built from endless digits would hold up the delivery broadcast.
   */
  private const val MAX_LENGTH = 2000

  /** Null when the message is not plainly a completed transaction. */
  private fun read(body: String): Read? {
    if (body.length > MAX_LENGTH) return null
    if (UNSAFE_TRANSACTION_RE.containsMatchIn(body)) return null
    // Some banks append a separate promotional paragraph to a completed card
    // purchase. Trim only after a fully grounded purchase prefix; never trim a
    // decline, OTP, request, or reversal into an apparent successful payment.
    // Remove only the recognized offer line, never the remaining message.
    val text = if (PURCHASE_PREFIX_RE.containsMatchIn(body)) body.replace(PROMO_FOOTER_RE, "") else body
    if (REFUSE_RE.containsMatchIn(text)) return null
    // A code decides first, exactly as it always has. A symbol is only looked
    // for where that finds nothing, so it can add a banner but never change one.
    return readCode(text) ?: readSymbol(text)
  }

  /** "AED 150.00" and "150.00 درهم". */
  private fun readCode(text: String): Read? {
    // The message must say money MOVED, in the past tense. Note what is
    // absent from these: "payment", "due", "outstanding", "balance". Those
    // appear in statement reminders, which name a large amount and charge
    // nothing — and they also appear as footers on genuine purchases, so
    // refusing on them would drop the real alerts too. Requiring a completed
    // verb handles both cases without a second list to keep in step.
    val credit = CREDIT_RE.containsMatchIn(text)
    val debit = DEBIT_RE.containsMatchIn(text)
    // Multiple movement directions cannot qualify the first figure.
    if (credit == debit) return null

    val amount = AMOUNT_RE.find(text) ?: return null
    // The first figure may belong to a balance, limit, or fee before the
    // actual transaction. Do not guess a later amount: skip this preview and
    // let the authoritative parser import the message normally.
    if (UNSAFE_AMOUNT_PREFIX_RE.containsMatchIn(text.substring(0, amount.range.first))) return null
    // Groups 1/2 are "AED 150.00", groups 3/4 are "150.00 درهم". Exactly one
    // pair is populated.
    val code = amount.groupValues[1].ifEmpty { amount.groupValues[4] }
    val figure = amount.groupValues[2].ifEmpty { amount.groupValues[3] }
    // A redacted figure is not a figure. "AED ····1985.47" is a masked
    // balance; announcing it would quote a number that does not exist.
    if (figure.any { it == '·' || it == '*' || it == 'X' || it == 'x' }) return null
    if (!figure.any { it.isDigit() }) return null

    return Read(
      amount = "${code.uppercase()} $figure",
      credit = credit,
      merchant = merchant(text),
      last4 = LAST4_RE.find(text)?.groupValues?.get(1),
    )
  }

  /**
   * "$45.20", "US$45.20", "12,50 €": how banks outside the Gulf mostly write
   * it, and how adverts and fake alerts write it too. So this asks for more
   * than readCode does: the amount must stand inside one of a short list of
   * bank phrases, and nothing in the text may question, undo, delay or total
   * the payment. The banner repeats the amount as the bank wrote it and never
   * names a currency the text did not.
   */
  private fun readSymbol(text: String): Read? {
    val plain = text.replace(DIRECTION_MARK_RE, "").replace(SPACES_RE, " ")
    val amount = SYMBOL_AMOUNT_RE.find(plain) ?: return null
    // Neither figure group is filled when the amount is masked or unclear, and
    // then no later one is tried. A payment of nothing is not one either.
    val figure = amount.groupValues[2].ifEmpty { amount.groupValues[3] }
    if (figure.none { it in '1'..'9' }) return null
    val before = plain.substring(0, amount.range.first)
    if (UNSAFE_AMOUNT_PREFIX_RE.containsMatchIn(before)) return null
    // As in readCode, the first figure decides. An amount with a code before
    // this one is a balance, a limit or another currency.
    if (AMOUNT_RE.containsMatchIn(before)) return null

    // ¤ takes the amount's place, so a phrase can say exactly where the amount
    // must stand and no other figure in the text can fill it.
    if ('¤' in plain) return null
    val after = plain.substring(amount.range.last + 1)
    val said = "${before}¤$after"
    val debit = SYMBOL_DEBIT_RE.containsMatchIn(said) || SYMBOL_DEBIT_EU_RE.containsMatchIn(said)
    val credit = SYMBOL_CREDIT_RE.containsMatchIn(said)
    if (credit == debit) return null
    if (SYMBOL_REFUSE_RE.containsMatchIn(said)) return null
    // Words for the opposite direction anywhere in the text: two movements.
    if ((if (debit) CREDIT_RE else DEBIT_RE).containsMatchIn(plain)) return null

    return Read(
      // Invisible marks around the amount. Without them Arabic text before it
      // moves the sign to the wrong side, as in capture-toast.ts.
      amount = "\u2066${amount.value}\u2069",
      credit = credit,
      merchant = shopName(SYMBOL_MERCHANT_RE.find(after)?.groupValues?.get(1)),
      last4 = SYMBOL_LAST4_RE.find(said)?.groupValues?.get(1),
      symbol = true,
    )
  }

  /**
   * The merchant, only when the message states it with a preposition followed
   * by a clean run of name characters. No cleanup, no vocabulary, no
   * guessing: anything less obvious than "at CARREFOUR" is left out and the
   * banner falls back to the amount alone, which is still useful.
   */
  private fun merchant(body: String): String? =
    shopName(PAYMENT_MERCHANT_RE.find(body)?.groupValues?.get(1)
      ?: MERCHANT_RE.find(body)?.groupValues?.get(1))

  /** The captured words, if they can be a shop's name. */
  private fun shopName(words: String?): String? {
    val name = words?.trim()?.trimEnd(',', '.', '-', ' ') ?: return null
    if (name.length < 3 || name.length > 28) return null
    if (!name.any { it.isLetter() }) return null
    // "at your account", "to the card ending" — a preposition followed by a
    // banking word is grammar, not a shop.
    val firstWord = name.substringBefore(' ')
    if (BANK_WORD_RE.matches(firstWord)) return null
    return name
  }

  /** The sender id banks use is already their name: "ADCB", "FAB", "HSBC". */
  private fun bankName(sender: String): String? {
    val trimmed = sender.trim()
    if (trimmed.isEmpty()) return null
    // A numeric sender is a short code, not a name — nothing worth showing.
    if (trimmed.all { it.isDigit() || it == '+' || it == '-' || it == ' ' }) return null
    return trimmed.take(16)
  }

  /** Currency written in Arabic script. Never appears in an English message. */
  private const val CUR_AR = "درهم|ريال|د\\.إ|ر\\.س"

  private const val CUR =
    "AED|Dhs?|SAR|SR|QAR|KWD|BHD|OMR|EGP|INR|PKR|PHP|USD|EUR|GBP|CAD|AUD|" +
      "JPY|CNY|CHF|TRY|GHS|$CUR_AR"

  /**
   * The amount, with the currency on either side of it.
   *
   * `\b` is deliberately not used here. Java and Kotlin define it over
   * [a-zA-Z0-9_] exactly as JavaScript does, so between a space and the first
   * letter of "درهم" there is no boundary and the pattern never fires — the
   * same trap that made the first version of the parser's Arabic layer a
   * silent no-op. The guard is an explicit "not a letter" instead.
   *
   * Arabic states the currency AFTER the figure ("مبلغ: 150.00 درهم") at least
   * as often as before it, hence the second alternative. It accepts ONLY the
   * Arabic-script words, and that restriction is load-bearing: with the Latin
   * codes allowed too, "Card ending 001 SR 10.00" matched "001 SR" — a card
   * number read as an amount, announced as the charge — because alternation
   * picks the leftmost start, not the better reading. In Arabic script the
   * ambiguity cannot arise, since no English message contains درهم.
   *
   * ٫ and ٬ are the decimal and thousands marks beside Arabic digits, which
   * the phone's \d reads. Without them "AED ٨٤٫٦٠" was announced as AED ٨٤.
   */
  private val AMOUNT_RE = Regex(
    "(?:(?<![\\p{L}\\d])($CUR)\\s*([\\d,.٫٬·*Xx]+)" +
      "|(?<![\\p{L}\\d])([\\d,.٫٬·*Xx]+)\\s*($CUR_AR))",
    RegexOption.IGNORE_CASE,
  )

  private val UNSAFE_AMOUNT_PREFIX_RE = Regex(
    "\\b(?:balance|bal|limit|fees?|interest|commission|tax|vat|outstanding|available|avl)\\b|" +
      "رصيد|الرصيد|رسوم|عمولة|ضريبة|المتاح|مستحق|" +
      "\\b(?:about|around|approx(?:imately)?\\.?|estimated?|nearly|almost|up\\s+to|" +
      "at\\s+(?:least|most)|(?:more|less)\\s+than|over|under|between)\\s*$",
    RegexOption.IGNORE_CASE,
  )

  private val LAST4_RE = Regex(
    "(?:card|a/?c|acct?|account)\\D{0,24}?(\\d{4})\\b",
    RegexOption.IGNORE_CASE,
  )

  // "لدى" is the preposition an Arabic message puts the shop's name after, and
  // that name is written in Arabic, so both the preposition and the name class
  // carry the Arabic range.
  //
  // The name ends where the day, the time, the card or the next sentence
  // begins: the class holds digits, slashes and points, so "at NORTHSHOP DUBAI
  // on 27/12/2026" was announced as "NORTHSHOP DUBAI on 27/12/202". Without
  // such an end the name is the run itself, as before.
  private val MERCHANT_RE = Regex(
    "(?:\\b(?:at|to|from)|لدى)\\s*:?\\s+(" +
      "[A-Za-z0-9\\u0621-\\u064A][A-Za-z0-9\\u0621-\\u064A &'./-]{2,27}?" +
      "(?=\\s+(?:on|at|dated|في|يوم|بتاريخ|الساعة)\\s*:?\\s*\\d|\\s+(?:was|has been)\\s|" +
      "\\s+(?:on|with|using|via)\\s+(?:your\\s+|the\\s+)?(?:[a-z]+\\s+){0,2}(?:card|account|a/c)\\b|" +
      "\\s+(?:on|with|using|via|to)\\s+your\\s+(?:[a-z]+\\s+){0,5}(?:card|account|a/c)\\b|" +
      "\\s+(?:with|using|via)\\s+(?:apple|google|samsung)\\s+pay\\b|" +
      "\\s+(?:بالبطاق|ببطاق|بطاقت|باستخدام|باستعمال|بواسطة|عبر|عن\\s+طريق|من\\s+(?:خلال|بطاقت|حساب))|" +
      "\\.\\s+(?:avail|avl|your|you |outstanding|current|balance|amount|reason|if |never|not |do |رصيد|الرصيد|المتاح|[وف]?(?:إذا|اذا|إن|ان|لو|في\\s+حالة?)\\s))|" +
      "[A-Za-z0-9\\u0621-\\u064A][A-Za-z0-9\\u0621-\\u064A &'./-]{2,27})",
    RegexOption.IGNORE_CASE,
  )

  private val PAYMENT_MERCHANT_RE = Regex(
    "^\\s*Payment of\\s+(?:$CUR)\\s*[0-9][0-9,.]*\\s+to\\s+([^\\r\\n]{1,120}?)\\s+with\\s+(?:Credit|Debit) Card ending\\s+\\d{4}\\b",
    RegexOption.IGNORE_CASE,
  )

  // The Arabic verbs carry no \b for the reason given on AMOUNT_RE. They are
  // the same completed-verb list as the English one, not a wider one: خصم is
  // "deducted", شراء is "purchase", سحب is "withdrawn". Deliberately absent
  // here as in English: مستحق ("due") and رصيد ("balance").
  private val DEBIT_RE = Regex(
    "^\\s*payment of\\s+(?:$CUR)\\s*[0-9][0-9,.]*\\s+to\\s+[^\\r\\n]{1,120}\\s+with\\s+(?:credit|debit) card ending\\s+\\d{4}\\b|" +
    "purchase|was used|has been used|\\bdebited\\b|\\bspent\\b|withdraw(?:n|al)?|" +
      "\\bdeducted\\b|\\bcharged to\\b|\\bwas done\\b|using your card|" +
      "خصم|شراء|مشتريات|سحب|مخصوم",
    RegexOption.IGNORE_CASE,
  )

  private val PURCHASE_PREFIX_RE = Regex(
    "^\\s*(?:Credit|Debit) Card Purchase\\s*[\\r\\n]+Card No\\s+[Xx*]*[0-9]{4}\\s*[\\r\\n]+(?:$CUR)\\s+[0-9][0-9,.]*\\s*[\\r\\n]+",
    RegexOption.IGNORE_CASE,
  )

  private val UNSAFE_TRANSACTION_RE = Regex(
    // A leading principal that did not move must not announce its quoted amount.
    "^\\s*(?:Dear\\s+Customer[,!:]\\s*)?(?:[A-Z]{3}|[$€£¥₹])\\s*\\d[\\d,.]*\\s+(?:(?:has|have)\\s+not\\s+been|hasn['’]t\\s+been|(?:was|were|is|are)\\s+not|(?:was|were|is|are)n['’]t)\\s+(?:transferred|debited|credited|deducted|charged|withdrawn|paid|deposited|refunded)\\b|" +
    // Explicit personal conversation cannot be a bank movement preview.
    "^\\s*(?:(?:hi|hey|hello)\\b(?:[^\\r\\n.!?]{0,40}[,!:]|\\s+)\\s*)?(?:I(?:\\s+(?:(?:have|just|already)\\s+){0,2}|['’]ve\\s+(?:(?:just|already)\\s+)?)(?:spent|paid|bought|sent|deposited|transferred|refunded)\\b|[اأ]نا\\s+(?:(?:قد|لقد)\\s+)?(?:صرفت|دفعت|اشتريت|حولت|حوّلت|أرسلت|ارسلت)(?=\\s))|" +
    "\\botp\\b|one[- ]time (?:password|pin)|do not share|verification code|declin|unsuccessful|insufficient|" +
      "could not be (?:processed|completed)|\\bfailed\\b|\\breversed\\b|pre[- ]?auth|blocked|" +
      "\\bpending\\b|\\bcancell?ed\\b|not (?:completed|processed|successful|debited)|" +
      // Uncertain principal amounts/status are not a completed movement.
      "\\b(?:approx(?:imately|imate)?|estimated?|about|around|roughly|nearly|almost)\\b|" +
      "حوالي|حوالى|تقريبا|تقريباً|" +
      "\\b(?:may|might|could|would)\\s+(?:be|have)\\b|" +
      "\\b(?:not\\s+(?:yet\\s+)?(?:been\\s+)?|(?:hasn|haven|wasn|weren|isn|aren)['’]t\\s+(?:yet\\s+)?(?:been\\s+)?)" +
      "(?:transferred|debited|credited|deducted|charged|withdrawn|paid|deposited|refunded|completed|processed|successful)\\b|" +
      "\\b(?:processing|awaiting|unconfirmed|scheduled|reserved|initiated)\\b|\\b(?:on|temp(?:orary)?) hold\\b|\\bunder\\s+process\\b|" +
      "\\bwill\\s+be\\s+(?:charged|deducted|credited|deposited|refunded|transferred|paid|received|processed|completed|posted)\\b|" +
      "تم\\s+(?:[إا]لغاء|[إا]يقاف|تعليق)|العملية\\s+غير\\s+مكتمل|العمليه\\s+غير\\s+مكتمل|" +
      "سيتم|سوف|قيد\\s+(?:المعالجة|المعالجه|التنفيذ)|" +
      "تم رفض|مرفوض|غير ناجح|فشل|قيد الانتظار|" +
      // A code for a purchase names its amount before anything is paid.
      "رقم(?:ك|كم)?\\s+(?:ال)?سر[يى]|رمز(?:ك|كم)?\\s+(?:ال)?(?:سر[يى]|م[ؤو]قت|تحقق|ت[أا]كيد|تفعيل|[أا]مان)|كلمة\\s+(?:ال)?(?:سر|مرور)|لا\\s+تشارك",
    RegexOption.IGNORE_CASE,
  )

  private val PROMO_FOOTER_RE = Regex(
    "[\\r\\n]+(?:(?:Pay school fees|Convert (?:this|your)|Enjoy |Shop now|Get (?:up to|cashback|a discount)))[^\\r\\n]*",
    RegexOption.IGNORE_CASE,
  )

  private val CREDIT_RE = Regex(
    "^\\s*(?:Dear\\s+Customer,\\s*)?(?:$CUR)\\s*[0-9][0-9,.]*\\s+has\\s+been\\s+transferred\\s+to\\s+your\\s+(?:account|a/c)\\s*[0-9Xx*•·-]*(?=\\s*(?:[.;\\r\\n]|$))|" +
    "\\bcredited\\b|\\brefunded\\b|\\bdeposited\\b|\\bsalary\\b|" +
      "إيداع|ايداع|استرداد|استرجاع|راتب",
    RegexOption.IGNORE_CASE,
  )

  /**
   * Amounts that named no movement. Each of these has a matching refusal in
   * the TypeScript parser; this is the short, high-confidence subset, because
   * a wrong banner is worse than a missing one.
   *
   * Deliberately NOT here: "statement", "due", "outstanding", "balance". UAE
   * banks append those to genuine purchase alerts as a footer ("... Avl Bal
   * AED 9235.93. July statement due on 27/07/2026"), so refusing on them
   * would silence the real charges. The completed-verb requirement above is
   * what keeps statement reminders out.
   *
   * "If this purchase was not authorised, call us" and "this purchase can be
   * converted to EMI" stand beneath real charges too: neither may silence one.
   */
  private val REFUSE_RE = Regex(
    "\\botp\\b|one[- ]time (?:password|pin)|do not share|verification code|" +
      "declin|unsuccessful|insufficient|could not be (?:processed|completed|authori[sz]ed)|has failed|\\baborted\\b|" +
      "\\b(?:was|is|been) (?:denied|rejected|refused|voided|cancell?ed|earmarked|" +
      "(?<!\\bif\\b[^.!?\\r\\n]{0,60})not (?:approved|authori[sz]ed|completed|processed)(?! by you))\\b|" +
      "(?<!\\bif\\b[^.!?\\r\\n]{0,60})\\bdid(?: not|n['’]t) go through\\b|" +
      "(?<!\\b(?:can|could|may|might|to) be |\\b(?:have|get|want) (?:it|this|them) )\\bconverted (?:in)?to (?:an? )?emi\\b|" +
      "(?<!(?:^|[^\\p{L}])[وف]?(?:إذا|اذا|إن|ان|حال|حالة|لو) )لم (?:تتم|يتم|تكتمل|تنجح) (?:عملي|العملي|هذه العملي|قبول|إتمام|اتمام|تنفيذ|الشراء|شراء|الدفع|المعاملة|معاملة|السحب|الموافقة|خصم)|" +
      "تعذ\\u0651?رت? (?:إتمام|اتمام|تنفيذ|قبول|إجراء|اجراء|معالجة|عملي|العملي)|لعدم كفاية|غير (?:كاف|مكتمل)|" +
      "\\breversed\\b|pre[- ]?auth|blocked|" +
      "cashback|voucher|promo|discount|t&cs?\\b|terms apply|shop now|hurry|limited time|" +
      "congratulations|you (?:could|can) win|opt-?out|bit\\.ly|wa\\.me|tinyurl|" +
      "will be (?:charged|deducted)|instal?ments?\\b|convert now|\\bper transaction\\b|" +
      "\\bis charged at\\b|\\bare charged at\\b|rate our service",
    RegexOption.IGNORE_CASE,
  )

  private val BANK_WORD_RE = Regex(
    "^(?:a/?c|acc(?:t|ount)?|card|your|the|our|ref(?:erence)?|txn|transaction|iban|" +
      "you|us|customer|balance|available|avl|this|that|it)$",
    RegexOption.IGNORE_CASE,
  )

  /*
   * Amounts written with a symbol, for readSymbol only.
   *
   * Every phrase below is in a sample this repo keeps, and the parser records
   * each one by itself (scripts/test/repair/instant-alert-symbols.test.cjs
   * checks both). They run on text whose direction marks are gone and whose
   * runs of spaces are one plain space, so one space in a pattern is enough.
   * No \b stands next to ¤ or an accented letter: engines disagree there.
   */

  private val DIRECTION_MARK_RE = Regex(
    "[\\u061C\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]",
    RegexOption.IGNORE_CASE,
  )

  private val SPACES_RE = Regex("[ \\t\\u00A0\\u2007\\u202F]+", RegexOption.IGNORE_CASE)

  /**
   * The first amount written with a symbol.
   *
   * Groups 1 and 2 are the sign and the figure behind it ("$45.20",
   * "€1.234,56"). Groups 3 and 4 are the figure and the sign behind it
   * ("12,50 €"), which needs exactly two decimals and no digit after the sign:
   * "3301 12,50 €" and "12,50 € 3301" could each be read two ways.
   *
   * The last two lines match with no group filled. They catch what we cannot
   * be sure of (a masked figure, "$23.450", another currency's sign), so that
   * it is never passed over for a later number.
   */
  private val SYMBOL_AMOUNT_RE = Regex(
    "(?<![\\p{L}\\p{N}])((?:US|CA|AU|NZ|HK|NT|MX|A|C|R|S)?[$]|GH₵|[£€₦₱₺]) ?" +
      "([0-9]{1,3}(?:,[0-9]{3}){1,4}(?:\\.[0-9]{2})?|[0-9]{1,3}(?:\\.[0-9]{3}){1,4},[0-9]{2}|[0-9]{1,9}(?:[.,][0-9]{2})?)" +
      "(?![\\p{L}\\p{N}]|[.,'’][0-9])|" +
      "(?<![\\p{L}\\p{N}])(?<![0-9][.,' ])" +
      "([1-9][0-9]{0,2}(?:[. ][0-9]{3}){1,4},[0-9]{2}|[1-9][0-9]{0,2}(?:,[0-9]{3}){1,4}\\.[0-9]{2}|[0-9]{1,9}[.,][0-9]{2})" +
      " ?([€$])(?![\\p{L}\\p{N}]| ?[0-9])|" +
      "[$£€₹₦₩₺₫₱฿¥₵₽₴₸₼₾৳₪₡₲₭₮] ?[0-9*·•Xx]|" +
      "(?<![0-9.,])[0-9*·•][0-9*·•., ]{0,24}[$£€₹₦₩₺₫₱฿¥₵₽₴₸₼₾৳₪₡₲₭₮](?! ?[0-9])",
    RegexOption.IGNORE_CASE,
  )

  /**
   * Money out, in English. A phrase must open the text or a sentence, or follow
   * "Bank:". Transfers to a person are left out, because the app sends no
   * notice for those either (transferHint in charge-alert.ts).
   */
  private val SYMBOL_DEBIT_RE = Regex(
    "(?:^|[.!:;\\r\\n])[^\\p{L}\\p{N}¤]{0,8}(?:" +
      "you(?:['’]ve| have)? (?:(?:spent|paid|withdrew) ¤ at|made an? ¤ (?:transaction with|purchase at)|" +
      "made an? (?:atm withdrawal of ¤ on|debit card payment of ¤ at|online, phone, or mail transaction of ¤ with)|" +
      "made a purchase on card ending in [0-9]{4} for ¤ at)\\b|" +
      "(?:paid|spent) ¤ at\\b|¤ spent at\\b|" +
      "(?:debit card |card |contactless )?(?:purchase|payment) (?:of )?¤ at\\b|" +
      "(?:your )?(?:[\\p{L}]{2,12} ){0,3}card (?:ending (?:in )?[0-9]{4} )?(?:was used for (?:a purchase of )?|(?:was )?charged )¤ at\\b|" +
      "(?:an? )?(?:purchase of ¤ was (?:made|charged to your)|(?:atm )?withdrawal of ¤ was made)\\b|" +
      "an? ¤ (?:transaction|purchase) was made at\\b|an? ¤ debit card transaction to\\b|" +
      "¤ was withdrawn at an atm using your card\\b|atm withdrawal of ¤ from your account\\b|" +
      "¤ cash withdrawal(?! (?:fee|limit|charge))\\b|" +
      "(?:an? (?:debit )?(?:purchase|charge|transaction) of ¤ at|your purchase for ¤ at|an? ¤ transaction with) " +
      "(?:[^\\r\\n¤.!?]|[.](?! )){2,60}? (?:was (?:made|approved)|is greater than your)\\b|" +
      "your (?:(?:bill |bpay )payment of ¤|¤ (?:payment|direct debit)) to (?!your\\b)(?:(?!card\\b|credit\\b|loan\\b|savings\\b)" +
      "[^\\r\\n¤.!?]|[.](?! )){2,60}? was (?:sent|paid|completed|successful)\\b|" +
      "a direct debit of ¤ to (?!your\\b)(?:(?!card\\b|credit\\b|loan\\b|savings\\b)[^\\r\\n¤.!?]|[.](?! )){2,60}? has been paid from your\\b|" +
      "you(?:['’]ve| have)? paid ¤ to (?:[^\\r\\n¤.!?]|[.](?! )){2,60}? using contactless\\b|" +
      "card payment of ¤ to (?:(?!credit\\b|loan\\b|savings\\b)[^\\r\\n¤.!?]|[.](?! )){2,60}? using card ending\\b)",
    RegexOption.IGNORE_CASE,
  )

  /**
   * Money out in German, French, Spanish, Italian and Dutch. The text must be
   * this one sentence and nothing more: SYMBOL_REFUSE_RE only knows English,
   * so anything a bank adds after it keeps the banner silent. The words at the
   * start are the ones that would make it a refusal or a total.
   */
  private val SYMBOL_DEBIT_EU_RE = Regex(
    "^(?![^\\r\\n]* (?:nicht|non|niet|diese[nrs]?|seit|insgesamt|heute|gestern|im|in|au|ces?|cette|depuis|hier|est[ae]|desde|hoy|ayer|" +
      "quest[ao]|dal|oggi|ieri|ad|negli|deze|dit|sinds|vandaag|gisteren|ma|maar|poi|en (?:total|los|el|enero|febrero|marzo|abril|mayo|junio|" +
      "julio|agosto|septiembre|octubre|noviembre|diciembre))(?![\\p{L}\\p{N}]))(?:(?:crédit agricole|desjardins) ?: )?(?:" +
      "retrait dab de ¤ le [0-9/]{8,10}(?: à [0-9]{1,2}h[0-9]{2})?(?: sur le compte [*·•]{0,4}[0-9]{4})?(?:[.] solde disponible ?: [0-9., ]{1,16}€)?|" +
      "(?:hai pagato ¤ a|je hebt ¤ betaald aan) (?:[^\\r\\n¤.,!?:;]|[.](?! )){2,40}|" +
      "(?:du hast ¤ bei|achat de ¤ chez|compra con tarjeta [*·•]{0,4}[0-9]{4} de ¤ en|se ha cargado un recibo de ¤ de|betaling van ¤ aan) " +
      "(?:[^\\r\\n¤.,!?:;]|[.](?! )){2,40} (?:bezahlt|aceptada(?:[.] código de operación [0-9]{4,12})?|en tu cuenta(?: [\\p{L}]{2,20}){0,2}|is gelukt|" +
      "(?:effectué )?avec votre carte(?: [\\p{L}]{2,12}){0,2} se terminant par [0-9]{4}(?: le [0-9][0-9 :h/à-]{4,30})?)" +
      ")[^\\p{L}\\p{N}¤]{0,8}$",
    RegexOption.IGNORE_CASE,
  )

  /** Money in that has already reached the account or card. */
  private val SYMBOL_CREDIT_RE = Regex(
    "(?:^|[.!:;\\r\\n])[^\\p{L}\\p{N}¤]{0,8}" +
      "(?:(?:an? (?:refund|lodgement|(?:interac )?e-transfer)|your (?:refund|direct deposit)) of ¤|¤)" +
      "(?: from (?:[^\\r\\n¤.!?]|[.](?! )){2,60}?)? (?:has been|was) (?:automatically )?(?:credited|deposited) (?:to|into) " +
      "(?:your|card ending|account ending)\\b",
    RegexOption.IGNORE_CASE,
  )

  /**
   * What makes a phrase above untrue or unsafe: a question, a code, a refusal,
   * a return, a later date, a total over several payments, an offer or a link.
   *
   * Kept apart from REFUSE_RE, whose silence would also reach the UAE alerts
   * that carry "statement due on" under a real purchase. A shop whose name
   * holds one of these words gets no banner; the payment is still recorded.
   */
  private val SYMBOL_REFUSE_RE = Regex(
    "¤(?:[^\\r\\n.!?]|[.](?! )){0,120}[?]|\\b(?:did|do|have|are) you\\b|\\b(?:was|is) (?:this|that|it) you\\b|" +
      "\\b(?:reply|respond|text) (?:with )?(?:y|n|yes|no|1|2)\\b|\\bif (?:valid|authori[sz]ed|any dispute|(?:it|this) was you)\\b|" +
      "\\b(?:request(?:s|ed|ing)?|attempt(?:s|ed)?|tried|flagged|hold|held|progress|review|fraud|suspicious|unusual|noticed|" +
      "returned|refused|rejected|denied|void(?:ed)?|disputed|expired|stopped|unable|cannot|reversal|charge ?back|bounced|" +
      "mistake|dormant|restrict(?:ed|ions?)|suspended|frozen|approve|confirm|verify|accept|activate|" +
      "claim|eligible|entitled|owe|unlock(?:ed)?|congrats|offers?|reminder|statement|overdue|due|kyc|click|tap|" +
      "will|might|could|never share|scheduled|upcoming|mandate|standing order|auto-?pay|tomorrow|expected|waiting|requires?|" +
      "one[- ]time|pass ?(?:code|word)|pin)\\b|" +
      "\\b(?:card|account) (?:is|was|has been) (?:now )?locked\\b|\\bcould ?n[o'’]t\\b|\\bcan['’]t\\b|['’]ll\\b|" +
      "\\bcash back\\b(?! (?:visa|mastercard|world|card|credit|amex))|[0-9]% off\\b|" +
      "(?:\\bnot|n['’]t) (?:yet )?(?:been )?(?:made|sent|taken|left|approved|authori[sz]ed|accepted|go through|complete)\\b|" +
      "\\b(?:to|must|may) be\\b|\\bmay change\\b|\\bto deposit\\b|\\bback[.!]|\\bchecking (?:recent|some|your|this)\\b|\\bthe steps\\b|\\bthe form\\b|" +
      "\\b(?:provide|update|needs?) your\\b|\\bcancel,? (?:this|the|it|your|(?:please )?(?:call|dial|contact|ring))\\b|\\b(?:the|this|our|payment) link\\b|" +
      "\\bin error(?! ?[,.]? ?(?:please|contact))\\b|\\bdispute (?:was|has|raised|registered|logged|opened|filed)\\b|" +
      "\\bsome(?:one|body)\\b|\\bauthori[sz]ation\\b|\\bspend (?:another |over |at least |up to )?[$£€0-9]|" +
      "\\border (?:id|no|number)\\b|\\border ?#|(?<!\\b(?:biller|merchant|branch|sort|reference) )\\bcode\\b:? ?(?:is )?[0-9]{4}|" +
      "\\b(?:today|yesterday|so far|in total|on average|weekly|monthly|summary|since|during|between|across|" +
      "(?:this|last|past|next|per|each|every|a) (?:[0-9]{1,3} )?(?:day|week|month|year)s?|over [0-9]{1,3} (?:weeks|months|payments)|" +
      "at (?:[0-9]{1,3} )?(?:merchants|shops|stores|places|retailers|restaurants|supermarkets)|" +
      "in (?:january|february|march|april|may|june|july|august|september|october|november|december|20[0-9]{2}))\\b|" +
      "https?://|\\bwww\\.|\\b(?!amzn\\.com/bi)[a-z0-9][a-z0-9-]{0,62}\\.[a-z]{2,24}/[a-z0-9_-]",
    RegexOption.IGNORE_CASE,
  )

  /** The shop, looked for only in the text after the amount. */
  private val SYMBOL_MERCHANT_RE = Regex(
    "(?:^ (?:betaald )?(?:bei|an|aan|chez|a|en|de)|\\b(?:at|to|with|from)) " +
      "(?!(?:an?|my|your|the|our|card|account|acct|apple pay|google pay)\\b)" +
      "([\\p{L}\\p{N}][\\p{L}\\p{N} &'’./+-]{1,40}?)" +
      "(?= (?:on|at|was|has|is|made|from|with|using|for|via|exceeded|bezahlt|effectué|avec|aceptada|en)(?![\\p{L}\\p{N}])|" +
      " ?[#*(,;:!?|®™]|[.](?: |$)|[\\r\\n]|$)",
    RegexOption.IGNORE_CASE,
  )

  /** Four digits beside a card or account word. Amex's five are left out. */
  private val SYMBOL_LAST4_RE = Regex(
    "(?:(?:card|a/?c|acct?|account)\\b[^0-9.!?\\r\\n¤]{0,24}|\\bending (?:in )?)([0-9]{4})(?![0-9])",
    RegexOption.IGNORE_CASE,
  )

  /**
   * Senders no bank answers for: none at all, a full phone number, an e-mail
   * address, or a word such as INFO. The parser holds the same ones back
   * (isUnverifiedAlertSender). Bank names and short codes pass.
   */
  private val UNVERIFIED_SENDER_RE = Regex(
    "^$|@|^[+]?[0-9 ().-]{7,}$|" +
      "^(?:[A-Z]{2}-)?(?:infos?|alerts?|notice|notify|sms|msg|message|verify|secure|security|service|support|update|bank|banking)(?:-[A-Z])?$",
    RegexOption.IGNORE_CASE,
  )
}
