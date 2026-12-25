package expo.modules.smsreader

import android.content.Context

/**
 * Whether Wafra is recording bank texts right now.
 *
 * Texts and bank-app alerts share one window. The app writes it through the
 * notification-reader module, whose NotificationCapturePolicy is private to that
 * module, so the saved values are read here. Names and limit must stay the same
 * in both files: android-native-capture-window.test.cjs runs them together.
 */
internal object CaptureWindow {
  private const val PREFS = "wafra_notification_capture_policy_v1"
  private const val ENABLED = "enabled"
  private const val EXPIRES_AT = "expires_at_ms"
  private const val COMPLIMENTARY_RECEIPT = "complimentary_receipt_v1"

  fun isOpen(context: Context, now: Long = System.currentTimeMillis()): Boolean {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    // Never written: Wafra was updated from a version without a window and has
    // not been opened since. It goes on as before until the app writes one.
    if (!prefs.contains(ENABLED)) return true
    if (!prefs.getBoolean(ENABLED, false)) return false
    if (prefs.getLong(EXPIRES_AT, 0L) > now) return true
    val receipt = prefs.getLong(COMPLIMENTARY_RECEIPT, 0L)
    return receipt > 0 && receipt <= now && now - receipt < 900_000L
  }
}
