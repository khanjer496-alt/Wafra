import ExpoModulesCore
import Foundation

private enum WafraLiveCaptureBridgeError: Error {
  case invalidLimit
  case invalidExclusion
  case invalidTimestamp
  case invalidEntitlementLease
  case applePayShortcutUnavailable
  case notificationShortcutUnavailable
  case messageShortcutUnavailable
  case historyShortcutUnavailable
}

private struct WafraLiveCaptureStatusRecord: Record {
  @Field var enabled: Bool = false
  @Field var entitled: Bool = false
  @Field var pending: Int = 0
  @Field var dropped: Int = 0
  @Field var corrupt: Bool = false
  @Field var warningId: String?
  @Field var setupProofVersion: Int?
  @Field var setupProofAt: Double?
  @Field var firstCapturedAt: Double?
  @Field var lastReceivedAt: Double?
  @Field var lastHandledAt: Double?
  @Field var notificationSetupProofAt: Double?
  @Field var firstNotificationReceivedAt: Double?
  @Field var lastNotificationReceivedAt: Double?
  @Field var applePayPending: Int = 0
  @Field var lastApplePayIncompleteAt: Double?
  @Field var applePaySetupProofAt: Double?
  @Field var firstApplePayReceivedAt: Double?
  @Field var lastApplePayReceivedAt: Double?
}

/// Bridge row: epoch milliseconds plus the card text; nil card is omitted.
private struct WafraApplePayCardObservationRow: Encodable {
  let receivedAt: Double
  let cardOrPass: String?
}

private func bridgeLimit(_ limit: Double) throws -> Int {
  guard
    limit.isFinite,
    let nativeLimit = Int(exactly: limit),
    (0...WafraLiveCaptureStore.maxBridgeRecords).contains(nativeLimit)
  else {
    throw WafraLiveCaptureBridgeError.invalidLimit
  }
  return nativeLimit
}

private func dateFromEpochMilliseconds(_ milliseconds: Double) throws -> Date {
  guard milliseconds.isFinite else {
    throw WafraLiveCaptureBridgeError.invalidTimestamp
  }
  let seconds = milliseconds / 1_000.0
  guard seconds.isFinite else {
    throw WafraLiveCaptureBridgeError.invalidTimestamp
  }
  return Date(timeIntervalSince1970: seconds)
}

private func leaseDateFromEpochMilliseconds(_ milliseconds: Double?) throws -> Date? {
  guard let milliseconds else { return nil }
  guard milliseconds >= 0 else {
    throw WafraLiveCaptureBridgeError.invalidEntitlementLease
  }
  return try dateFromEpochMilliseconds(milliseconds)
}

private func epochMilliseconds(_ seconds: TimeInterval?) throws -> Double? {
  guard let seconds else { return nil }
  let milliseconds = seconds * 1_000.0
  guard seconds.isFinite, milliseconds.isFinite else {
    throw WafraLiveCaptureBridgeError.invalidTimestamp
  }
  return milliseconds
}

public class WafraLiveCaptureModule: Module {
  private static let queueLocalNotification = Notification.Name(
    WafraLiveCaptureStore.queueChangedNotificationName
  )
  // The callback owns no module pointer and lives for the process lifetime.
  // Darwin notifications also reach an already-running app when an App Intent
  // stages from a different process. They do not launch a closed JS runtime.
  private static let installQueueBridge: Void = {
    CFNotificationCenterAddObserver(
      CFNotificationCenterGetDarwinNotifyCenter(), nil,
      { _, _, _, _, _ in
        NotificationCenter.default.post(name: queueLocalNotification, object: nil)
      },
      WafraLiveCaptureStore.queueChangedNotificationName as CFString,
      nil, .deliverImmediately
    )
  }()
  private let queueObserverLock = NSLock()
  private var queueObserver: NSObjectProtocol?

  private func startQueueObservation() {
    queueObserverLock.lock()
    defer { queueObserverLock.unlock() }
    guard queueObserver == nil else { return }
    _ = Self.installQueueBridge
    queueObserver = NotificationCenter.default.addObserver(
      forName: Self.queueLocalNotification, object: nil, queue: nil
    ) { [weak self] _ in
      self?.sendEvent("onQueueChanged", [:])
    }
    // Close the registration/read race by requesting a fresh disk read once
    // observation is installed. The JS scheduler coalesces this with a burst.
    sendEvent("onQueueChanged", [:])
  }

  private func stopQueueObservation() {
    queueObserverLock.lock()
    defer { queueObserverLock.unlock() }
    if let queueObserver { NotificationCenter.default.removeObserver(queueObserver) }
    queueObserver = nil
  }

  deinit { stopQueueObservation() }

  public func definition() -> ModuleDefinition {
    Name("WafraLiveCapture")
    Constant("queueChangeEventsSupported") { true }
    Constant("notificationCaptureSupported") { true }
    Constant("applePayCaptureSupported") { true }
    // The setup guide may float over Shortcuts (Picture in Picture) only in a
    // binary that declares the background mode iOS ties it to. Read from this
    // binary's own Info.plist, so newer JS on an older binary sees false.
    Constant("floatingGuideSupported") {
      ((Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String]) ?? []).contains("audio")
    }
    Events("onQueueChanged")
    OnStartObserving { self.startQueueObservation() }
    OnStopObserving { self.stopQueueObservation() }
    OnDestroy { self.stopQueueObservation() }

    AsyncFunction("setCaptureEnabled") { (enabled: Bool) in
      try WafraLiveCaptureStore.shared.setCaptureEnabled(enabled)
    }

    AsyncFunction("setNativeParserContext") { (serialized: String?) in
      try WafraLiveCaptureStore.shared.setNativeParserContext(serialized)
    }

    AsyncFunction("getInstantAlertsEnabled") { () -> Bool in
      try WafraLiveCaptureStore.shared.instantAlertsEnabled()
    }

    AsyncFunction("setInstantAlertsEnabled") { (enabled: Bool) in
      try WafraLiveCaptureStore.shared.setInstantAlertsEnabled(enabled)
    }

    AsyncFunction("setLocalCaptureEntitlementLease") {
      (expiresAtMilliseconds: Double?, lifetime: Bool) -> Bool in
      guard lifetime == (expiresAtMilliseconds == nil) else {
        throw WafraLiveCaptureBridgeError.invalidEntitlementLease
      }
      return try WafraLiveCaptureStore.shared.setLocalEntitlementLease(
        expiresAt: try leaseDateFromEpochMilliseconds(expiresAtMilliseconds),
        lifetime: lifetime
      )
    }

    AsyncFunction("setStoreCaptureEntitlementLease") {
      (
        expiresAtMilliseconds: Double?,
        lifetime: Bool,
        verifiedAtMilliseconds: Double
      ) -> Bool in
      guard !lifetime || expiresAtMilliseconds == nil else {
        throw WafraLiveCaptureBridgeError.invalidEntitlementLease
      }
      let verifiedAt = try leaseDateFromEpochMilliseconds(verifiedAtMilliseconds)
      guard let verifiedAt else {
        throw WafraLiveCaptureBridgeError.invalidEntitlementLease
      }
      return try WafraLiveCaptureStore.shared.setStoreEntitlementLease(
        expiresAt: try leaseDateFromEpochMilliseconds(expiresAtMilliseconds),
        lifetime: lifetime,
        verifiedAt: verifiedAt
      )
    }

    AsyncFunction("listPendingRecords") { (limit: Double) -> [String] in
      let nativeLimit = try bridgeLimit(limit)
      return try WafraLiveCaptureStore.shared.listPendingRecords(limit: nativeLimit, includeNotifications: false)
    }

    // Paging reader for drains that hold records (reviews waiting for Review
    // space). Includes notifications like the notification-aware reader and
    // skips the named held records so newer records are still reached.
    AsyncFunction("listPendingRecordsExcluding") { (limit: Double, excludeIds: [String]) -> [String] in
      let nativeLimit = try bridgeLimit(limit)
      guard excludeIds.count <= WafraLiveCaptureStore.maxExcludedRecords else {
        throw WafraLiveCaptureBridgeError.invalidExclusion
      }
      return try WafraLiveCaptureStore.shared.listPendingRecords(
        limit: nativeLimit,
        includeNotifications: true,
        excluding: excludeIds
      )
    }

    AsyncFunction("listPendingRecordsIncludingNotifications") { (limit: Double) -> [String] in
      let nativeLimit = try bridgeLimit(limit)
      return try WafraLiveCaptureStore.shared.listPendingRecords(limit: nativeLimit, includeNotifications: true)
    }

    AsyncFunction("listPendingApplePayRecords") { (limit: Double) -> [String] in
      let nativeLimit = try bridgeLimit(limit)
      return try WafraLiveCaptureStore.shared.listPendingApplePayRecords(limit: nativeLimit)
    }

    // Observe-only Wallet "Card or Pass" text for the on-device Apple Pay
    // setup screen. Not a queue reader: these rows carry no money, are never
    // acknowledged, and are not used for attribution or dedupe.
    AsyncFunction("listRecentApplePayCardObservations") { () -> [String] in
      let encoder = JSONEncoder()
      encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
      return try WafraLiveCaptureStore.shared.recentApplePayCardObservations().map { observation in
        guard let receivedAt = try epochMilliseconds(observation.receivedAt) else {
          throw WafraLiveCaptureBridgeError.invalidTimestamp
        }
        let row = WafraApplePayCardObservationRow(receivedAt: receivedAt, cardOrPass: observation.cardOrPass)
        return String(decoding: try encoder.encode(row), as: UTF8.self)
      }
    }

    AsyncFunction("acknowledgeRecords") { (ids: [String]) in
      try WafraLiveCaptureStore.shared.acknowledgeRecords(ids: ids)
    }

    AsyncFunction("purgeExpired") { () -> Int in
      try WafraLiveCaptureStore.shared.purgeExpired()
    }

    AsyncFunction("getNotificationShortcutURL") { () -> String in
      guard #available(iOS 16.0, *) else {
        throw WafraLiveCaptureBridgeError.notificationShortcutUnavailable
      }
      guard let url = WafraLiveCaptureResources.bundle().url(
        forResource: "Wafra Notifications v1", withExtension: "shortcut"
      ), url.isFileURL else {
        throw WafraLiveCaptureBridgeError.notificationShortcutUnavailable
      }
      return url.absoluteString
    }

    AsyncFunction("getApplePayShortcutURL") { () -> String in
      guard #available(iOS 16.0, *) else {
        throw WafraLiveCaptureBridgeError.applePayShortcutUnavailable
      }
      guard let url = WafraLiveCaptureResources.bundle().url(
        forResource: "Wafra Apple Pay v1", withExtension: "shortcut"
      ), url.isFileURL else {
        throw WafraLiveCaptureBridgeError.applePayShortcutUnavailable
      }
      return url.absoluteString
    }

    // iOS 27 keeps the Wallet automation inside the Shortcut, so this file
    // carries its own trigger ("When Any Card is tapped") and the owner only
    // turns it on. Earlier iOS versions ignore the trigger, so they keep the
    // plain v1 file above.
    AsyncFunction("getOneSwitchApplePayShortcutURL") { () -> String in
      // The resource bundle is iOS 16+ like every Shortcut file here; the
      // one-switch file itself is only handed out where it works, on iOS 27.
      guard #available(iOS 16.0, *) else {
        throw WafraLiveCaptureBridgeError.applePayShortcutUnavailable
      }
      guard ProcessInfo.processInfo.operatingSystemVersion.majorVersion >= 27 else {
        throw WafraLiveCaptureBridgeError.applePayShortcutUnavailable
      }
      guard let url = WafraLiveCaptureResources.bundle().url(
        forResource: "Wafra Apple Pay v2", withExtension: "shortcut"
      ), url.isFileURL else {
        throw WafraLiveCaptureBridgeError.applePayShortcutUnavailable
      }
      return url.absoluteString
    }

    AsyncFunction("getMessageShortcutURL") { () -> String in
      guard #available(iOS 16.0, *) else {
        throw WafraLiveCaptureBridgeError.messageShortcutUnavailable
      }
      guard let url = WafraLiveCaptureResources.bundle().url(
        forResource: "Wafra Capture v3", withExtension: "shortcut"
      ), url.isFileURL else {
        throw WafraLiveCaptureBridgeError.messageShortcutUnavailable
      }
      return url.absoluteString
    }

    // iOS 27 keeps the Message automation inside the Shortcut, so this file
    // carries its own trigger and the owner only turns it on. Earlier iOS
    // versions ignore the trigger, so they keep the plain v3 file above.
    AsyncFunction("getOneSwitchMessageShortcutURL") { () -> String in
      // The resource bundle is iOS 16+ like every Shortcut file above; the
      // one-switch file itself is only handed out where it works, on iOS 27.
      guard #available(iOS 16.0, *) else {
        throw WafraLiveCaptureBridgeError.messageShortcutUnavailable
      }
      guard ProcessInfo.processInfo.operatingSystemVersion.majorVersion >= 27 else {
        throw WafraLiveCaptureBridgeError.messageShortcutUnavailable
      }
      guard let url = WafraLiveCaptureResources.bundle().url(
        forResource: "Wafra Capture v4", withExtension: "shortcut"
      ), url.isFileURL else {
        throw WafraLiveCaptureBridgeError.messageShortcutUnavailable
      }
      return url.absoluteString
    }

    AsyncFunction("getHistoryShortcutURL") { () -> String in
      guard #available(iOS 16.0, *) else {
        throw WafraLiveCaptureBridgeError.historyShortcutUnavailable
      }
      guard let url = WafraLiveCaptureResources.bundle().url(
        forResource: "Wafra History v8", withExtension: "shortcut"
      ), url.isFileURL else {
        throw WafraLiveCaptureBridgeError.historyShortcutUnavailable
      }
      return url.absoluteString
    }

    AsyncFunction("getCaptureStatus") { () -> WafraLiveCaptureStatusRecord in
      let status = try WafraLiveCaptureStore.shared.status()
      var record = WafraLiveCaptureStatusRecord()
      record.enabled = status.enabled
      record.entitled = status.entitled
      record.pending = status.pending
      record.dropped = status.dropped
      record.corrupt = status.corrupt
      record.warningId = status.warningId
      record.setupProofVersion = status.setupProofVersion
      record.setupProofAt = try epochMilliseconds(status.setupProofAt)
      record.firstCapturedAt = try epochMilliseconds(status.firstCapturedAt)
      record.lastReceivedAt = try epochMilliseconds(status.lastReceivedAt)
      record.lastHandledAt = try epochMilliseconds(status.lastHandledAt)
      record.notificationSetupProofAt = try epochMilliseconds(status.notificationSetupProofAt)
      record.firstNotificationReceivedAt = try epochMilliseconds(status.firstNotificationReceivedAt)
      record.lastNotificationReceivedAt = try epochMilliseconds(status.lastNotificationReceivedAt)
      record.applePayPending = status.applePayPending
      record.lastApplePayIncompleteAt = try epochMilliseconds(status.lastApplePayIncompleteAt)
      record.applePaySetupProofAt = try epochMilliseconds(status.applePaySetupProofAt)
      record.firstApplePayReceivedAt = try epochMilliseconds(status.firstApplePayReceivedAt)
      record.lastApplePayReceivedAt = try epochMilliseconds(status.lastApplePayReceivedAt)
      return record
    }

    AsyncFunction("getAutomationInputProbeAt") { () -> Double? in
      try epochMilliseconds(WafraLiveCaptureStore.shared.automationInputProbeAt())
    }

    AsyncFunction("acknowledgeCaptureWarning") { (warningId: String) -> Bool in
      try WafraLiveCaptureStore.shared.acknowledgeCaptureWarning(id: warningId)
    }

    AsyncFunction("recordFirstCapturedAt") { (observedAt: Double) in
      let date = try dateFromEpochMilliseconds(observedAt)
      try WafraLiveCaptureStore.shared.recordFirstCapturedAt(date)
    }

    AsyncFunction("eraseAll") { () in
      try WafraLiveCaptureStore.shared.eraseAll()
    }
  }
}
