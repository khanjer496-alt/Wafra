package expo.modules.notificationreader

import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.util.concurrent.Executors

/**
 * Captures bank-app transaction notifications (banks are shifting from SMS to
 * push alerts). Only bounded notifications whose text contains a supported
 * money marker are retained as candidates. Entries go to a small, expiring
 * AndroidKeyStore-encrypted queue that the app acknowledges only after its
 * ledger/review write is durable.
 */
class BankNotificationListenerService : NotificationListenerService() {
  override fun onNotificationPosted(sbn: StatusBarNotification) {
    capture(sbn)
  }

  /**
   * Sweep whatever is already in the shade the moment access is granted.
   *
   * Without this, turning the permission on captured nothing that had already
   * arrived — a charge from an hour ago was unreachable even though its
   * notification was still sitting there, and there is no other record of it
   * because the bank never sent an SMS. A user granted access specifically to
   * recover a transaction and got nothing back.
   *
   * Only what is still posted can be read; anything swiped away is gone for
   * good. This also runs after every reboot and whenever Android restarts the
   * service, which is exactly when re-reading is free — the dedupe on drain
   * already handles seeing the same notification twice.
   */
  override fun onListenerConnected() {
    connected = this
    // Android may reconnect the listener while Wafra is launching. Queue
    // recovery decrypts device-bound rows and can be slow on some KeyStore/OEM
    // combinations, so never perform it inline on the listener callback thread.
    scheduleSweep()
  }

  /**
   * Android can drop the listener on its own. While bank-app alerts are being
   * recorded, ask for it back; onListenerConnected() then reads what is still
   * in the shade. Android does nothing if the user took the access away.
   */
  override fun onListenerDisconnected() {
    if (connected === this) connected = null
    try {
      if (NotificationCapturePolicy.isEnabled(applicationContext)) {
        requestRebind(ComponentName(applicationContext, BankNotificationListenerService::class.java))
      }
    } catch (_: Exception) {
      // The next bank text or the next time Wafra is opened asks again.
    }
  }

  private fun sweepActiveNotifications() {
    try {
      activeNotifications?.forEach { capture(it) }
    } catch (_: Exception) {
      // A listener that dies on connect never captures anything again.
    }
  }

  private fun scheduleSweep() {
    recoveryExecutor.execute {
      if (connected !== this) return@execute
      sweepActiveNotifications()
    }
  }

  private fun capture(sbn: StatusBarNotification, wakeAfterAppend: Boolean = true) {
    val adcb = sbn.packageName == "com.adcb.nexgen" || sbn.packageName == "com.adcb.bank"
    try {
      if (sbn.packageName == packageName) return
      if (!NotificationCapturePolicy.isEnabled(this)) return
      if (TrustedBankNotificationPackages.isMessagingApp(this, sbn.packageName)) return
      recordAdmission("active", adcb)
      // A group summary restates its children, each of which is posted (and
      // captured) on its own; reading it re-captured whichever older alert it
      // summarised every time the group was re-posted. Skip it only while a
      // child is actually visible: an app that posts a summary alone, or
      // whose child was already dismissed, would otherwise lose the alert.
      if ((sbn.notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0 &&
          summaryHasVisibleChild(sbn)) {
        recordAdmission("groupSummary", adcb)
        return
      }
      val extras = sbn.notification.extras
      val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: ""
      val trustedPackage = TrustedBankNotificationPackages.isTrusted(this, sbn.packageName)
      // An app that is a bank, a card or a wallet by its own name writes money
      // the way its country does ("25,40 ლარი", "1 200 сом"), which no list
      // here can hold. For it a figure is enough; the real parser decides.
      // Not in a running notice, whose figure changes all the time: the progress
      // of an upload, a live price, a timer. That one still has to show money.
      val running = (sbn.notification.flags and
        (Notification.FLAG_ONGOING_EVENT or Notification.FLAG_FOREGROUND_SERVICE)) != 0 ||
        extras.getInt(Notification.EXTRA_PROGRESS_MAX, 0) > 0 ||
        extras.getBoolean(Notification.EXTRA_PROGRESS_INDETERMINATE, false)
      val financeApp = !trustedPackage && !running &&
        TrustedBankNotificationPackages.isFinanceApp(this, sbn.packageName)
      // Banks do not all populate EXTRA_TEXT. Some OEM-rendered notifications
      // put the visible body in BIG_TEXT, TEXT_LINES or SUB_TEXT instead. Read
      // the same bounded textual surfaces Android itself renders so a visible
      // ADCB charge cannot be dropped merely because it chose another standard
      // Notification field.
      val textCandidates = mutableListOf<String>()
      fun addText(value: Any?, depth: Int = 0) {
        if (value == null || depth > MAX_TEXT_NESTING || textCandidates.size >= MAX_TEXT_CANDIDATES) return
        when (value) {
          is CharSequence -> {
            val candidate = value.toString().trim()
            if (candidate.isNotEmpty() && candidate.length <= MAX_TEXT_CHARS &&
                !textCandidates.contains(candidate)) {
              textCandidates.add(candidate)
            }
          }
          is Bundle -> value.keySet().take(MAX_NESTED_KEYS).forEach { key ->
            addText(value.get(key), depth + 1)
          }
          is Array<*> -> value.take(MAX_NESTED_KEYS).forEach { addText(it, depth + 1) }
          is Iterable<*> -> value.take(MAX_NESTED_KEYS).forEach { addText(it, depth + 1) }
        }
      }

      // Public single-posting fields first, BIG_TEXT then TEXT: together they
      // are the body of ordinary and BigTextStyle notifications on AOSP and
      // most OEMs, and they describe THIS posting.
      addText(extras.getCharSequence(Notification.EXTRA_BIG_TEXT))
      addText(extras.getCharSequence(Notification.EXTRA_TEXT))
      val preferredCandidates = textCandidates.toList()
      addText(extras.getCharSequence(Notification.EXTRA_SUB_TEXT))
      addText(extras.getCharSequence(Notification.EXTRA_INFO_TEXT))
      addText(extras.getCharSequence(Notification.EXTRA_SUMMARY_TEXT))
      addText(extras.getCharSequence(Notification.EXTRA_TITLE_BIG))
      addText(sbn.notification.tickerText)

      // InboxStyle lines and MessagingStyle messages are different: they are a
      // running history, so an update re-posts every older alert with it.
      // Choosing the longest of them re-captured an old charge whenever it
      // happened to be worded longer than the new one. They are read only as
      // a fallback when no single-posting field carries an amount, and only
      // the one entry NotificationTextSurfaces.newest() can identify — never
      // historic messages, which are context by definition.
      val conversationSurfaces = conversationTexts(
        extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES),
        extras.get(Notification.EXTRA_MESSAGES),
        extras.get(Notification.EXTRA_HISTORIC_MESSAGES),
      )
      val newestConversationText = newestConversationText(
        extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES),
        extras.get(Notification.EXTRA_MESSAGES),
      )

      // ColorOS/OxygenOS bank notifications can render the visible transaction
      // from a vendor text/message extra instead of EXTRA_TEXT/BIG_TEXT. For an
      // exact curated bank package we can safely inspect bounded textual extras
      // whose key itself says it is display text. Unknown Play apps do NOT get
      // this broader surface; they still need the ordinary money gate below.
      // The standard conversation keys are excluded: their key names look like
      // text, and sweeping them here would reintroduce every older message.
      val standardCandidateCount = textCandidates.size
      if (trustedPackage) {
        extras.keySet()
          .asSequence()
          .filter { key -> !CONVERSATION_EXTRA_KEYS.contains(key) }
          .filter { key -> looksLikeTextExtraKey(key) }
          .take(MAX_EXTRA_KEYS)
          .forEach { key -> addText(extras.get(key)) }
      }
      // Every package gets this fallback: an unknown app's row still needs the
      // money gate below and a verified parse, and is Review-first otherwise.
      if (newestConversationText != null &&
          textCandidates.none { MONEY_RE.containsMatchIn(it) }) {
        recordAdmission("conversationFallback", adcb)
        addText(newestConversationText)
      }
      // ColorOS can expose several populated standard fields for the same
      // notification. ADCB's first non-blank field is not necessarily the
      // visible charge body. Prefer BIG_TEXT then TEXT when they carry a money
      // amount; otherwise the longest bounded field that does; otherwise
      // retain the old first-nonblank fallback.
      val nonBlankTextCandidates = textCandidates.filter { it.isNotBlank() }
      val moneyCandidate = preferredCandidates.firstOrNull { MONEY_RE.containsMatchIn(it) }
        ?: nonBlankTextCandidates
          .filter { MONEY_RE.containsMatchIn(it) }
          .maxByOrNull { it.length }
        ?: if (financeApp) {
          preferredCandidates.firstOrNull { TrustedBankNotificationPackages.holdsFigure(it) }
            ?: nonBlankTextCandidates.firstOrNull { TrustedBankNotificationPackages.holdsFigure(it) }
        } else null
      if (moneyCandidate != null && textCandidates.indexOf(moneyCandidate) >= standardCandidateCount) {
        recordAdmission("extendedMoneySurface", adcb)
      }
      val contextCandidate = nonBlankTextCandidates
        .filter { candidate ->
          candidate != moneyCandidate && !MONEY_RE.containsMatchIn(candidate) &&
            POSTING_CONTEXT_RE.containsMatchIn(candidate)
        }
        .maxByOrNull { it.length }
      val reconstructed = if (trustedPackage && moneyCandidate != null &&
          !POSTING_CONTEXT_RE.containsMatchIn(moneyCandidate) && contextCandidate != null) {
        listOf(contextCandidate, moneyCandidate).distinct().joinToString(" ")
      } else null
      if (reconstructed != null && reconstructed.length <= MAX_TEXT_CHARS) {
        recordAdmission("composedMoneySurface", adcb)
      }
      val composite = nonBlankTextCandidates.distinct().joinToString("\n")
      val text = reconstructed?.takeIf { it.length <= MAX_TEXT_CHARS }
        ?: moneyCandidate
        ?: composite.takeIf { trustedPackage && it.length <= MAX_TEXT_CHARS && it.isNotBlank() }
        ?: nonBlankTextCandidates.firstOrNull()
        ?: ""
      // A bank alert is short. Refuse pathological payloads rather than
      // truncating them into a different message or allowing another app to
      // fill the encrypted queue with multi-megabyte notifications.
      if (title.length > MAX_TITLE_CHARS || text.length > MAX_TEXT_CHARS) {
        recordAdmission("tooLong", adcb)
        return
      }
      // Security rejection considers every textual surface, not only the one
      // selected for parsing, so an OTP/security warning cannot be hidden in a
      // secondary Android notification field — including the conversation
      // history that is otherwise no longer read for parsing.
      val body = (listOf(title) + nonBlankTextCandidates + conversationSurfaces)
        .joinToString(" ").trim()
      if (body.isEmpty()) {
        recordAdmission("emptyBody", adcb)
        return
      }
      recordAdmission("body", adcb)
      if (SensitiveNotificationFilter.shouldReject(body)) {
        recordAdmission("securityRejected", adcb)
        return
      }
      recordAdmission("securityPassed", adcb)
      // Resolve package trust before applying the cheap money heuristic. Exact
      // curated bank packages already crossed Android's package-identity boundary
      // and the security filter above; their wording belongs to the real parser,
      // not this deliberately incomplete native regex. ADCB, for example, can
      // render a real charge in a standard Notification field whose currency
      // formatting does not match MONEY_RE. Dropping it here made the parser
      // impossible to improve because JS never saw the encrypted candidate.
      //
      // Unknown Google Play financial candidates remain review-only and still
      // require MONEY_RE. That keeps arbitrary apps from filling the bounded
      // encrypted queue merely by using financial vocabulary. An app that is a
      // bank or a wallet by name needs a figure in the alert, nothing more.
      val sourceClass = TrustedBankNotificationPackages.sourceClass(this, sbn.packageName, body)
      if (sourceClass == null) {
        recordAdmission("sourceRejected", adcb)
        return
      }
      recordAdmission("sourcePassed", adcb)
      if (sourceClass != TrustedBankNotificationPackages.SOURCE_TRUSTED_BANK &&
          !MONEY_RE.containsMatchIn("$title $text") &&
          !(financeApp && TrustedBankNotificationPackages.holdsFigure("$title $text"))) {
        recordAdmission("moneyRejected", adcb)
        // A visible charge alert that fails this gate has two shapes, and they
        // need opposite fixes, so say which one happened. Structural facts
        // about text already in memory — no amount, merchant, account, title
        // or message text is recorded, only counters, cleared on every
        // diagnostics read.
        //
        //   currency word AND digit present -> the text reached us but the two
        //     are not adjacent the way MONEY_RE requires (e.g. a non-breaking
        //     space, which Java's \s does not match).
        //   neither present -> the body never reached us: custom RemoteViews,
        //     so the standard extras carry only the title.
        if (MONEY_CURRENCY_WORD_RE.containsMatchIn(body)) recordAdmission("mrCurrencyWord", adcb)
        if (DIGIT_RE.containsMatchIn(body)) recordAdmission("mrDigit", adcb)
        if (nonBlankTextCandidates.isEmpty()) recordAdmission("mrNoTextField", adcb)
        return
      }
      if (sourceClass == TrustedBankNotificationPackages.SOURCE_TRUSTED_BANK &&
          !MONEY_RE.containsMatchIn("$title $text")) {
        recordAdmission("moneyHeuristicBypassed", adcb)
      }
      recordAdmission("moneyPassed", adcb)

      recordAdmission("appendAttempted", adcb)

      val appendResult = NotificationCaptureStore.append(
        context = this,
        pkg = sbn.packageName,
        title = title,
        text = text,
        ts = sbn.postTime,
      )
      if (appendResult != "appended" && appendResult != "repaired") {
        recordAdmission(appendResult, adcb)
        return
      }
      recordAdmission(if (appendResult == "repaired") "appendRepaired" else "appendSucceeded", adcb)
      // Source-free wake-up only. The encrypted queue remains the source of
      // truth, and a backgrounded/killed JS runtime simply catches up on resume.
      if (wakeAfterAppend) {
        NotificationReaderModule.notifyQueueChanged()
        scheduleHeadlessCapture(sbn.postTime)
      }
    } catch (_: Exception) {
      recordAdmission("exception", adcb)
      // Never crash the listener; a dropped notification is recoverable, a
      // dead listener is not.
    }
  }

  /**
   * Whether a non-summary child of [summary]'s group is still visible. A
   * failed read counts as "no": the summary is then captured rather than
   * silently dropped.
   */
  private fun summaryHasVisibleChild(summary: StatusBarNotification): Boolean {
    val active = try { activeNotifications?.toList() ?: emptyList() }
    catch (_: Exception) { return false }
    return NotificationTextSurfaces.summaryHasVisibleChild(
      summary.key,
      summary.groupKey,
      active.map {
        NotificationTextSurfaces.Member(
          it.key,
          it.groupKey,
          (it.notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0,
        )
      },
    )
  }

  /**
   * Refresh only Android notifications that already have an encrypted queue
   * identity. This keeps ordinary drains self-healing after an extractor
   * upgrade without putting the full notification shade back on the hot path.
   */
  private fun refreshQueuedVisible(): Int {
    val queued = try { NotificationCaptureStore.retainedIdentities(this) }
    catch (_: Exception) { return 0 }
    if (queued.isEmpty()) return 0
    val active = try { activeNotifications?.toList() ?: emptyList() }
    catch (_: Exception) { return 0 }
    var matched = 0
    for (notification in active) {
      if (!queued.contains(notification.packageName to notification.postTime)) continue
      matched += 1
      // The current getCaptured() call is already going to drain the queue.
      // Do not recursively schedule another JS/headless drain for a repaired row.
      capture(notification, wakeAfterAppend = false)
    }
    return matched
  }

  /** Source-free count only; performs no extraction or queue mutation. */
  private fun queuedVisibleMatchCount(): Int {
    val queued = try { NotificationCaptureStore.retainedIdentities(this) }
    catch (_: Exception) { return 0 }
    if (queued.isEmpty()) return 0
    val active = try { activeNotifications?.toList() ?: emptyList() }
    catch (_: Exception) { return 0 }
    return active.count { notification ->
      queued.contains(notification.packageName to notification.postTime)
    }
  }

  private fun scheduleHeadlessCapture(observedAt: Long) {
    // Android can temporarily mark a process as foreground-important while it
    // delivers this listener callback even when no Wafra Activity is visible.
    // Always issue the event wake; JS AppState is the authoritative UI check
    // and exits immediately when the mounted app already owns the live drain.
    try {
      startService(
        Intent()
          .setClassName(packageName, LIVE_CAPTURE_SERVICE)
          .putExtra("source", LIVE_CAPTURE_SOURCE)
          .putExtra("observedAt", observedAt),
      )
    } catch (_: Exception) {
      // The encrypted native row remains available for foreground recovery.
    }
  }

  companion object {
    @Volatile private var connected: BankNotificationListenerService? = null
    private val diagnosticLock = Any()
    private val admissionCounts = mutableMapOf<String, Int>()
    private val adcbAdmissionCounts = mutableMapOf<String, Int>()

    private const val LIVE_CAPTURE_SERVICE = "expo.modules.smsreader.LiveCaptureHeadlessService"
    private const val LIVE_CAPTURE_SOURCE = "push"

    private fun recordAdmission(stage: String, adcb: Boolean) = synchronized(diagnosticLock) {
      admissionCounts[stage] = (admissionCounts[stage] ?: 0) + 1
      if (adcb) adcbAdmissionCounts[stage] = (adcbAdmissionCounts[stage] ?: 0) + 1
    }

    fun resetAdmissionDiagnostics() = synchronized(diagnosticLock) {
      admissionCounts.clear()
      adcbAdmissionCounts.clear()
    }

    fun admissionDiagnostics(): Map<String, Any> = synchronized(diagnosticLock) {
      mapOf(
        "admissionCounts" to admissionCounts.toMap(),
        "adcbAdmissionCounts" to adcbAdmissionCounts.toMap(),
      )
    }

    /** Explicit recovery waits for the connected listener's sweep to finish. */
    fun sweepConnected() { connected?.sweepActiveNotifications() }

    /** Automatic lifecycle recovery must never block the caller on KeyStore work. */
    fun scheduleSweepConnected() { connected?.scheduleSweep() }

    /** Cheap ordinary-drain repair for rows already in the encrypted queue. */
    fun refreshQueuedVisible(): Int = connected?.refreshQueuedVisible() ?: 0

    /** Source-free diagnostic count for exact queued rows still visible. */
    fun queuedVisibleMatchCount(): Int = connected?.queuedVisibleMatchCount() ?: 0

    /**
     * Foreground recovery for OEMs that granted access but later killed the
     * listener process. If connected, recover shade alerts immediately. If not,
     * ask Android to bind the listener again; onListenerConnected() performs the
     * sweep as soon as the system completes that bind.
     */
    fun sweepOrRequestRebind(context: Context): Boolean {
      val listener = connected
      if (listener != null) {
        listener.sweepActiveNotifications()
        return true
      }
      try {
        requestRebind(ComponentName(context, BankNotificationListenerService::class.java))
      } catch (_: Exception) {
        // The next Android lifecycle callback or app foreground can retry.
      }
      return false
    }

    /** Whether Android has actually bound the listener process right now. */
    fun isConnected(): Boolean = connected != null

    /** Source-free visibility snapshot for Settings diagnostics. */
    fun visibilityDiagnostics(context: Context): Map<String, Any> {
      val listener = connected ?: return mapOf(
        "listenerConnected" to false,
        "activeNotificationCount" to 0,
        "trustedBankVisibleCount" to 0,
        "adcbVisible" to false,
        "adcbActiveCount" to 0,
      )
      val active = try { listener.activeNotifications?.toList() ?: emptyList() }
      catch (_: Exception) { emptyList() }
      return mapOf(
        "listenerConnected" to true,
        "activeNotificationCount" to active.size,
        "trustedBankVisibleCount" to active.count {
          TrustedBankNotificationPackages.isTrusted(context, it.packageName)
        },
        "adcbVisible" to active.any {
          it.packageName == "com.adcb.nexgen" || it.packageName == "com.adcb.bank"
        },
        "adcbActiveCount" to active.count {
          it.packageName == "com.adcb.nexgen" || it.packageName == "com.adcb.bank"
        },
      )
    }

    private const val MAX_TITLE_CHARS = 512
    private const val MAX_TEXT_CHARS = 4096
    private const val MAX_TEXT_CANDIDATES = 32
    private const val MAX_EXTRA_KEYS = 64
    private const val MAX_NESTED_KEYS = 16
    private const val MAX_TEXT_NESTING = 2
    private val recoveryExecutor = Executors.newSingleThreadExecutor { runnable ->
      Thread(runnable, "wafra-notification-recovery").apply { isDaemon = true }
    }

    /** Standard history-bearing extras, read only through the helpers below. */
    private val CONVERSATION_EXTRA_KEYS = setOf(
      Notification.EXTRA_TEXT_LINES,
      Notification.EXTRA_MESSAGES,
      Notification.EXTRA_HISTORIC_MESSAGES,
    )
    // MessagingStyle keeps at most 25 messages; read the newest end of it.
    private const val MAX_CONVERSATION_ENTRIES = 25
    // Bundle keys of android.app.Notification.MessagingStyle.Message.
    private const val MESSAGE_TEXT_KEY = "text"
    private const val MESSAGE_TIME_KEY = "time"

    private fun boundedText(value: CharSequence?): String? =
      value?.toString()?.trim()?.takeIf { it.isNotEmpty() && it.length <= MAX_TEXT_CHARS }

    private fun textLines(value: Array<out CharSequence?>?): List<String> =
      value?.toList()?.takeLast(MAX_CONVERSATION_ENTRIES)?.mapNotNull { boundedText(it) } ?: emptyList()

    private fun messages(value: Any?): List<NotificationTextSurfaces.Message> {
      val items: List<Any?> = when (value) {
        is Array<*> -> value.toList()
        is Iterable<*> -> value.toList()
        else -> return emptyList()
      }
      return items.takeLast(MAX_CONVERSATION_ENTRIES).mapNotNull { item ->
        val bundle = item as? Bundle ?: return@mapNotNull null
        val text = boundedText(bundle.getCharSequence(MESSAGE_TEXT_KEY)) ?: return@mapNotNull null
        NotificationTextSurfaces.Message(bundle.getLong(MESSAGE_TIME_KEY, 0L), text)
      }
    }

    /** Every conversation entry, for the security filter only. */
    private fun conversationTexts(
      lines: Array<out CharSequence?>?,
      current: Any?,
      historic: Any?,
    ): List<String> =
      textLines(lines) + messages(current).map { it.text } + messages(historic).map { it.text }

    /** The one entry that describes the posting that triggered this update. */
    private fun newestConversationText(lines: Array<out CharSequence?>?, current: Any?): String? =
      NotificationTextSurfaces.newest(textLines(lines), messages(current)) { MONEY_RE.containsMatchIn(it) }

    private fun looksLikeTextExtraKey(key: String): Boolean {
      val normalized = key.lowercase()
      return normalized.contains("text") ||
        normalized.contains("message") ||
        normalized.contains("summary") ||
        normalized.contains("title") ||
        normalized.contains("content") ||
        normalized.contains("body") ||
        normalized.contains("info")
    }

    // Arabic writes the currency on either side of the figure and spells it
    // out ("150.00 درهم"), so a bank app posting in Arabic passed none of the
    // prefix-only tests and every one of its notifications was dropped here,
    // before anything downstream could see it.
    private val POSTING_CONTEXT_RE = Regex(
      "(?:\\b(?:credit|debit|covered|prepaid|charge)\\s*card\\b|" +
        "\\bcard\\b|\\b(?:purchase|used|spent|debited|credited|transferred|transfer|" +
        "withdraw(?:al)?|payment|paid|refund(?:ed)?|cashback)\\b)",
      RegexOption.IGNORE_CASE,
    )

    // Which currencies and symbols count as "money" for the native admission
    // gate. Case-insensitive only for the legacy Gulf/regional codes (which
    // always were); every other ISO 4217 code is UPPER CASE only, so ordinary
    // words ("all 3 items", "top 10 deals", "try 5 times") are never admitted
    // by the codes added later. Letter-led symbols (Rs, RM, Kč, S/ ...) must
    // not be glued to a preceding word, digit or path, and a code after a
    // figure needs a word end. Still only a cheap superset gate: the JS parser
    // decides. Bank apps also concatenate code and amount (ADCB posts
    // AED181.00), so the gap before the figure may be empty. The ISO list is
    // checked against CURRENCY_MINOR_UNITS by scripts/test/kotlin-regex.test.js;
    // keep both copies byte-identical.
    val MONEY_RE = Regex(
      "(?:AED|Dhs?|SAR|SR|QAR|KWD|BHD|OMR|EGP|INR|PKR|PHP|USD|EUR|GBP|CAD|AUD|JPY|CNY|CHF|TRY|GHS|د\\.إ|ر\\.س|درهم|ريال)[\\s\\u00A0\\u2007\\u202F\\u061C\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]*[0-9\\u0660-\\u0669\\u06F0-\\u06F9\\u0966-\\u096F\\u09E6-\\u09EF\\u0E50-\\u0E59\\u1040-\\u1049\\uFF10-\\uFF19]" +
      "|(?<![\\p{L}\\p{N}/_])(?-i:AED|AFN|ALL|AMD|AOA|ARS|AUD|AWG|AZN|BAM|BBD|BDT|BHD|BIF|BMD|BND|BOB|BOV|BRL|BSD|BTN|BWP|BYN|BZD|CAD|CDF|CHE|CHF|CHW|CLF|CLP|CNY|COP|COU|CRC|CUP|CVE|CZK|DJF|DKK|DOP|DZD|EGP|ERN|ETB|EUR|FJD|FKP|GBP|GEL|GHS|GIP|GMD|GNF|GTQ|GYD|HKD|HNL|HTG|HUF|IDR|ILS|INR|IQD|IRR|ISK|JMD|JOD|JPY|KES|KGS|KHR|KMF|KPW|KRW|KWD|KYD|KZT|LAK|LBP|LKR|LRD|LSL|LYD|MAD|MDL|MGA|MKD|MMK|MNT|MOP|MRU|MUR|MVR|MWK|MXN|MXV|MYR|MZN|NAD|NGN|NIO|NOK|NPR|NZD|OMR|PAB|PEN|PGK|PHP|PKR|PLN|PYG|QAR|RON|RSD|RUB|RWF|SAR|SBD|SCR|SDG|SEK|SGD|SHP|SLE|SOS|SRD|SSP|STN|SVC|SYP|SZL|THB|TJS|TMT|TND|TOP|TRY|TTD|TWD|TZS|UAH|UGX|USD|USN|UYI|UYU|UYW|UZS|VED|VES|VND|VUV|WST|XAD|XAF|XCD|XCG|XOF|XPF|YER|ZAR|ZMW|ZWG)[\\s\\u00A0\\u2007\\u202F\\u061C\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]*[0-9\\u0660-\\u0669\\u06F0-\\u06F9\\u0966-\\u096F\\u09E6-\\u09EF\\u0E50-\\u0E59\\u1040-\\u1049\\uFF10-\\uFF19]" +
      "|[\\u0024£€₹₦₩₺₫₱฿¥₵₽₴₸₼₾৳₪₡₲₭₮][\\s\\u00A0\\u2007\\u202F\\u061C\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]*[0-9\\u0660-\\u0669\\u06F0-\\u06F9\\u0966-\\u096F\\u09E6-\\u09EF\\u0E50-\\u0E59\\u1040-\\u1049\\uFF10-\\uFF19]" +
      "|(?<![\\p{L}\\p{N}/_])(?-i:Rs|RS|Rp|RP|Tk|TK|RM|TL|Ksh|KSh|KSH|Tsh|TSh|TSH|USh|USH|kr|Kr|KR|Kč|Kc|KC|zł|zl|ZL|Ft|S/|GH₵)\\.?[\\s\\u00A0\\u2007\\u202F\\u061C\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]*[0-9\\u0660-\\u0669\\u06F0-\\u06F9\\u0966-\\u096F\\u09E6-\\u09EF\\u0E50-\\u0E59\\u1040-\\u1049\\uFF10-\\uFF19]" +
      "|(?:د\\.ك|د\\.ب|ر\\.ع|ر\\.ق|د\\.أ|ج\\.م|جنيه|جم|港幣|港币|港元|新台幣|新台币|台幣|台币|人民幣|人民币|日圓|日元|บาท)[\\s\\u00A0\\u2007\\u202F\\u061C\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]*[0-9\\u0660-\\u0669\\u06F0-\\u06F9\\u0966-\\u096F\\u09E6-\\u09EF\\u0E50-\\u0E59\\u1040-\\u1049\\uFF10-\\uFF19]" +
      "|[0-9\\u0660-\\u0669\\u06F0-\\u06F9\\u0966-\\u096F\\u09E6-\\u09EF\\u0E50-\\u0E59\\u1040-\\u1049\\uFF10-\\uFF19][\\s\\u00A0\\u2007\\u202F\\u061C\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]*(?:د\\.إ|ر\\.س|درهم|ريال|د\\.ك|د\\.ب|ر\\.ع|ر\\.ق|د\\.أ|ج\\.م|جنيه|جم)" +
      "|[0-9\\u0660-\\u0669\\u06F0-\\u06F9\\u0966-\\u096F\\u09E6-\\u09EF\\u0E50-\\u0E59\\u1040-\\u1049\\uFF10-\\uFF19][\\s\\u00A0\\u2007\\u202F\\u061C\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]*(?-i:AED|AFN|ALL|AMD|AOA|ARS|AUD|AWG|AZN|BAM|BBD|BDT|BHD|BIF|BMD|BND|BOB|BOV|BRL|BSD|BTN|BWP|BYN|BZD|CAD|CDF|CHE|CHF|CHW|CLF|CLP|CNY|COP|COU|CRC|CUP|CVE|CZK|DJF|DKK|DOP|DZD|EGP|ERN|ETB|EUR|FJD|FKP|GBP|GEL|GHS|GIP|GMD|GNF|GTQ|GYD|HKD|HNL|HTG|HUF|IDR|ILS|INR|IQD|IRR|ISK|JMD|JOD|JPY|KES|KGS|KHR|KMF|KPW|KRW|KWD|KYD|KZT|LAK|LBP|LKR|LRD|LSL|LYD|MAD|MDL|MGA|MKD|MMK|MNT|MOP|MRU|MUR|MVR|MWK|MXN|MXV|MYR|MZN|NAD|NGN|NIO|NOK|NPR|NZD|OMR|PAB|PEN|PGK|PHP|PKR|PLN|PYG|QAR|RON|RSD|RUB|RWF|SAR|SBD|SCR|SDG|SEK|SGD|SHP|SLE|SOS|SRD|SSP|STN|SVC|SYP|SZL|THB|TJS|TMT|TND|TOP|TRY|TTD|TWD|TZS|UAH|UGX|USD|USN|UYI|UYU|UYW|UZS|VED|VES|VND|VUV|WST|XAD|XAF|XCD|XCG|XOF|XPF|YER|ZAR|ZMW|ZWG|SR|Dhs?|DHS?|Rs|RS|Rp|RP|Tk|TK|RM|TL|Ksh|KSh|KSH|Tsh|TSh|TSH|USh|USH|kr|Kr|KR|Kč|Kc|KC|zł|zl|ZL|Ft|GH₵|đồng|đ)(?![\\p{L}\\p{N}])" +
      "|[0-9\\u0660-\\u0669\\u06F0-\\u06F9\\u0966-\\u096F\\u09E6-\\u09EF\\u0E50-\\u0E59\\u1040-\\u1049\\uFF10-\\uFF19][\\s\\u00A0\\u2007\\u202F\\u061C\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]*(?:[£€₹₦₩₺₫₱฿¥₵₽₴₸₼₾৳₪₡₲₭₮\\u0024]|円|원|元|港幣|港币|港元|新台幣|新台币|台幣|台币|人民幣|人民币|日圓|日元|บาท)",
      RegexOption.IGNORE_CASE
    )

    /**
     * Diagnostics only. Neither of these ever admits or rejects a
     * notification — they are read solely to describe a `moneyRejected`
     * verdict, after MONEY_RE has already decided, so widening or narrowing
     * them cannot change what the app captures.
     *
     * The currency list is deliberately a second copy rather than a shared
     * constant: MONEY_RE's source string is compared byte-for-byte against
     * the SMS gate by scripts/test/kotlin-regex.test.js, and factoring it out
     * would replace that literal with a variable name and silently defeat the
     * comparison that keeps the two gates from drifting apart.
     */
    private val MONEY_CURRENCY_WORD_RE = Regex(
      "(?-i:AED|AFN|ALL|AMD|AOA|ARS|AUD|AWG|AZN|BAM|BBD|BDT|BHD|BIF|BMD|BND|BOB|BOV|BRL|BSD|BTN|BWP|BYN|BZD|CAD|CDF|CHE|CHF|CHW|CLF|CLP|CNY|COP|COU|CRC|CUP|CVE|CZK|DJF|DKK|DOP|DZD|EGP|ERN|ETB|EUR|FJD|FKP|GBP|GEL|GHS|GIP|GMD|GNF|GTQ|GYD|HKD|HNL|HTG|HUF|IDR|ILS|INR|IQD|IRR|ISK|JMD|JOD|JPY|KES|KGS|KHR|KMF|KPW|KRW|KWD|KYD|KZT|LAK|LBP|LKR|LRD|LSL|LYD|MAD|MDL|MGA|MKD|MMK|MNT|MOP|MRU|MUR|MVR|MWK|MXN|MXV|MYR|MZN|NAD|NGN|NIO|NOK|NPR|NZD|OMR|PAB|PEN|PGK|PHP|PKR|PLN|PYG|QAR|RON|RSD|RUB|RWF|SAR|SBD|SCR|SDG|SEK|SGD|SHP|SLE|SOS|SRD|SSP|STN|SVC|SYP|SZL|THB|TJS|TMT|TND|TOP|TRY|TTD|TWD|TZS|UAH|UGX|USD|USN|UYI|UYU|UYW|UZS|VED|VES|VND|VUV|WST|XAD|XAF|XCD|XCG|XOF|XPF|YER|ZAR|ZMW|ZWG)|AED|Dhs?|SAR|SR|QAR|KWD|BHD|OMR|EGP|INR|PKR|PHP|USD|EUR|GBP|CAD|AUD|JPY|CNY|CHF|TRY|GHS|د\\.إ|ر\\.س|درهم|ريال|[£€₹₦₩₺₫₱฿¥₵₽₴₸₼₾৳₪₡₲₭₮\\u0024]|(?-i:Rs|RS|Rp|RP|Tk|TK|RM|TL|Ksh|KSh|KSH|Tsh|TSh|TSH|USh|USH|kr|Kr|KR|Kč|Kc|KC|zł|zl|ZL|Ft|S/|GH₵|SR|Dhs?|DHS?|Rs|RS|Rp|RP|Tk|TK|RM|TL|Ksh|KSh|KSH|Tsh|TSh|TSH|USh|USH|kr|Kr|KR|Kč|Kc|KC|zł|zl|ZL|Ft|GH₵|đồng|đ)|円|원|元|港幣|港币|港元|新台幣|新台币|台幣|台币|人民幣|人民币|日圓|日元|บาท|د\\.ك|د\\.ب|ر\\.ع|ر\\.ق|د\\.أ|ج\\.م|جنيه|جم",
      RegexOption.IGNORE_CASE
    )
    private val DIGIT_RE = Regex("[0-9]")
  }
}
