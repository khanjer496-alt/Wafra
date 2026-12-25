'use strict';
// The Android side of the capture window: a bank text is announced only while
// Wafra is recording, a dropped listener is asked back, and a wake can read when
// the window ends. The receiver and both readers of the window run for real here
// (the repo's pinned Kotlin compiler, stand-ins only for Android itself).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { ensureKotlinc, compilerEnv } = require('../kotlin-compiler.cjs');

const root = path.resolve(__dirname, '../../..');
const alerts = path.join(root, 'modules/notification-reader/android/src/main/java/expo/modules/notificationreader');
const texts = path.join(root, 'modules/sms-reader/android/src/main/java/expo/modules/smsreader');
const read = (dir, name) => fs.readFileSync(path.join(dir, name), 'utf8');
const between = (source, from, to) => {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start);
  assert.ok(start >= 0 && end > start, `${from} … ${to}`);
  return source.slice(start, end);
};

test('both modules read the same saved window', () => {
  const owner = read(alerts, 'NotificationCapturePolicy.kt');
  const reader = read(texts, 'CaptureWindow.kt');
  const constants = (source) => Object.fromEntries(
    [...source.matchAll(/const val (\w+) = "([^"]+)"/g)].map(([, name, value]) => [name, value]));
  // Installed phones already hold these names, so neither side may change them.
  const saved = {
    PREFS: 'wafra_notification_capture_policy_v1',
    ENABLED: 'enabled',
    EXPIRES_AT: 'expires_at_ms',
    COMPLIMENTARY_RECEIPT: 'complimentary_receipt_v1',
  };
  for (const [name, value] of Object.entries(saved)) {
    assert.equal(constants(owner)[name], value, `notification-reader ${name}`);
    assert.equal(constants(reader)[name], value, `sms-reader ${name}`);
  }
  const shortAccess = 'receipt > 0 && receipt <= now && now - receipt < 900_000L';
  assert.ok(owner.includes(shortAccess), 'notification-reader');
  assert.ok(reader.includes(shortAccess), 'sms-reader');
});

test('the receiver checks consent, then the window, before it opens a message', () => {
  const receiver = read(texts, 'SmsDeliveryReceiver.kt');
  const steps = [
    'if (!InstantAlert.hasLiveSmsConsent(context)) return',
    'if (!CaptureWindow.isOpen(context)) return',
    'getMessagesFromIntent(intent)',
    'InstantAlert.post(context, address, body)',
    'LiveCaptureHeadlessService.schedule(',
  ].map((step) => receiver.indexOf(step));
  assert.ok(steps.every((at) => at > 0), steps.join(' '));
  assert.deepEqual(steps, [...steps].sort((a, b) => a - b));
});

test('Android dropping the listener asks for it back, only while bank-app alerts are recorded', () => {
  const listener = read(alerts, 'BankNotificationListenerService.kt');
  const disconnected = between(listener, 'override fun onListenerDisconnected()', 'private fun sweepActiveNotifications()');
  assert.match(disconnected, /if \(connected === this\) connected = null/);
  const gate = disconnected.indexOf('NotificationCapturePolicy.isEnabled(applicationContext)');
  const rebind = disconnected.indexOf(
    'requestRebind(ComponentName(applicationContext, BankNotificationListenerService::class.java))');
  assert.ok(gate > 0 && rebind > gate, 'the window is checked first');
  assert.match(disconnected, /try \{[\s\S]+catch \(_: Exception\)/, 'a refusal must not crash the service');
});

test('JavaScript can read when the window ends', () => {
  const module = read(alerts, 'NotificationReaderModule.kt');
  const getter = between(module, 'Function("getAdmissionExpiresAt")', 'Function("hasSystemAccess")');
  assert.match(getter, /NotificationCapturePolicy\.expiresAt\(context\)\.toDouble\(\)/);
  assert.match(getter, /if \(!TrustedBankNotificationPackages\.CAPTURE_ENABLED\) return@Function 0\.0/);
  // Optional: a build from before this function has no answer, and a wake then
  // leaves its window alone.
  assert.match(fs.readFileSync(path.join(root, 'modules/notification-reader/index.ts'), 'utf8'),
    /^ {2}getAdmissionExpiresAt\?\(\): number;$/m);
});

const standIns = {
  'AndroidDelivery.kt': `package android.content
class Intent(val action: String?, val messages: Array<android.provider.SmsMessage>? = null)
abstract class BroadcastReceiver { abstract fun onReceive(context: Context, intent: Intent) }
`,
  'AndroidTelephony.kt': `package android.provider
class SmsMessage(val originatingAddress: String?, val messageBody: String?, val timestampMillis: Long)
object Telephony { object Sms { object Intents {
  const val SMS_RECEIVED_ACTION = "android.provider.Telephony.SMS_RECEIVED"
  var opened = 0
  fun getMessagesFromIntent(intent: android.content.Intent): Array<SmsMessage>? { opened++; return intent.messages }
} } }
`,
  'Store.kt': `package expo.modules.notificationreader
object NotificationCaptureStore { fun clear(context: android.content.Context) {} }
`,
  'Delivered.kt': `package expo.modules.smsreader
import android.content.Context
object InstantAlert {
  var consent = true
  var banners = 0
  fun hasLiveSmsConsent(context: Context): Boolean = consent
  fun post(context: Context, sender: String, body: String) { banners++ }
}
object LiveCaptureHeadlessService {
  const val SOURCE_SMS = "sms"
  var wakes = 0
  fun schedule(context: Context, source: String, observedAt: Long) { wakes++ }
}
`,
  'Check.kt': `package expo.modules.smsreader
import android.content.Context
import android.content.Intent
import android.provider.SmsMessage
import android.provider.Telephony
import expo.modules.notificationreader.ComplimentaryClock
import expo.modules.notificationreader.NotificationCapturePolicy

fun deliver(name: String, context: Context) {
  InstantAlert.banners = 0
  LiveCaptureHeadlessService.wakes = 0
  Telephony.Sms.Intents.opened = 0
  SmsDeliveryReceiver().onReceive(context, Intent(Telephony.Sms.Intents.SMS_RECEIVED_ACTION, arrayOf(
    SmsMessage("ADCB", "Purchase of AED 45.00 at CARREFOUR with card ending 1234.", 1_800_000_000_000L))))
  println("CASE $name opened=" + Telephony.Sms.Intents.opened +
    " banners=" + InstantAlert.banners + " wakes=" + LiveCaptureHeadlessService.wakes)
}

fun main() {
  val now = System.currentTimeMillis()
  val phone = Context()
  deliver("never-written", phone)
  NotificationCapturePolicy.setConfiguration(phone, false, now + 60_000)
  deliver("texts-only", phone)
  NotificationCapturePolicy.setConfiguration(phone, true, now + 60_000)
  deliver("texts-and-bank-apps", phone)
  // The window simply passed while Wafra stayed closed.
  phone.getSharedPreferences("wafra_notification_capture_policy_v1", Context.MODE_PRIVATE)
    .edit().putLong("expires_at_ms", now - 1).commit()
  deliver("window-passed", phone)
  // The open app saw that the free days or the plan ended.
  NotificationCapturePolicy.setConfiguration(phone, false, 0)
  deliver("window-closed", phone)
  val receipt = now - 1_000
  ComplimentaryClock.anchor(phone, receipt, 899_000)
  NotificationCapturePolicy.setConfiguration(phone, false, 0, receipt)
  deliver("short-access", phone)
  InstantAlert.consent = false
  NotificationCapturePolicy.setConfiguration(phone, true, now + 60_000)
  deliver("no-consent", phone)

  // The same saved window must read the same in both modules at every moment.
  var comparisons = 0
  val day = 86_400_000L
  for (end in listOf(0L, now + 60_000, now + 25 * 3_600_000L, now + 30 * day, 9_007_199_254_740_991L)) {
    for (grant in listOf(0L, receipt)) {
      val saved = Context()
      ComplimentaryClock.anchor(saved, receipt, 899_000)
      NotificationCapturePolicy.setConfiguration(saved, false, end, grant)
      for (at in listOf(now - day, receipt - 1, receipt, now, receipt + 899_999, receipt + 900_000,
        end - 1, end, end + 1, now + 400 * day)) {
        comparisons++
        val owner = NotificationCapturePolicy.isLeaseActiveAt(saved, at)
        val reader = CaptureWindow.isOpen(saved, at)
        if (owner != reader) println("MISMATCH end=$end grant=$grant at=$at owner=$owner reader=$reader")
      }
    }
  }
  println("COMPARED $comparisons")
}
`,
};

test('a bank text is announced and recorded only while the window is open', async () => {
  const kotlinc = await ensureKotlinc();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wafra-text-window-'));
  try {
    for (const [name, source] of Object.entries(standIns)) fs.writeFileSync(path.join(dir, name), source);
    const harness = path.resolve(__dirname, '../kotlin-harness/notification-store');
    execFileSync(kotlinc, [
      ...['AndroidContent.kt', 'AndroidClock.kt', 'AndroidSettings.kt'].map((name) => path.join(harness, name)),
      path.join(alerts, 'NotificationCapturePolicy.kt'), path.join(alerts, 'ComplimentaryClock.kt'),
      path.join(texts, 'SmsDeliveryReceiver.kt'), path.join(texts, 'SensitiveMessageFilter.kt'),
      path.join(texts, 'CaptureWindow.kt'), path.join(texts, 'LocalMoneyWords.kt'),
      ...Object.keys(standIns).map((name) => path.join(dir, name)),
      '-include-runtime', '-d', path.join(dir, 'check.jar'),
    ], { cwd: dir, env: compilerEnv(), stdio: 'pipe', timeout: 120_000 });
    const output = execFileSync(process.env.JAVA || 'java',
      ['-Dfile.encoding=UTF-8', '-cp', path.join(dir, 'check.jar'), 'expo.modules.smsreader.CheckKt'],
      { cwd: dir, encoding: 'utf8', timeout: 20_000 });
    const cases = Object.fromEntries([...output.matchAll(/^CASE (\S+) (.+)$/gm)].map(([, name, seen]) => [name, seen]));
    const recorded = 'opened=1 banners=1 wakes=1';
    const ignored = 'opened=0 banners=0 wakes=0';
    assert.deepEqual(cases, {
      // An update that has not been opened yet has no window; it keeps the
      // behaviour it had, rather than going quiet.
      'never-written': recorded,
      'texts-only': recorded,
      'texts-and-bank-apps': recorded,
      'window-passed': ignored,
      'window-closed': ignored,
      'short-access': recorded,
      'no-consent': ignored,
    });
    assert.deepEqual(output.split('\n').filter((line) => line.startsWith('MISMATCH')), []);
    assert.match(output, /^COMPARED 100$/m);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
