package expo.modules.notificationreader

import android.app.Notification
import android.app.ActivityManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.ComponentName
import android.net.Uri
import android.os.Build
import android.os.Debug
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.UUID
import java.util.concurrent.atomic.AtomicInteger

class NotificationReaderModule : Module() {
  private fun exitReasonLabel(reason: Int): String = when (reason) {
    // Stable values from ApplicationExitInfo. Numeric matching lets a build
    // with minSdk 24 label API 33/34 reasons without class-load/lint references
    // to constants introduced after Android 11.
    0 -> "unknown"
    1 -> "exit-self"
    2 -> "signaled"
    3 -> "low-memory"
    4 -> "crash"
    5 -> "native-crash"
    6 -> "anr"
    7 -> "initialization-failure"
    8 -> "permission-change"
    9 -> "excessive-resource-usage"
    10 -> "user-requested"
    11 -> "user-stopped"
    12 -> "dependency-died"
    13 -> "other"
    14 -> "freezer"
    15 -> "package-state-change"
    16 -> "package-updated"
    17 -> "memory-limiter"
    18 -> "anomaly"
    else -> "unknown"
  }

  private fun hasSystemAccess(context: Context): Boolean {
    val enabled = Settings.Secure.getString(
      context.contentResolver,
      "enabled_notification_listeners"
    ) ?: ""
    return enabled.split(':').any { value ->
      ComponentName.unflattenFromString(value)?.let { component ->
        component.packageName == context.packageName &&
          component.className == BankNotificationListenerService::class.java.name
      } == true
    }
  }

  override fun definition() = ModuleDefinition {
    Name("NotificationReader")
    Events("onQueueChanged")

    // Upgrade cleanup cannot depend on Notification access still being
    // enabled or on the user starting a scan. Loading the app/module removes
    // the former plaintext preference before any JS interaction.
    //
    // Never fatal: a throw here crashed the app at launch. A failed erase is
    // recorded (legacyCleanupPending in getDiagnostics) and retried by every
    // queue operation, which still refuses to run until it succeeds.
    OnCreate {
      activeModule = this@NotificationReaderModule
      val context = appContext.reactContext
      if (context == null) {
        NotificationCaptureStore.recordStartupCleanupSkipped()
        return@OnCreate
      }
      NotificationCaptureStore.purgeLegacyPlaintextAtStartup(context)
    }

    OnDestroy {
      if (activeModule === this@NotificationReaderModule) activeModule = null
    }

    /** Whether this Android build includes bank-notification capture. */
    Function("isAvailable") {
      TrustedBankNotificationPackages.CAPTURE_ENABLED
    }

    /** Whether the user has granted notification access to this app. */
    Function("isEnabled") {
      if (!TrustedBankNotificationPackages.CAPTURE_ENABLED) return@Function false
      val context = appContext.reactContext ?: return@Function false
      if (!NotificationCapturePolicy.isEnabled(context)) return@Function false
      hasSystemAccess(context)
    }

    /** Source-free entitlement/admission lease for SMS headless capture too. */
    Function("isAdmissionActive") {
      if (!TrustedBankNotificationPackages.CAPTURE_ENABLED) return@Function false
      val context = appContext.reactContext ?: return@Function false
      NotificationCapturePolicy.isLeaseActive(context)
    }

    /** When that lease ends (0 when there is none), so a background wake can renew it in time. */
    Function("getAdmissionExpiresAt") {
      if (!TrustedBankNotificationPackages.CAPTURE_ENABLED) return@Function 0.0
      val context = appContext.reactContext ?: return@Function 0.0
      NotificationCapturePolicy.expiresAt(context).toDouble()
    }

    /** The OS grant, even while Wafra's saved tracking choice is off. */
    Function("hasSystemAccess") {
      val context = appContext.reactContext ?: return@Function false
      hasSystemAccess(context)
    }

    /** The app's hydrated tracking/entitlement choice, separate from OS access. */
    AsyncFunction("setCaptureEnabled") { enabled: Boolean, expiresAtMs: Double ->
      if (!TrustedBankNotificationPackages.CAPTURE_ENABLED) return@AsyncFunction false
      val context = appContext.reactContext ?: return@AsyncFunction false
      val wasEnabled = NotificationCapturePolicy.isEnabled(context)
      val expiresAt = if (expiresAtMs.isFinite() && expiresAtMs > 0.0) expiresAtMs.toLong() else 0L
      NotificationCapturePolicy.setEnabled(context, enabled, expiresAt)
      val nowEnabled = NotificationCapturePolicy.isEnabled(context)
      // Refreshing the bounded entitlement lease changes expiresAt on every
      // foreground. That is not a new capture grant and must not rescan the
      // entire Android notification shade. Sweep only on a real off -> on
      // transition; explicit recovery has its own operation below.
      if (!wasEnabled && nowEnabled) BankNotificationListenerService.scheduleSweepConnected()
      true
    }

    /**
     * Current builds separate the shared entitlement lease from the push-source
     * choice. This lets SMS-only remain authorized while the NotificationListener
     * itself is fully disabled and its encrypted queue is cleared.
     */
    AsyncFunction("setSourceConfiguration") { notificationEnabled: Boolean, expiresAtMs: Double ->
      if (!TrustedBankNotificationPackages.CAPTURE_ENABLED) return@AsyncFunction false
      val context = appContext.reactContext ?: return@AsyncFunction false
      val wasEnabled = NotificationCapturePolicy.isEnabled(context)
      val expiresAt = if (expiresAtMs.isFinite() && expiresAtMs > 0.0) expiresAtMs.toLong() else 0L
      NotificationCapturePolicy.setConfiguration(context, notificationEnabled, expiresAt)
      val nowEnabled = NotificationCapturePolicy.isEnabled(context)
      if (!wasEnabled && nowEnabled) BankNotificationListenerService.sweepConnected()
      true
    }

    AsyncFunction("setSourceConfigurationWithGrant") { notificationEnabled: Boolean, expiresAtMs: Double, grantId: Double ->
      if (!TrustedBankNotificationPackages.CAPTURE_ENABLED) return@AsyncFunction false
      val context = appContext.reactContext ?: return@AsyncFunction false
      val wasEnabled = NotificationCapturePolicy.isEnabled(context)
      val expiresAt = if (expiresAtMs.isFinite() && expiresAtMs > 0.0) expiresAtMs.toLong() else 0L
      NotificationCapturePolicy.setConfiguration(context, notificationEnabled, expiresAt, grantId.toLong())
      val nowEnabled = NotificationCapturePolicy.isEnabled(context)
      if (!wasEnabled && nowEnabled) BankNotificationListenerService.sweepConnected()
      true
    }

    Function("anchorComplimentaryLease") { issued: Double, budget: Double ->
      val context = appContext.reactContext ?: return@Function false
      ComplimentaryClock.anchor(context, issued.toLong(), budget.toLong())
    }
    Function("complimentaryRemainingMs") { issued: Double ->
      val context = appContext.reactContext ?: return@Function 0.0
      ComplimentaryClock.remaining(context, issued.toLong()).toDouble()
    }
    Function("clearComplimentaryLease") {
      val context = appContext.reactContext ?: return@Function false
      ComplimentaryClock.clear(context)
    }



    /**
     * Cheap foreground self-heal. Do nothing while Android's listener is
     * already connected; if an OEM killed it despite the permission still
     * being granted, request a rebind. onListenerConnected() owns the recovery
     * sweep, so normal app resumes never walk the notification shade.
     */
    AsyncFunction("ensureListenerConnected") {
      if (!TrustedBankNotificationPackages.CAPTURE_ENABLED) return@AsyncFunction false
      val context = appContext.reactContext ?: return@AsyncFunction false
      if (!NotificationCapturePolicy.isEnabled(context) || !hasSystemAccess(context)) {
        return@AsyncFunction false
      }
      if (!BankNotificationListenerService.isConnected()) {
        BankNotificationListenerService.sweepOrRequestRebind(context)
      }
      true
    }

    /**
     * Source-free, non-decrypting queue hint for delayed foreground recovery.
     * A real onQueueChanged event remains the fast path.
     */
    AsyncFunction("getPendingCount") {
      if (!TrustedBankNotificationPackages.CAPTURE_ENABLED) return@AsyncFunction 0
      val context = appContext.reactContext ?: return@AsyncFunction 0
      if (!NotificationCapturePolicy.isEnabled(context) || !hasSystemAccess(context)) {
        return@AsyncFunction 0
      }
      NotificationCaptureStore.pendingCount(context)
    }

    /** Opens the system Notification access screen for the user to enable it. */
    Function("openSettings") {
      if (!TrustedBankNotificationPackages.CAPTURE_ENABLED) return@Function false
      val context = appContext.reactContext ?: return@Function false
      val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
      true
    }

    /** Source-free diagnostics for OEM/listener troubleshooting. */
    AsyncFunction("getDiagnostics") {
      val context = appContext.reactContext ?: return@AsyncFunction mapOf(
        "available" to false,
        "systemAccess" to false,
        "admissionActive" to false,
        "listenerConnected" to false,
        "activeNotificationCount" to 0,
        "trustedBankVisibleCount" to 0,
        "adcbVisible" to false,
        "adcbActiveCount" to 0,
        "queuedCandidateCount" to 0,
        "queuedVisibleMatchCount" to 0,
        "admissionCounts" to emptyMap<String, Int>(),
        "adcbAdmissionCounts" to emptyMap<String, Int>(),
        "legacyCleanupPending" to NotificationCaptureStore.legacyCleanupPending,
      )
      val available = TrustedBankNotificationPackages.CAPTURE_ENABLED
      val systemAccess = available && hasSystemAccess(context)
      val admissionActive = available && NotificationCapturePolicy.isEnabled(context)
      BankNotificationListenerService.resetAdmissionDiagnostics()
      val visibility = BankNotificationListenerService.visibilityDiagnostics(context)
      val admission = BankNotificationListenerService.admissionDiagnostics()
      // Diagnostics must stay source-free and cheap. Reading the encrypted
      // queue here opens AndroidKeyStore and decrypts every retained row, which
      // can recreate the same multi-second foreground stall the delayed
      // recovery path is designed to avoid. The envelope count is enough for
      // diagnostics and never exposes notification content.
      val queued = if (admissionActive) {
        try { NotificationCaptureStore.pendingCount(context) } catch (_: Exception) { -1 }
      } else 0
      val queuedVisibleMatches = if (admissionActive && systemAccess) {
        BankNotificationListenerService.queuedVisibleMatchCount()
      } else 0
      mapOf(
        "available" to available,
        "systemAccess" to systemAccess,
        "admissionActive" to admissionActive,
        "listenerConnected" to (visibility["listenerConnected"] ?: false),
        "activeNotificationCount" to (visibility["activeNotificationCount"] ?: 0),
        "trustedBankVisibleCount" to (visibility["trustedBankVisibleCount"] ?: 0),
        "adcbVisible" to (visibility["adcbVisible"] ?: false),
        "adcbActiveCount" to (visibility["adcbActiveCount"] ?: 0),
        "queuedCandidateCount" to queued,
        "queuedVisibleMatchCount" to queuedVisibleMatches,
        "admissionCounts" to (admission["admissionCounts"] ?: emptyMap<String, Int>()),
        "adcbAdmissionCounts" to (admission["adcbAdmissionCounts"] ?: emptyMap<String, Int>()),
        "legacyCleanupPending" to NotificationCaptureStore.legacyCleanupPending,
      )
    }

    /**
     * Android 11+ keeps a bounded record of why this process died. This is the
     * only reliable way a support report generated AFTER a relaunch can tell
     * low-memory/OOM from ANR, Java crash or native crash. No descriptions,
     * traces, process names or app data leave the phone — only reason/status,
     * timestamp and OS-recorded PSS/RSS high-water values.
     */
    Function("getProcessExitDiagnostics") {
      val context = appContext.reactContext ?: return@Function emptyList<Map<String, Any>>()
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
        return@Function emptyList<Map<String, Any>>()
      }
      val manager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        ?: return@Function emptyList<Map<String, Any>>()
      try {
        manager.getHistoricalProcessExitReasons(context.packageName, 0, 5).map { info ->
          mapOf(
            "timestamp" to info.timestamp.toDouble(),
            "reason" to info.reason,
            "reasonLabel" to exitReasonLabel(info.reason),
            "status" to info.status,
            "importance" to info.importance,
            "pssKb" to info.pss.toDouble(),
            "rssKb" to info.rss.toDouble(),
          )
        }
      } catch (_: Exception) {
        emptyList<Map<String, Any>>()
      }
    }

    /** Source-free memory snapshot captured only when the tester asks for diagnostics. */
    Function("getProcessMemoryDiagnostics") {
      val context = appContext.reactContext ?: return@Function emptyMap<String, Any>()
      try {
        val runtime = Runtime.getRuntime()
        val process = Debug.MemoryInfo()
        Debug.getMemoryInfo(process)
        val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val system = ActivityManager.MemoryInfo()
        if (activityManager != null) activityManager.getMemoryInfo(system)
        mapOf(
          "javaHeapUsedBytes" to (runtime.totalMemory() - runtime.freeMemory()).toDouble(),
          "javaHeapCommittedBytes" to runtime.totalMemory().toDouble(),
          "javaHeapMaxBytes" to runtime.maxMemory().toDouble(),
          "nativeHeapAllocatedBytes" to Debug.getNativeHeapAllocatedSize().toDouble(),
          "totalPssKb" to process.totalPss,
          "totalPrivateDirtyKb" to process.totalPrivateDirty,
          "systemAvailMemBytes" to system.availMem.toDouble(),
          "systemLowMemory" to system.lowMemory,
          "systemLowMemoryThresholdBytes" to system.threshold.toDouble(),
        )
      } catch (_: Exception) {
        emptyMap<String, Any>()
      }
    }

    /**
     * Explicit, potentially expensive recovery pass over notifications that
     * are still visible in the Android shade. Normal queue drains never call
     * this: the listener captures new rows incrementally as they arrive.
     */
    AsyncFunction("sweepVisible") {
      if (!TrustedBankNotificationPackages.CAPTURE_ENABLED) return@AsyncFunction false
      val context = appContext.reactContext ?: return@AsyncFunction false
      if (!NotificationCapturePolicy.isEnabled(context) || !hasSystemAccess(context)) {
        return@AsyncFunction false
      }
      val sweptImmediately = BankNotificationListenerService.sweepOrRequestRebind(context)
      if (!sweptImmediately) {
        for (attempt in 0 until 10) {
          if (BankNotificationListenerService.isConnected()) {
            BankNotificationListenerService.sweepConnected()
            return@AsyncFunction true
          }
          Thread.sleep(50)
        }
        return@AsyncFunction false
      }
      true
    }

    /**
     * Post Wafra's own confirmation after JS has durably imported a bank-app
     * notification. The arguments are Wafra-generated copy only; raw bank text
     * never crosses into this display API.
     */
    Function("postImportNotice") { title: String, body: String ->
      val context = appContext.reactContext ?: return@Function false
      val cleanTitle = title.trim().take(MAX_NOTICE_TITLE_CHARS)
      val cleanBody = body.trim().take(MAX_NOTICE_BODY_CHARS)
      if (cleanTitle.isEmpty()) return@Function false
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        ?: return@Function false
      if (!manager.areNotificationsEnabled()) return@Function false

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
          manager.getNotificationChannel(IMPORT_NOTICE_CHANNEL_ID) == null) {
        manager.createNotificationChannel(
          NotificationChannel(
            IMPORT_NOTICE_CHANNEL_ID,
            context.getString(R.string.wafra_bank_import_channel),
            NotificationManager.IMPORTANCE_HIGH,
          ).apply {
            description = context.getString(R.string.wafra_bank_import_channel_description)
            enableVibration(true)
          },
        )
      }

      // A tap opens Transactions, where the new row is. See InstantAlert.kt in
      // sms-reader for why this is a VIEW intent with a random value.
      val noticeId = noticeIds.incrementAndGet()
      val open = context.packageManager.getLaunchIntentForPackage(context.packageName)
        ?.apply {
          action = Intent.ACTION_VIEW
          removeCategory(Intent.CATEGORY_LAUNCHER)
          data = Uri.parse("wafra://open?to=transactions&tap=${UUID.randomUUID()}")
          flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
      val pending = open?.let {
        PendingIntent.getActivity(
          context,
          noticeId,
          it,
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
      }
      val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Notification.Builder(context, IMPORT_NOTICE_CHANNEL_ID)
      } else {
        @Suppress("DEPRECATION")
        Notification.Builder(context)
      }
      builder
        .setSmallIcon(context.applicationInfo.icon)
        .setContentTitle(cleanTitle)
        .setContentText(cleanBody)
        .setCategory(Notification.CATEGORY_STATUS)
        .setAutoCancel(true)
        .setOnlyAlertOnce(true)
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
        @Suppress("DEPRECATION")
        builder.setPriority(Notification.PRIORITY_HIGH)
        builder.setDefaults(Notification.DEFAULT_SOUND or Notification.DEFAULT_VIBRATE)
      }
      if (pending != null) builder.setContentIntent(pending)
      manager.notify(IMPORT_NOTICE_TAG, noticeId, builder.build())
      true
    }

    /** Captured money-related notifications with ts >= sinceMs, oldest first. */
    AsyncFunction("getCaptured") { sinceMs: Double ->
      if (!TrustedBankNotificationPackages.CAPTURE_ENABLED) return@AsyncFunction emptyList<Map<String, Any>>()
      val context = appContext.reactContext
        ?: return@AsyncFunction emptyList<Map<String, Any>>()
      if (!NotificationCapturePolicy.isEnabled(context) || !hasSystemAccess(context)) {
        return@AsyncFunction emptyList<Map<String, Any>>()
      }
      // Ordinary drains read the encrypted queue exactly once. Re-extracting
      // currently visible notifications here used to decrypt the same queue
      // repeatedly (identity scan + one scan per visible match + final read),
      // which produced multi-second foreground stalls on some AndroidKeyStore
      // implementations even when JS ultimately had zero new rows to parse.
      // Listener connect and explicit sweepVisible() retain the recovery path
      // for visible notifications without putting it on every resume/read.
      val (excluded, allowed) = NotificationCaptureStore.read(context, sinceMs.toLong()).partition {
        TrustedBankNotificationPackages.isMessagingApp(context, it.pkg)
      }
      // Previously admitted messaging rows must not cross the bridge on upgrade.
      if (excluded.isNotEmpty()) NotificationCaptureStore.acknowledge(context, excluded.map { it.id }.toSet())
      allowed.mapNotNull { row ->
        val sourceClass = TrustedBankNotificationPackages.sourceClass(
          context, row.pkg, "${row.title} ${row.text}".trim(),
        ) ?: return@mapNotNull null
        mapOf(
          "id" to row.id,
          "pkg" to row.pkg,
          "appLabel" to TrustedBankNotificationPackages.applicationLabel(context, row.pkg),
          "title" to row.title,
          "text" to row.text,
          "ts" to row.ts.toDouble(),
          "sourceClass" to sourceClass,
        )
      }
    }

    /** Delete only rows whose JS-side import/review write is now durable. */
    AsyncFunction("ackCaptured") { ids: List<String> ->
      val context = appContext.reactContext ?: return@AsyncFunction false
      NotificationCaptureStore.acknowledge(context, ids.toSet())
      true
    }

    /** Destructive erase path; failure is surfaced rather than claimed away. */
    AsyncFunction("clearCaptured") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      NotificationCaptureStore.clear(context)
      true
    }
  }

  companion object {
    @Volatile private var activeModule: NotificationReaderModule? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private val noticeIds = AtomicInteger(7_000)
    private const val IMPORT_NOTICE_CHANNEL_ID = "wafra-live-bank-transactions-v2"
    private const val IMPORT_NOTICE_TAG = "wafra-bank-import"
    private const val MAX_NOTICE_TITLE_CHARS = 160
    private const val MAX_NOTICE_BODY_CHARS = 320

    /** Called by the listener only after the encrypted queue really changed. */
    internal fun notifyQueueChanged() {
      val module = activeModule ?: return
      mainHandler.post {
        if (activeModule !== module) return@post
        try {
          module.sendEvent("onQueueChanged", emptyMap<String, Any>())
        } catch (_: Exception) {
          // Foreground resume remains the durable catch-up path.
        }
      }
    }
  }
}
