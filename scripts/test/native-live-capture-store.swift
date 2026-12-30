import Darwin
import Foundation

@_silgen_name("flock")
private func wafraTestFlock(_ descriptor: Int32, _ operation: Int32) -> Int32

@main
struct NativeLiveCaptureStoreTests {
  private static var passed = 0
  private static var failed = 0
  private static let knownSender = "KNOWN"
  private static let messageBody = "test-message-content"
  private static let fixedClock = Date(timeIntervalSince1970: 1_787_587_200)

  private static func check(_ name: String, _ condition: @autoclosure () throws -> Bool) {
    do {
      if try condition() {
        passed += 1
        print("✓ \(name)")
        return
      }
    } catch {
      // Source values and thrown error descriptions are intentionally omitted.
    }
    failed += 1
    print("✗ \(name)")
  }

  private static func expectsThrow(_ name: String, operation: () throws -> Void) {
    do {
      try operation()
      check(name, false)
    } catch {
      check(name, true)
    }
  }

  private static func expectsEntitlementRequired(
    _ name: String,
    operation: () throws -> Void
  ) {
    do {
      try operation()
      check(name, false)
    } catch WafraLiveCaptureStore.StoreError.entitlementRequired {
      check(name, true)
    } catch {
      check(name, false)
    }
  }

  private static func grantLifetimeAndEnable(_ store: WafraLiveCaptureStore) throws {
    _ = try store.setLocalEntitlementLease(expiresAt: nil, lifetime: true)
    try store.setCaptureEnabled(true)
  }

  private static func root(_ suffix: String) -> URL {
    FileManager.default.temporaryDirectory
      .appendingPathComponent("wafra-live-\(UUID().uuidString)-\(suffix)", isDirectory: true)
  }

  private static func store(
    root: URL,
    now: @escaping () -> Date = { fixedClock },
    acknowledgementRemoveItem: @escaping (URL) throws -> Void = {
      try FileManager.default.removeItem(at: $0)
    }
  ) -> WafraLiveCaptureStore {
    WafraLiveCaptureStore(
      root: root,
      now: now,
      acknowledgementRemoveItem: acknowledgementRemoveItem
    )
  }

  private static func eventId(_ value: Int) -> String {
    String(format: "00000000-0000-4000-8000-%012d", value)
  }

  private static func decoded(_ row: String) -> [String: Any]? {
    guard let data = row.data(using: .utf8) else { return nil }
    return try? JSONSerialization.jsonObject(with: data) as? [String: Any]
  }

  private static func rowId(_ row: String) -> String? {
    decoded(row)?["id"] as? String
  }

  private static func remove(_ roots: [URL]) {
    for root in roots { try? FileManager.default.removeItem(at: root) }
  }

  private static func launchChild(_ arguments: [String]) throws -> Process {
    let process = Process()
    process.executableURL = URL(fileURLWithPath: CommandLine.arguments[0])
    process.arguments = arguments
    process.standardOutput = FileHandle.nullDevice
    process.standardError = FileHandle.nullDevice
    try process.run()
    return process
  }

  private static func waitForExit(_ process: Process, timeout: TimeInterval) -> Bool {
    let deadline = Date().addingTimeInterval(timeout)
    while process.isRunning && Date() < deadline { Thread.sleep(forTimeInterval: 0.01) }
    guard process.isRunning else { return true }
    process.terminate()
    process.waitUntilExit()
    return false
  }

  private static func waitForFiles(_ files: [URL], timeout: TimeInterval) -> Bool {
    let deadline = Date().addingTimeInterval(timeout)
    while Date() < deadline {
      if files.allSatisfy({ FileManager.default.fileExists(atPath: $0.path) }) { return true }
      Thread.sleep(forTimeInterval: 0.01)
    }
    return false
  }

  private static func runChildIfRequested() throws -> Bool {
    guard CommandLine.arguments.count >= 3 else { return false }
    let mode = CommandLine.arguments[1]
    let childRoot = URL(fileURLWithPath: CommandLine.arguments[2], isDirectory: true)
    let childStore = store(root: childRoot)

    switch mode {
    case "child-stage":
      guard CommandLine.arguments.count == 4 else { Foundation.exit(90) }
      let result = try childStore.stage(
        sender: knownSender,
        body: messageBody,
        eventId: CommandLine.arguments[3],
        observedAt: fixedClock
      )
      Foundation.exit(result == .accepted ? 0 : 91)
    case "child-race-stage":
      guard CommandLine.arguments.count == 6 else { Foundation.exit(92) }
      try "ready".write(
        to: URL(fileURLWithPath: CommandLine.arguments[4]),
        atomically: true,
        encoding: .utf8
      )
      let result = try childStore.stage(
        sender: knownSender,
        body: messageBody,
        eventId: CommandLine.arguments[5],
        observedAt: fixedClock
      )
      try result.rawValue.write(
        to: URL(fileURLWithPath: CommandLine.arguments[3]),
        atomically: true,
        encoding: .utf8
      )
      Foundation.exit(0)
    case "child-race-disable":
      guard CommandLine.arguments.count == 5 else { Foundation.exit(93) }
      try "ready".write(
        to: URL(fileURLWithPath: CommandLine.arguments[4]),
        atomically: true,
        encoding: .utf8
      )
      try childStore.setCaptureEnabled(false)
      try "disabled".write(
        to: URL(fileURLWithPath: CommandLine.arguments[3]),
        atomically: true,
        encoding: .utf8
      )
      Foundation.exit(0)
    case "child-reentrant-now":
      var nestedRejected = false
      var reentrantStore: WafraLiveCaptureStore!
      reentrantStore = store(root: childRoot, now: {
        do {
          _ = try reentrantStore.status()
        } catch {
          nestedRejected = error is WafraLiveCaptureStore.StoreError
        }
        return fixedClock
      })
      try grantLifetimeAndEnable(reentrantStore)
      let result = try reentrantStore.stage(
        sender: knownSender,
        body: messageBody,
        eventId: eventId(60_000),
        observedAt: fixedClock
      )
      Foundation.exit(nestedRejected && result == .accepted ? 0 : 94)
    default:
      return false
    }
  }

  private static func testAutomationMessages() throws {
    let automationRoot = root("automation-message")
    defer { remove([automationRoot]) }
    var now = fixedClock
    let queue = store(root: automationRoot, now: { now })
    let guidHash = String(repeating: "e", count: 64)
    let messageDate = fixedClock.addingTimeInterval(-60)
    let messageDateText = "2026-08-24T15:59:00"
    let receiptText = "2026-08-24T16:00:00"
    let pending = { try queue.listPendingRecords(limit: 50).compactMap(decoded) }
    let newRows = { (before: Set<String>) in
      try pending().filter { !before.contains($0["id"] as? String ?? "") }
    }
    let ids = { try Set(pending().compactMap { $0["id"] as? String }) }

    check("disabled automation Message stays out of the queue", try queue.stageAutomationMessage(
      sender: knownSender, body: messageBody, eventId: guidHash, observedAt: messageDate) == .disabled)
    check("credentials are ignored even before capture is enabled", try queue.stageAutomationMessage(
      sender: knownSender, body: "Your OTP is 448122. Do not share it.",
      eventId: guidHash, observedAt: messageDate) == .ignored && pending().isEmpty)
    try grantLifetimeAndEnable(queue)
    for body in [
      "Your OTP is 448122. Do not share it.",
      "448122 is your verification code",
      "رمز التحقق: 448122",
      "Confirm this transaction of JOD 15.250 using OTP 448122",
      "Your OTP for the transaction of AED 500.00 is 448122. Do not share it with anyone.",
      "Verification code: 123 456 for AED 25.00 purchase.",
      "OTP ١٢٣٤٥٦ for AED 25.00 purchase.",
      "Your OTP is １２３４５６ for USD 25.00 purchase.",
      "Sicherheitscode: 123 456 für EUR 25,00.",
      "رمز التحقق: ١٢٣ ٤٥٦ لعملية بقيمة 25.000 دينار.",
    ] {
      check("credentials never enter the enabled protected queue", try queue.stageAutomationMessage(
        sender: knownSender, body: body, eventId: UUID().uuidString,
        observedAt: messageDate) == .ignored && pending().isEmpty)
    }

    // Advice plus a receipt reference is safe financial text, not an OTP.
    let adviceId = UUID().uuidString
    check("credential advice cannot turn a receipt reference into a code", try queue.stageAutomationMessage(
      sender: knownSender,
      body: "Card ending 1234 was used for JOD 15.251. Never share your OTP for any transaction. Your reference is 123456.",
      eventId: adviceId, observedAt: messageDate) == .accepted && pending().count == 1)
    try queue.acknowledgeRecords(ids: [adviceId])

    check("GUID and date present stage under SHA-256(GUID) with the Message date",
      try queue.stageAutomationMessage(sender: knownSender, body: messageBody,
        eventId: guidHash, observedAt: messageDate) == .accepted
      && pending().contains { $0["id"] as? String == guidHash
        && $0["sender"] as? String == knownSender
        && ($0["observedAt"] as? String).map { $0.hasPrefix(messageDateText) } == true })
    check("a GUID replay with the same values is idempotent",
      try queue.stageAutomationMessage(sender: knownSender, body: messageBody,
        eventId: guidHash, observedAt: messageDate) == .accepted && pending().count == 1)
    check("a GUID replay under another sender stays an exact-byte conflict",
      try queue.stageAutomationMessage(sender: nil, body: messageBody,
        eventId: guidHash, observedAt: messageDate) == .invalid && pending().count == 1)
    check("a GUID replay with another date stays an exact-byte conflict",
      try queue.stageAutomationMessage(sender: knownSender, body: messageBody,
        eventId: guidHash, observedAt: messageDate.addingTimeInterval(-1)) == .invalid)
    try queue.acknowledgeRecords(ids: [guidHash])
    check("an exact replay of an acknowledged GUID is accepted without requeueing",
      try queue.stageAutomationMessage(sender: knownSender, body: messageBody,
        eventId: guidHash, observedAt: messageDate) == .accepted && pending().isEmpty)
    check("a differing replay of an acknowledged GUID is still refused",
      try queue.stageAutomationMessage(sender: nil, body: messageBody,
        eventId: guidHash, observedAt: messageDate) == .invalid && pending().isEmpty)
    let markedSender = "\u{2068}\u{200F}Bank\u{200E} \u{202A}Alert\u{202C}\u{2069}"
    check("invisible direction marks in a Messages sender are dropped, not refused",
      try queue.stageAutomationMessage(sender: markedSender, body: messageBody + " marked",
        eventId: nil, observedAt: nil) == .accepted
      && pending().contains { $0["sender"] as? String == "Bank Alert" })
    let groupSender = String(repeating: "Participant name, ", count: 8)
    check("a long group-chat sender is capped instead of failing the automation",
      try queue.stageAutomationMessage(sender: groupSender, body: messageBody + " group",
        eventId: nil, observedAt: nil) == .accepted
      && pending().contains { ($0["sender"] as? String).map { $0.utf16.count <= WafraLiveCaptureStore.maxSenderCharacters && $0.hasPrefix("Participant name,") } == true })
    check("an invisible-only sender falls back to the automation placeholder",
      try queue.stageAutomationMessage(sender: "\u{200E}\u{2066}", body: messageBody + " blank",
        eventId: nil, observedAt: nil) == .accepted
      && pending().contains { $0["sender"] as? String == WafraLiveCaptureStore.automationSender })
    check("an over-long personal text is ignored quietly",
      try queue.stageAutomationMessage(sender: knownSender,
        body: String(repeating: "x ", count: WafraLiveCaptureStore.maxBodyBytes), eventId: nil, observedAt: nil) == .ignored)

    for (label, eventId, observedAt, expectedDate) in [
      ("GUID absent, date absent", nil as String?, nil as Date?, receiptText),
      ("GUID empty, date absent", "", nil, receiptText),
      ("hash of an empty GUID with a date", WafraLiveCaptureStore.missingMessageIdentifier, messageDate, messageDateText),
      ("GUID present, date absent", String(repeating: "f", count: 64), nil, receiptText),
      ("GUID absent, date present", nil, messageDate, messageDateText),
    ] {
      let before = try ids()
      let result = try queue.stageAutomationMessage(sender: knownSender, body: messageBody,
        eventId: eventId, observedAt: observedAt)
      let added = try newRows(before)
      check("\(label): stages once under a fresh UUID with the best available date",
        result == .accepted && added.count == 1
          && UUID(uuidString: added[0]["id"] as? String ?? "") != nil
          && (added[0]["id"] as? String) != eventId
          && added[0]["sender"] as? String == knownSender
          && (added[0]["observedAt"] as? String).map { $0.hasPrefix(expectedDate) } == true)
    }
    check("a hash without its date never enters the queue under that hash",
      try !ids().contains(String(repeating: "f", count: 64)))
    let beforeRepeat = try ids()
    check("each GUID-less observation is its own queue row",
      try queue.stageAutomationMessage(sender: knownSender, body: messageBody,
        eventId: nil, observedAt: nil) == .accepted
      && queue.stageAutomationMessage(sender: knownSender, body: messageBody,
        eventId: nil, observedAt: nil) == .accepted
      && newRows(beforeRepeat).count == 2)

    for sender in [nil, "", "  \n"] as [String?] {
      let before = try ids()
      let result = try queue.stageAutomationMessage(sender: sender, body: messageBody,
        eventId: nil, observedAt: nil)
      let added = try newRows(before)
      check("absent sender stages as the automation placeholder",
        result == .accepted && added.count == 1
          && added[0]["sender"] as? String == WafraLiveCaptureStore.automationSender)
    }

    let countBeforeSkips = try pending().count
    let receiptsBeforeSkips = try queue.status().lastReceivedAt
    for body in [nil, "", " \n\t"] as [String?] {
      check("absent or blank body is ignored instead of failing the run",
        try queue.stageAutomationMessage(sender: knownSender, body: body,
          eventId: String(repeating: "2", count: 64), observedAt: messageDate) == .ignored)
    }
    let staleDate = fixedClock.addingTimeInterval(-WafraLiveCaptureStore.recordTTL - 1)
    check("a Message dated beyond the queue lifetime is ignored",
      try queue.stageAutomationMessage(sender: knownSender, body: messageBody,
        eventId: String(repeating: "3", count: 64), observedAt: staleDate) == .ignored
      && queue.stageAutomationMessage(sender: knownSender, body: messageBody,
        eventId: nil, observedAt: staleDate) == .ignored)
    check("a Message exactly at the queue lifetime is still admitted",
      try queue.stageAutomationMessage(sender: knownSender, body: messageBody,
        eventId: String(repeating: "4", count: 64),
        observedAt: fixedClock.addingTimeInterval(-WafraLiveCaptureStore.recordTTL)) == .accepted)
    check("skipped rows add no queue entry beyond the admitted one",
      try pending().count == countBeforeSkips + 1)
    check("ignored rows never advance the receipt clock",
      try queue.status().lastReceivedAt == receiptsBeforeSkips)
    check("a future-dated Message is still refused visibly",
      try queue.stageAutomationMessage(sender: knownSender, body: messageBody,
        eventId: String(repeating: "5", count: 64),
        observedAt: fixedClock.addingTimeInterval(WafraLiveCaptureStore.maxFutureSkew + 1)) == .invalid
      && queue.stageAutomationMessage(sender: knownSender, body: messageBody, eventId: nil,
        observedAt: fixedClock.addingTimeInterval(WafraLiveCaptureStore.maxFutureSkew + 1)) == .invalid)
    check("a malformed hash is still refused visibly",
      try queue.stageAutomationMessage(sender: knownSender, body: messageBody,
        eventId: "not-a-hash", observedAt: messageDate) == .invalid)
    check("a direction override in a supplied sender is removed, never stored",
      try queue.stageAutomationMessage(sender: "BANK\u{202E}", body: messageBody + " override",
        eventId: nil, observedAt: nil) == .accepted
      && !pending().contains { ($0["sender"] as? String)?.unicodeScalars.contains { $0.value == 0x202E } == true })
    check("the strict stage entry point still refuses an empty sender",
      try queue.stage(sender: "", body: messageBody, eventId: eventId(91_000),
        observedAt: fixedClock) == .invalid)
    check("the strict stage entry point still refuses the empty-GUID hash",
      try queue.stage(sender: knownSender, body: messageBody,
        eventId: WafraLiveCaptureStore.missingMessageIdentifier, observedAt: fixedClock) == .invalid)

    // Published Capture v2 on this binary: its live lane always sends all four
    // fields. Real values stage exactly as before; the fields Apple withholds
    // on iOS 26.1 (GUID -> SHA-256(""), no date) now stage instead of failing.
    let v2Hash = String(repeating: "7", count: 64)
    check("v2 live lane with GUID and date is unchanged",
      try queue.stageAutomationMessage(sender: knownSender, body: messageBody,
        eventId: v2Hash, observedAt: messageDate) == .accepted
      && ids().contains(v2Hash))
    let beforeV2 = try ids()
    check("v2 live lane without GUID or date now stages one UUID row",
      try queue.stageAutomationMessage(sender: knownSender, body: messageBody,
        eventId: WafraLiveCaptureStore.missingMessageIdentifier, observedAt: nil) == .accepted
      && newRows(beforeV2).count == 1)
    let beforeV2Catchup = try pending().count
    check("v2's manual no-input run (Content/Sender absent on Find Messages rows) is ignored",
      try queue.stageAutomationMessage(sender: "", body: "", eventId: v2Hash,
        observedAt: messageDate) == .ignored && pending().count == beforeV2Catchup)

    now = fixedClock.addingTimeInterval(1)
    let reloaded = store(root: automationRoot, now: { now })
    check("automation rows survive a reload and remain valid stored records",
      try !reloaded.status().corrupt && reloaded.listPendingRecords(limit: 50).count == pending().count)
  }

  private static func testNotifications() throws {
    let notificationRoot = root("notifications")
    defer { remove([notificationRoot]) }
    var now = fixedClock
    let queue = store(root: notificationRoot, now: { now })
    check("disabled notification does not enter the queue", try queue.stageNotification(
      text: messageBody, eventId: eventId(90_000), observedAt: fixedClock) == .disabled)
    expectsEntitlementRequired("disabled notification cannot prove setup") {
      try queue.recordNotificationSetupProof(at: fixedClock)
    }
    try grantLifetimeAndEnable(queue)
    try queue.recordNotificationSetupProof(at: fixedClock)
    check("notification setup proof records only the manual action timestamp", try queue.status().notificationSetupProofAt == fixedClock.timeIntervalSince1970
      && queue.status().pending == 0 && queue.status().setupProofAt == nil
      && queue.status().firstNotificationReceivedAt == nil && queue.status().lastReceivedAt == nil)
    expectsThrow("notification setup rejects invalid date") {
      try queue.recordNotificationSetupProof(at: Date(timeIntervalSince1970: .nan))
    }
    check("notification cannot use a message GUID digest", try queue.stageNotification(
      text: messageBody, eventId: String(repeating: "a", count: 64), observedAt: fixedClock) == .invalid)
    check("notification cannot claim a bank sender", try queue.stage(sender: knownSender,
      body: messageBody, eventId: eventId(90_000), observedAt: fixedClock, source: .notification) == .invalid)
    for text in ["", "  \n\t", String(repeating: "a", count: WafraLiveCaptureStore.maxBodyBytes + 1)] {
      check("notification rejects empty or oversized text", try queue.stageNotification(
        text: text, eventId: eventId(90_000), observedAt: fixedClock) == .invalid)
    }
    check("rejected notifications never establish receipts", try queue.status().firstNotificationReceivedAt == nil
      && queue.status().lastNotificationReceivedAt == nil && queue.status().pending == 0)
    let oldManifestURL = notificationRoot.appendingPathComponent("manifest.plist")
    var oldManifest = try PropertyListSerialization.propertyList(from: Data(contentsOf: oldManifestURL), format: nil) as! [String: Any]
    oldManifest.removeValue(forKey: "notificationSetupProofAt")
    oldManifest.removeValue(forKey: "firstNotificationReceivedAt")
    oldManifest.removeValue(forKey: "lastNotificationReceivedAt")
    try PropertyListSerialization.data(fromPropertyList: oldManifest, format: .binary, options: 0).write(to: oldManifestURL, options: .atomic)
    check("old manifests migrate notification diagnostics to unknown", try queue.status().notificationSetupProofAt == nil
      && queue.status().firstNotificationReceivedAt == nil && queue.status().lastNotificationReceivedAt == nil
      && !queue.status().corrupt)
    _ = try queue.stage(sender: knownSender, body: messageBody, eventId: eventId(89_999), observedAt: fixedClock)
    check("SMS retains message source and does not establish notification receipt",
      try decoded(queue.listPendingRecords(limit: 1)[0])?["source"] as? String == "message"
      && queue.status().firstNotificationReceivedAt == nil)
    check("notification stages successfully", try queue.stageNotification(
      text: messageBody, eventId: eventId(90_000), observedAt: fixedClock) == .accepted)
    let rows = try queue.listPendingRecords(limit: 5).compactMap(decoded)
    let notification = rows.first { $0["source"] as? String == "notification" }
    check("notification roundtrips with generic sender and exact text",
      notification?["sender"] as? String == "Wafra Notification" && notification?["text"] as? String == messageBody)
    check("notification admission records receipt without setup or ledger proof", try queue.status().firstNotificationReceivedAt == fixedClock.timeIntervalSince1970
      && queue.status().lastNotificationReceivedAt == fixedClock.timeIntervalSince1970
      && queue.status().setupProofAt == nil && queue.status().firstCapturedAt == nil)
    now = fixedClock.addingTimeInterval(30)
    _ = try queue.stageNotification(text: messageBody, eventId: eventId(90_000), observedAt: fixedClock)
    check("pending replay does not advance notification receipt", try queue.status().lastNotificationReceivedAt == fixedClock.timeIntervalSince1970)
    try queue.acknowledgeRecords(ids: [eventId(90_000)])
    let reopened = store(root: notificationRoot, now: { now })
    check("acknowledged notification replay remains durable and does not requeue", try reopened.stageNotification(
      text: messageBody, eventId: eventId(90_000), observedAt: fixedClock) == .accepted
      && reopened.status().pending == 1 && reopened.status().lastNotificationReceivedAt == fixedClock.timeIntervalSince1970)
    _ = try reopened.stageNotification(text: "second notification", eventId: eventId(90_001), observedAt: now)
    check("later notification advances last receipt while preserving first", try reopened.status().firstNotificationReceivedAt == fixedClock.timeIntervalSince1970
      && reopened.status().lastNotificationReceivedAt == now.timeIntervalSince1970)
    try reopened.acknowledgeRecords(ids: [eventId(89_999)])
    for index in 0..<3 {
      _ = try reopened.stageNotification(text: "notification \(index)", eventId: eventId(90_010 + index), observedAt: now)
    }
    _ = try reopened.stage(sender: knownSender, body: "later SMS", eventId: eventId(90_020), observedAt: now.addingTimeInterval(1))
    let oldReaderRows = try reopened.listPendingRecords(limit: 2, includeNotifications: false)
    check("legacy reader filters notifications before page limit so later SMS is not starved",
      oldReaderRows.count == 1 && oldReaderRows.compactMap(rowId) == [eventId(90_020)])
    try reopened.acknowledgeRecords(ids: oldReaderRows.compactMap(rowId))
    check("legacy reader acknowledgement preserves all notification records", try reopened.status().pending == 4
      && reopened.listPendingRecords(limit: 2, includeNotifications: false).isEmpty)
    let allReaderRows = try reopened.listPendingRecords(limit: 50, includeNotifications: true).compactMap(decoded)
    check("notification-aware reader sees the preserved notification queue",
      allReaderRows.count == 4 && allReaderRows.allSatisfy { $0["source"] as? String == "notification" })
    try reopened.eraseAll()
    check("erase clears notification setup proof and receipts", try reopened.status().notificationSetupProofAt == nil && reopened.status().firstNotificationReceivedAt == nil
      && reopened.status().lastNotificationReceivedAt == nil)
  }

  private static func testCaptureOffNotice() throws {
    var now = fixedClock
    let noticeRoot = root("capture-off-notice")
    let queue = store(root: noticeRoot, now: { now })
    let day = WafraLiveCaptureStore.captureOffNoticeInterval

    check("capture switched off claims one off notice", try queue.claimCaptureOffNotice() == .off)
    check("a second off message stays silent", try queue.claimCaptureOffNotice() == nil)
    now = now.addingTimeInterval(day * 3)
    check("off is announced once, not daily", try queue.claimCaptureOffNotice() == nil)

    _ = try queue.setLocalEntitlementLease(expiresAt: now.addingTimeInterval(60), lifetime: false)
    try queue.setCaptureEnabled(true)
    check("working capture claims no notice", try queue.claimCaptureOffNotice() == nil)

    now = now.addingTimeInterval(120)
    check("a lapsed lease claims a paused notice", try queue.claimCaptureOffNotice() == .paused)
    check("paused stays silent within a day", try queue.claimCaptureOffNotice() == nil)
    check("the throttle survives reopening the store",
      try store(root: noticeRoot, now: { now }).claimCaptureOffNotice() == nil)
    now = now.addingTimeInterval(day - 1)
    check("paused stays silent until a full day passes", try queue.claimCaptureOffNotice() == nil)
    now = now.addingTimeInterval(1)
    check("paused is announced again after a day", try queue.claimCaptureOffNotice() == .paused)
    now = now.addingTimeInterval(-60)
    check("a clock moved backwards notifies rather than staying silent",
      try queue.claimCaptureOffNotice() == .paused)

    try queue.setCaptureEnabled(false)
    check("switching off after a pause is new news", try queue.claimCaptureOffNotice() == .off)

    _ = try queue.setStoreEntitlementLease(
      expiresAt: now.addingTimeInterval(60), lifetime: false, verifiedAt: now)
    try queue.setCaptureEnabled(true)
    now = now.addingTimeInterval(120)
    check("a lapsed store lease claims a paused notice", try queue.claimCaptureOffNotice() == .paused)
    _ = try queue.setStoreEntitlementLease(
      expiresAt: now.addingTimeInterval(60), lifetime: false, verifiedAt: now)
    check("a renewed lease admits the next message", try queue.stage(
      sender: knownSender, body: messageBody, eventId: eventId(97_000), observedAt: now) == .accepted)
    now = now.addingTimeInterval(120)
    check("capture that worked in between announces the next pause within the day",
      try queue.claimCaptureOffNotice() == .paused)

    _ = try queue.setLocalEntitlementLease(expiresAt: nil, lifetime: true)
    try queue.setCaptureEnabled(false)
    check("switching off claims an off notice", try queue.claimCaptureOffNotice() == .off)
    try queue.setCaptureEnabled(true)
    try queue.setCaptureEnabled(false)
    check("turning capture on resets the one-time off notice", try queue.claimCaptureOffNotice() == .off)

    try queue.eraseAll()
    check("erase forgets notice history", try queue.claimCaptureOffNotice() == .off)
  }

  private static func testInstantAlertPreference() throws {
    let alertRoot = root("instant-alerts")
    let queue = store(root: alertRoot)
    check("charge banners are on by default, as on Android", try queue.instantAlertsEnabled())
    try queue.setInstantAlertsEnabled(false)
    check("turning charge banners off persists across reopening",
      try store(root: alertRoot).instantAlertsEnabled() == false)
    try grantLifetimeAndEnable(queue)
    check("capture admission is independent of the banner preference", try queue.stage(
      sender: knownSender, body: messageBody, eventId: eventId(98_000), observedAt: fixedClock) == .accepted)
    try queue.setInstantAlertsEnabled(true)
    check("turning charge banners back on persists", try store(root: alertRoot).instantAlertsEnabled())
    try queue.setInstantAlertsEnabled(false)
    try queue.eraseAll()
    try queue.setInstantAlertsEnabled(true)
    try queue.eraseAll()
    check("erase turns charge banners off, as Android's erase does", try queue.instantAlertsEnabled() == false)
  }

  private static func testApplePay() throws {
    let queueRoot = root("apple-pay")
    let leaseRoot = root("apple-pay-expired-lease")
    defer { remove([queueRoot, leaseRoot]) }
    var now = fixedClock
    let queue = store(root: queueRoot, now: { now })
    let precise = Decimal(string: "9007199254740993.01", locale: Locale(identifier: "en_US_POSIX"))!
    check("disabled Apple Pay admission is refused", try queue.stageApplePay(amount: precise, currency: "AED", merchant: "Shop", eventId: eventId(95_000), observedAt: now) == .disabled)
    expectsEntitlementRequired("disabled Apple Pay setup cannot establish proof") { try queue.recordApplePaySetupProof(at: now) }
    try grantLifetimeAndEnable(queue)
    try queue.recordApplePaySetupProof(at: now)
    check("Apple Pay setup proof creates no money or SMS proof", try queue.status().applePaySetupProofAt == now.timeIntervalSince1970 && queue.status().pending == 0 && queue.status().firstApplePayReceivedAt == nil && queue.status().setupProofAt == nil && queue.status().firstCapturedAt == nil)
    check("missing Wallet amount is ignored without any receipt", try queue.stageApplePay(amount: nil, currency: "AED", merchant: nil, eventId: eventId(95_000), observedAt: now) == .ignored && queue.status().firstApplePayReceivedAt == nil)
    check("incomplete Wallet receipt contains no queued money", try queue.status().lastApplePayIncompleteAt == now.timeIntervalSince1970 && queue.status().applePayPending == 0)
    for value in [Decimal.zero, Decimal(-1), Decimal.nan, Decimal(string: "1000000000000000000")!, Decimal(string: "0.000000001")!] {
      check("invalid Wallet amount refuses admission", try queue.stageApplePay(amount: value, currency: "AED", merchant: "Shop", eventId: eventId(95_000), observedAt: now) == .ignored)
    }
    for currency in ["", "ZZZ", "aed", "AED ", "123"] {
      check("invalid Wallet currency refuses admission", try queue.stageApplePay(amount: precise, currency: currency, merchant: "Shop", eventId: eventId(95_000), observedAt: now) == .ignored)
    }
    for merchant in [String(repeating: "a", count: 97), String(repeating: "🛒", count: 49), "Shop\u{0000}"] {
      check("invalid Wallet merchant refuses admission", try queue.stageApplePay(amount: precise, currency: "AED", merchant: merchant, eventId: eventId(95_000), observedAt: now) == .ignored)
    }
    check("Wallet accepts merchant names at the 96-character converter boundary", try queue.stageApplePay(amount: Decimal(1), currency: "AED", merchant: String(repeating: "a", count: 96), eventId: eventId(94_999), observedAt: now) == .accepted)
    try queue.acknowledgeRecords(ids: [eventId(94_999)])
    check("Wallet rejects message GUID hashes", try queue.stageApplePay(amount: precise, currency: "AED", merchant: "Shop", eventId: String(repeating: "a", count: 64), observedAt: now) == .invalid)
    check("Wallet exact decimal stages durably", try queue.stageApplePay(amount: precise, currency: "AED", merchant: " Shop ", eventId: eventId(95_000), observedAt: now) == .accepted)
    let walletRows = try queue.listPendingApplePayRecords(limit: 5)
    let outer = decoded(walletRows[0])!
    let payload = decoded(outer["text"] as! String)!
    check("Wallet roundtrip retains exact decimal and only known Wallet fields", outer["source"] as? String == "apple-pay" && outer["sender"] as? String == "Wafra Apple Pay" && payload["amount"] as? String == "9007199254740993.01" && payload["currency"] as? String == "AED" && payload["merchant"] as? String == "Shop" && Set(payload.keys) == Set(["amount", "currency", "merchant"]))
    let protected = queueRoot.appendingPathComponent("records/\(eventId(95_000)).json")
    check("Wallet file retains native data protection", try FileManager.default.attributesOfItem(atPath: protected.path)[.protectionKey] as? FileProtectionType == .completeUntilFirstUserAuthentication)
    check("Wallet receipt is not SMS ledger proof", try queue.status().firstApplePayReceivedAt == now.timeIntervalSince1970 && queue.status().lastApplePayReceivedAt == now.timeIntervalSince1970 && queue.status().firstCapturedAt == nil && queue.status().firstNotificationReceivedAt == nil)
    now = now.addingTimeInterval(30)
    _ = try queue.stageApplePay(amount: precise, currency: "AED", merchant: "Shop", eventId: eventId(95_000), observedAt: fixedClock)
    check("Wallet replay leaves receipt unchanged", try queue.status().lastApplePayReceivedAt == fixedClock.timeIntervalSince1970)
    for index in 1...3 { _ = try queue.stageApplePay(amount: Decimal(10), currency: "USD", merchant: nil, eventId: eventId(95_000 + index), observedAt: fixedClock) }
    _ = try queue.stage(sender: knownSender, body: messageBody, eventId: eventId(95_100), observedAt: now)
    _ = try queue.stageNotification(text: messageBody, eventId: eventId(95_101), observedAt: now)
    check("Wallet-only reader excludes SMS and notifications", try queue.listPendingApplePayRecords(limit: 50).count == 4 && queue.status().applePayPending == 4)
    let legacy = try queue.listPendingRecords(limit: 2, includeNotifications: false)
    check("legacy SMS reader never exposes Wallet and filters before page limit", legacy.compactMap(rowId) == [eventId(95_100)])
    let prior = try queue.listPendingRecords(limit: 2)
    check("notification reader never exposes Wallet and filters before page limit", prior.compactMap(rowId) == [eventId(95_100), eventId(95_101)])
    try queue.acknowledgeRecords(ids: prior.compactMap(rowId))
    check("older JS acknowledgement leaves all Wallet records durable", try queue.status().pending == 4 && queue.listPendingRecords(limit: 50).isEmpty)
    try queue.acknowledgeRecords(ids: [eventId(95_000)])
    let reopened = store(root: queueRoot, now: { now })
    check("acknowledged Wallet replay remains durable", try reopened.stageApplePay(amount: precise, currency: "AED", merchant: "Shop", eventId: eventId(95_000), observedAt: fixedClock) == .accepted && reopened.status().pending == 3)
    try reopened.setCaptureEnabled(false)
    let incompleteBeforeDisable = try reopened.status().lastApplePayIncompleteAt
    check("disabled incomplete Wallet input cannot advance diagnostics", try reopened.stageApplePay(amount: nil, currency: "", merchant: nil, eventId: eventId(95_900), observedAt: now) == .disabled && reopened.status().lastApplePayIncompleteAt == incompleteBeforeDisable)
    try reopened.setCaptureEnabled(true)
    // A future source is not evidence of corruption. Keep it for a capable reader.
    let futureId = eventId(95_001)
    let futureURL = queueRoot.appendingPathComponent("records/\(futureId).json")
    var futureRecord = try JSONSerialization.jsonObject(with: Data(contentsOf: futureURL)) as! [String: Any]
    futureRecord["source"] = "future-wallet-source"
    try JSONSerialization.data(withJSONObject: futureRecord, options: .sortedKeys).write(to: futureURL)
    _ = try reopened.listPendingApplePayRecords(limit: 50)
    try reopened.acknowledgeRecords(ids: [futureId])
    check("unknown future native source stays pending and does not discard other records", try reopened.status().pending == 3 && !reopened.status().corrupt && FileManager.default.fileExists(atPath: futureURL.path))
    check("Wallet rejects malformed receipt dates without adding money", try reopened.stageApplePay(amount: Decimal(10), currency: "AED", merchant: nil, eventId: eventId(95_950), observedAt: Date(timeIntervalSince1970: .nan)) == .invalid)
    let leased = store(root: leaseRoot, now: { now })
    _ = try leased.setLocalEntitlementLease(expiresAt: now.addingTimeInterval(1), lifetime: false)
    try leased.setCaptureEnabled(true)
    now = now.addingTimeInterval(2)
    check("expired lease blocks valid and incomplete Wallet admissions", try leased.stageApplePay(amount: Decimal(10), currency: "AED", merchant: nil, eventId: eventId(95_960), observedAt: now) == .disabled && leased.stageApplePay(amount: nil, currency: "", merchant: nil, eventId: eventId(95_961), observedAt: now) == .disabled && leased.status().pending == 0 && leased.status().lastApplePayIncompleteAt == nil)
    expectsEntitlementRequired("expired lease blocks Apple Pay setup proof") { try leased.recordApplePaySetupProof(at: now) }
    try reopened.eraseAll()
    check("erase clears Wallet receipts and setup proof", try reopened.status().firstApplePayReceivedAt == nil && reopened.status().lastApplePayReceivedAt == nil && reopened.status().applePaySetupProofAt == nil && reopened.status().lastApplePayIncompleteAt == nil && reopened.status().applePayPending == 0)
  }

  /// Wallet "Card or Pass" is optional. Its sanitized form travels in the
  /// record body so the app can post a linked card on its own; it can never
  /// decide whether a payment is queued, and a card-less body stays v1.
  private static func testApplePayCardOrPass() throws {
    let queueRoot = root("apple-pay-card")
    let plainRoot = root("apple-pay-card-plain")
    defer { remove([queueRoot, plainRoot]) }
    var now = fixedClock
    let queue = store(root: queueRoot, now: { now })
    let plain = store(root: plainRoot, now: { now })
    try grantLifetimeAndEnable(queue)
    try grantLifetimeAndEnable(plain)
    func recordBytes(_ root: URL, _ id: String) -> Data? {
      try? Data(contentsOf: root.appendingPathComponent("records/\(id).json"))
    }

    // Shared table with the JS reader (scripts/test/fixtures/apple-pay-card-or-pass.json).
    let table = try JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: "scripts/test/fixtures/apple-pay-card-or-pass.json"))) as! [String: Any]
    for row in table["cases"] as! [[String: Any]] {
      let input = row["input"] as! String
      let expected = row["expected"] as? String
      let once = WafraLiveCaptureStore.sanitizedApplePayCardOrPass(input)
      check("Card or Pass table: \(row["name"] as! String)", once == expected && WafraLiveCaptureStore.sanitizedApplePayCardOrPass(once) == once && (once?.utf16.count ?? 0) <= WafraLiveCaptureStore.maxApplePayCardOrPassCharacters)
    }

    // Same payment with and without a card: the card is in the body only when
    // something usable survives sanitizing; otherwise the bytes are identical.
    let cards: [String?] = [nil, "Visa Gold 1234", "", "a\u{202E}b", String(repeating: "a", count: 500), "\u{0000}"]
    for (index, card) in cards.enumerated() {
      let id = eventId(97_000 + index)
      let sanitized = WafraLiveCaptureStore.sanitizedApplePayCardOrPass(card)
      check("payment with card case \(index + 1) is accepted", try queue.stageApplePay(amount: Decimal(string: "12.5")!, currency: "AED", merchant: "Shop", cardOrPass: card, eventId: id, observedAt: fixedClock) == .accepted)
      check("payment without card case \(index + 1) is accepted", try plain.stageApplePay(amount: Decimal(string: "12.5")!, currency: "AED", merchant: "Shop", eventId: id, observedAt: fixedClock) == .accepted)
      check("record bytes differ only by a usable card, case \(index + 1)", recordBytes(queueRoot, id) != nil && (recordBytes(queueRoot, id) == recordBytes(plainRoot, id)) == (sanitized == nil))
      check("replay with the same card is the same record, case \(index + 1)", try queue.stageApplePay(amount: Decimal(string: "12.5")!, currency: "AED", merchant: "Shop", cardOrPass: card, eventId: id, observedAt: fixedClock) == .accepted)
      check("replay with a different card is refused, case \(index + 1)", try queue.stageApplePay(amount: Decimal(string: "12.5")!, currency: "AED", merchant: "Shop", cardOrPass: "Other Card", eventId: id, observedAt: fixedClock) == .invalid)
    }
    let pendingBodies = try queue.listPendingApplePayRecords(limit: 50).compactMap { decoded($0)?["text"] as? String }
    check("a card-less Apple Pay body is exactly the v1 body", pendingBodies.first == #"{"amount":"12.5","currency":"AED","merchant":"Shop"}"#)
    check("a card body carries only the sanitized card, keys sorted", pendingBodies.contains(#"{"amount":"12.5","cardOrPass":"Visa Gold 1234","currency":"AED","merchant":"Shop"}"#) && pendingBodies.contains(#"{"amount":"12.5","cardOrPass":"ab","currency":"AED","merchant":"Shop"}"#))
    check("unusable card text never reaches a body", pendingBodies.filter { $0.contains("cardOrPass") }.count == 3 && !pendingBodies.contains { $0.contains("\u{202E}") || $0.contains("Other Card") || $0.contains(#""cardOrPass":"""#) })
    try queue.acknowledgeRecords(ids: [eventId(97_001)])
    try plain.acknowledgeRecords(ids: [eventId(97_001)])
    check("acknowledged replay with the same card is accepted", try queue.stageApplePay(amount: Decimal(string: "12.5")!, currency: "AED", merchant: "Shop", cardOrPass: "Visa Gold 1234", eventId: eventId(97_001), observedAt: fixedClock) == .accepted)
    check("acknowledged replay with a new card is refused (digest covers the card)", try queue.stageApplePay(amount: Decimal(string: "12.5")!, currency: "AED", merchant: "Shop", cardOrPass: "Amex", eventId: eventId(97_001), observedAt: fixedClock) == .invalid)
    check("Card or Pass does not loosen merchant validation", try queue.stageApplePay(amount: Decimal(5), currency: "AED", merchant: "Shop\u{0000}", cardOrPass: "Visa", eventId: eventId(97_030), observedAt: now) == .ignored)
    check("Card or Pass cannot rescue a missing amount", try queue.stageApplePay(amount: nil, currency: "AED", merchant: "Shop", cardOrPass: "Visa", eventId: eventId(97_031), observedAt: now) == .ignored)

    // Observations: one per newly queued payment (replays add none), newest last, bounded.
    let observations = try queue.recentApplePayCardObservations()
    check("each new receipt adds exactly one observation; replays and refusals add none", observations.count == WafraLiveCaptureStore.maxApplePayCardObservations && observations.map { $0.cardOrPass } == ["Visa Gold 1234", nil, "ab", String(repeating: "a", count: 80), nil])
    check("plain receipts record that no card was sent", try plain.recentApplePayCardObservations().allSatisfy { $0.cardOrPass == nil })
    check("card observations are not money: pending count is unchanged", try queue.status().applePayPending == 5)
    now = now.addingTimeInterval(10)
    _ = try queue.stageApplePay(amount: Decimal(7), currency: "AED", merchant: "Shop", cardOrPass: "Amex", eventId: eventId(97_040), observedAt: now)
    let latest = try queue.recentApplePayCardObservations()
    check("observation ring keeps the newest five", latest.count == 5 && latest.last == WafraApplePayCardObservation(receivedAt: now.timeIntervalSince1970, cardOrPass: "Amex"))
    try queue.acknowledgeRecords(ids: (try queue.listPendingApplePayRecords(limit: 50)).compactMap(rowId))
    check("draining the queue keeps the observations for the setup screen", try queue.status().applePayPending == 0 && queue.recentApplePayCardObservations().count == 5)

    // Older and malformed manifests.
    let manifestURL = queueRoot.appendingPathComponent("manifest.plist")
    var manifest = try PropertyListSerialization.propertyList(from: Data(contentsOf: manifestURL), format: nil) as! [String: Any]
    manifest["applePayCardObservations"] = [["receivedAt": "not-a-number"]]
    try PropertyListSerialization.data(fromPropertyList: manifest, format: .binary, options: 0).write(to: manifestURL, options: .atomic)
    check("malformed observations are dropped, not queue corruption", try queue.recentApplePayCardObservations().isEmpty && !queue.status().corrupt && queue.status().lastApplePayReceivedAt == now.timeIntervalSince1970)
    manifest.removeValue(forKey: "applePayCardObservations")
    try PropertyListSerialization.data(fromPropertyList: manifest, format: .binary, options: 0).write(to: manifestURL, options: .atomic)
    check("manifests without observations decode", try queue.recentApplePayCardObservations().isEmpty && !queue.status().corrupt)

    // Purge prunes expired observations durably, like the records they describe.
    _ = try queue.stageApplePay(amount: Decimal(9), currency: "AED", merchant: "Shop", cardOrPass: "Visa", eventId: eventId(97_050), observedAt: now)
    try queue.acknowledgeRecords(ids: [eventId(97_050)])
    now = now.addingTimeInterval(WafraLiveCaptureStore.recordTTL + 60)
    _ = try queue.purgeExpired()
    let purged = try PropertyListSerialization.propertyList(from: Data(contentsOf: manifestURL), format: nil) as! [String: Any]
    check("purge removes expired observations from the stored manifest", (purged["applePayCardObservations"] as? [Any])?.isEmpty ?? true)
    check("expired observations are not served", try queue.recentApplePayCardObservations().isEmpty)
    _ = try queue.stageApplePay(amount: Decimal(9), currency: "AED", merchant: "Shop", cardOrPass: "Visa", eventId: eventId(97_060), observedAt: now)
    try queue.eraseAll()
    check("erase clears card observations", try queue.recentApplePayCardObservations().isEmpty)

    // A stored body whose card is not in its own sanitized form is not served.
    let tamperRoot = root("apple-pay-card-tamper")
    defer { remove([tamperRoot]) }
    let tamperQueue = store(root: tamperRoot, now: { now })
    try grantLifetimeAndEnable(tamperQueue)
    check("tamper fixture stages", try tamperQueue.stageApplePay(amount: Decimal(3), currency: "AED", merchant: "Shop", cardOrPass: "ab", eventId: eventId(97_070), observedAt: now) == .accepted)
    let tamperedURL = tamperRoot.appendingPathComponent("records/\(eventId(97_070)).json")
    let original = try String(contentsOf: tamperedURL, encoding: .utf8)
    let tampered = original.replacingOccurrences(of: #"\"cardOrPass\":\"ab\""#, with: #"\"cardOrPass\":\"a \""#)
    check("tamper fixture keeps the record length", tampered != original && tampered.utf8.count == original.utf8.count)
    try tampered.write(to: tamperedURL, atomically: true, encoding: .utf8)
    check("an unsanitized stored card is never served", try tamperQueue.listPendingApplePayRecords(limit: 50).isEmpty)
  }

  static func main() throws {
    if try runChildIfRequested() { return }

    let basicRoot = root("basic")
    let validationRoot = root("validation")
    let orderingRoot = root("ordering")
    let precisionRoot = root("precision")
    let processRoot = root("process")
    let raceRoot = root("race")
    let reentrantNowRoot = root("reentrant-now")
    let expiryRoot = root("expiry")
    let expiryDeletionFailureRoot = root("expiry-deletion-failure")
    let countRoot = root("count-capacity")
    let byteRoot = root("byte-capacity")
    let corruptionRoot = root("corruption")
    let manifestCorruptionRoot = root("manifest-corruption")
    let regularOrphanRoot = root("regular-orphan")
    let hiddenOrphanRoot = root("hidden-orphan")
    let deletionFailureRoot = root("deletion-failure")
    let acknowledgementDeletionFailureRoot = root("ack-deletion-failure")
    let acknowledgedRetryRoot = root("acknowledged-retry")
    let partialManifestRoot = root("partial-manifest")
    let unicodeDigestRoot = root("unicode-digest")
    let automationInputProbeRoot = root("automation-input-probe")
    let milestoneRoot = root("milestones")
    let eraseRoot = root("erase")
    let localLeaseRoot = root("local-lease")
    let storeLeaseRoot = root("store-lease")
    let skewedLeaseRoot = root("skewed-store-lease")
    let nearLeaseRoot = root("near-store-lease")
    let combinedLeaseRoot = root("combined-lease")
    let disabledPurgeRoot = root("disabled-purge")
    let oldManifestRoot = root("old-manifest")
    let malformedLeaseRoot = root("malformed-lease")
    let legacyEmptyGuidRoot = root("legacy-empty-guid")
    let roots = [
      basicRoot, validationRoot, orderingRoot, precisionRoot, processRoot, raceRoot,
      reentrantNowRoot, expiryRoot, expiryDeletionFailureRoot,
      countRoot, byteRoot, corruptionRoot, manifestCorruptionRoot, regularOrphanRoot,
      hiddenOrphanRoot, deletionFailureRoot, acknowledgementDeletionFailureRoot,
      acknowledgedRetryRoot, milestoneRoot, eraseRoot,
      partialManifestRoot, unicodeDigestRoot, automationInputProbeRoot,
      localLeaseRoot, storeLeaseRoot, skewedLeaseRoot, nearLeaseRoot, combinedLeaseRoot, disabledPurgeRoot,
      oldManifestRoot, malformedLeaseRoot,
      legacyEmptyGuidRoot,
    ]
    defer { remove(roots) }

    let basic = store(root: basicRoot)
    check("capture starts disabled", try basic.status().enabled == false)
    check("disabled-by-default state persists", try store(root: basicRoot).status().enabled == false)
    check(
      "disabled staging writes nothing",
      try basic.stage(
        sender: knownSender,
        body: messageBody,
        eventId: eventId(1),
        observedAt: fixedClock
      ) == .disabled
    )
    check("disabled staging leaves the queue empty", try basic.status().pending == 0)
    try basic.setCaptureEnabled(false)
    check("explicit disable always works without an entitlement lease", try !basic.status().enabled)
    expectsEntitlementRequired("capture cannot be enabled without a valid entitlement lease") {
      try basic.setCaptureEnabled(true)
    }
    check(
      "failed enablement preserves raw consent as disabled",
      try !basic.status().enabled && !basic.status().entitled
    )
    try grantLifetimeAndEnable(basic)
    check(
      "lifetime local entitlement survives a fresh store instance",
      try store(root: basicRoot).status().entitled
    )
    check(
      "known sender is staged",
      try basic.stage(
        sender: knownSender,
        body: messageBody,
        eventId: eventId(1),
        observedAt: fixedClock
      ) == .accepted
    )
    let basicRows = try basic.listPendingRecords(limit: 50)
    check("stable listing returns one record", basicRows.count == 1)
    let basicObject = basicRows.first.flatMap(decoded)
    check(
      "serialized record has the exact live-message shape",
      basicObject?["v"] as? Int == 1
        && basicObject?["id"] as? String == eventId(1)
        && basicObject?["text"] as? String == messageBody
        && basicObject?["sender"] as? String == knownSender
        && basicObject?["observedAt"] as? String == "2026-08-24T16:00:00.000Z"
        && basicObject?["source"] as? String == "message"
        && basicObject?.count == 6
    )
    check(
      "identical retry is idempotent",
      try basic.stage(
        sender: knownSender,
        body: messageBody,
        eventId: eventId(1),
        observedAt: fixedClock
      ) == .accepted && basic.status().pending == 1
    )
    let conflictResult = try basic.stage(
      sender: knownSender,
      body: messageBody + "-different",
      eventId: eventId(1),
      observedAt: fixedClock
    )
    let rowsAfterConflict = try basic.listPendingRecords(limit: 50)
    check(
      "conflicting event ID reuse is rejected",
      conflictResult == .invalid && rowsAfterConflict.count == 1
    )
    check(
      "conflicting event ID reuse leaves original serialized bytes unchanged",
      rowsAfterConflict == basicRows && decoded(rowsAfterConflict[0])?["text"] as? String == messageBody
    )
    try basic.acknowledgeRecords(ids: [eventId(1)])
    check("ack removes only the named snapshot row", try basic.status().pending == 0)
    try basic.acknowledgeRecords(ids: [eventId(1)])
    check("ack is idempotent for missing IDs", try basic.status().pending == 0)
    check("capture enablement persists", try store(root: basicRoot).status().enabled)

    var localLeaseClock = fixedClock
    let localLease = store(root: localLeaseRoot, now: { localLeaseClock })
    let localExpiry = fixedClock.addingTimeInterval(120)
    check(
      "first finite local lease is persisted",
      try localLease.setLocalEntitlementLease(expiresAt: localExpiry, lifetime: false)
    )
    try localLease.setCaptureEnabled(true)
    check(
      "finite local lease is entitled strictly before expiry",
      try localLease.status().enabled && localLease.status().entitled
    )
    check(
      "a later local lease cannot extend the persisted trial boundary",
      try !localLease.setLocalEntitlementLease(
        expiresAt: localExpiry.addingTimeInterval(120),
        lifetime: false
      )
    )
    check(
      "a shorter local lease can tighten the persisted trial boundary",
      try localLease.setLocalEntitlementLease(
        expiresAt: localExpiry.addingTimeInterval(-30),
        lifetime: false
      )
    )
    localLeaseClock = localExpiry.addingTimeInterval(-30)
    check(
      "finite local lease is denied at its exact expiry while consent remains enabled",
      try localLease.status().enabled && !localLease.status().entitled
    )
    check(
      "an expired lease makes staging fail closed without changing consent",
      try localLease.stage(
        sender: knownSender,
        body: messageBody,
        eventId: eventId(70_000),
        observedAt: localLeaseClock
      ) == .disabled && localLease.status().enabled
    )
    expectsEntitlementRequired("expired local lease cannot re-enable capture") {
      try localLease.setCaptureEnabled(true)
    }
    check(
      "founder lifetime can upgrade an expired finite local lease",
      try localLease.setLocalEntitlementLease(expiresAt: nil, lifetime: true)
        && localLease.status().entitled
    )
    check(
      "finite local input cannot downgrade founder lifetime",
      try !localLease.setLocalEntitlementLease(
        expiresAt: localLeaseClock.addingTimeInterval(300),
        lifetime: false
      ) && localLease.status().entitled
    )
    expectsThrow("local lease rejects the inactive nil shape") {
      _ = try localLease.setLocalEntitlementLease(expiresAt: nil, lifetime: false)
    }
    expectsThrow("local lease rejects lifetime plus an expiry") {
      _ = try localLease.setLocalEntitlementLease(expiresAt: localExpiry, lifetime: true)
    }
    expectsThrow("local lease rejects a non-finite expiry") {
      _ = try localLease.setLocalEntitlementLease(
        expiresAt: Date(timeIntervalSince1970: .nan),
        lifetime: false
      )
    }
    expectsThrow("local lease rejects a pre-epoch expiry") {
      _ = try localLease.setLocalEntitlementLease(
        expiresAt: Date(timeIntervalSince1970: -1),
        lifetime: false
      )
    }

    var storeLeaseClock = fixedClock
    let storeLease = store(root: storeLeaseRoot, now: { storeLeaseClock })
    let storeExpiry = fixedClock.addingTimeInterval(180)
    check(
      "newer finite store lease is persisted",
      try storeLease.setStoreEntitlementLease(
        expiresAt: storeExpiry,
        lifetime: false,
        verifiedAt: fixedClock
      )
    )
    check("finite store lease grants entitlement", try storeLease.status().entitled)
    check(
      "an identical store snapshot at the same revision is accepted idempotently",
      try storeLease.setStoreEntitlementLease(
        expiresAt: storeExpiry,
        lifetime: false,
        verifiedAt: fixedClock
      )
    )
    check(
      "a conflicting store snapshot at the same revision is ignored",
      try !storeLease.setStoreEntitlementLease(
        expiresAt: storeExpiry.addingTimeInterval(180),
        lifetime: false,
        verifiedAt: fixedClock
      )
    )
    check(
      "older inactive store snapshot is ignored",
      try !storeLease.setStoreEntitlementLease(
        expiresAt: nil,
        lifetime: false,
        verifiedAt: fixedClock.addingTimeInterval(-1)
      ) && storeLease.status().entitled
    )
    let renewedStoreExpiry = storeExpiry.addingTimeInterval(180)
    check(
      "newer store renewal replaces the expiry",
      try storeLease.setStoreEntitlementLease(
        expiresAt: renewedStoreExpiry,
        lifetime: false,
        verifiedAt: fixedClock.addingTimeInterval(1)
      )
    )
    storeLeaseClock = storeExpiry
    check("store renewal remains active beyond the prior expiry", try storeLease.status().entitled)
    check(
      "newer inactive store snapshot clears the grant and persists its revision",
      try storeLease.setStoreEntitlementLease(
        expiresAt: nil,
        lifetime: false,
        verifiedAt: fixedClock.addingTimeInterval(2)
      ) && !storeLease.status().entitled
    )
    check(
      "snapshot at the inactive revision cannot restore a store grant",
      try !storeLease.setStoreEntitlementLease(
        expiresAt: renewedStoreExpiry,
        lifetime: false,
        verifiedAt: fixedClock.addingTimeInterval(2)
      ) && !storeLease.status().entitled
    )
    check(
      "newer lifetime store lease grants entitlement",
      try storeLease.setStoreEntitlementLease(
        expiresAt: nil,
        lifetime: true,
        verifiedAt: fixedClock.addingTimeInterval(3)
      ) && storeLease.status().entitled
    )
    expectsThrow("store lease rejects lifetime plus an expiry") {
      _ = try storeLease.setStoreEntitlementLease(
        expiresAt: renewedStoreExpiry,
        lifetime: true,
        verifiedAt: fixedClock.addingTimeInterval(4)
      )
    }
    expectsThrow("store lease rejects a non-finite verification time") {
      _ = try storeLease.setStoreEntitlementLease(
        expiresAt: nil,
        lifetime: false,
        verifiedAt: Date(timeIntervalSince1970: .infinity)
      )
    }
    expectsThrow("store lease rejects a non-finite expiry") {
      _ = try storeLease.setStoreEntitlementLease(
        expiresAt: Date(timeIntervalSince1970: .nan),
        lifetime: false,
        verifiedAt: fixedClock.addingTimeInterval(4)
      )
    }
    expectsThrow("store lease rejects a pre-epoch verification time") {
      _ = try storeLease.setStoreEntitlementLease(
        expiresAt: nil,
        lifetime: false,
        verifiedAt: Date(timeIntervalSince1970: -1)
      )
    }

    // A phone whose clock was a day ahead at one store check and was then set
    // right. The saved revision is later than any honest answer can be, so it
    // used to refuse every one of them, a new purchase included.
    var skewedClock = fixedClock.addingTimeInterval(86_400)
    let skewedLease = store(root: skewedLeaseRoot, now: { skewedClock })
    _ = try skewedLease.setStoreEntitlementLease(
      expiresAt: nil,
      lifetime: false,
      verifiedAt: skewedClock
    )
    skewedClock = fixedClock
    check(
      "a store answer is accepted over a saved revision that lies in the future",
      try skewedLease.setStoreEntitlementLease(
        expiresAt: fixedClock.addingTimeInterval(180),
        lifetime: false,
        verifiedAt: fixedClock
      ) && skewedLease.status().entitled
    )
    check(
      "the accepted revision then orders later answers as before",
      try !skewedLease.setStoreEntitlementLease(
        expiresAt: nil,
        lifetime: false,
        verifiedAt: fixedClock.addingTimeInterval(-1)
      ) && skewedLease.status().entitled
    )
    let nearClock = fixedClock
    let nearLease = store(root: nearLeaseRoot, now: { nearClock })
    _ = try nearLease.setStoreEntitlementLease(
      expiresAt: fixedClock.addingTimeInterval(3_600),
      lifetime: false,
      verifiedAt: fixedClock.addingTimeInterval(WafraLiveCaptureStore.maxFutureSkew)
    )
    check(
      "a saved revision within the allowed clock skew still refuses an older answer",
      try !nearLease.setStoreEntitlementLease(
        expiresAt: nil,
        lifetime: false,
        verifiedAt: fixedClock
      ) && nearLease.status().entitled
    )

    var combinedLeaseClock = fixedClock
    let combinedLease = store(root: combinedLeaseRoot, now: { combinedLeaseClock })
    _ = try combinedLease.setLocalEntitlementLease(
      expiresAt: fixedClock.addingTimeInterval(60),
      lifetime: false
    )
    _ = try combinedLease.setStoreEntitlementLease(
      expiresAt: fixedClock.addingTimeInterval(120),
      lifetime: false,
      verifiedAt: fixedClock
    )
    combinedLeaseClock = fixedClock.addingTimeInterval(60)
    check(
      "effective entitlement uses the later valid local-or-store boundary",
      try combinedLease.status().entitled
    )
    combinedLeaseClock = fixedClock.addingTimeInterval(120)
    check(
      "effective entitlement is denied at the maximum exact expiry",
      try !combinedLease.status().entitled
    )

    var disabledPurgeClock = fixedClock
    let disabledPurge = store(root: disabledPurgeRoot, now: { disabledPurgeClock })
    try grantLifetimeAndEnable(disabledPurge)
    let disabledPurgeId = eventId(71_000)
    _ = try disabledPurge.stage(
      sender: knownSender,
      body: messageBody,
      eventId: disabledPurgeId,
      observedAt: disabledPurgeClock
    )
    let disabledPurgeFile = disabledPurgeRoot
      .appendingPathComponent("records", isDirectory: true)
      .appendingPathComponent(disabledPurgeId + ".json", isDirectory: false)
    try disabledPurge.setCaptureEnabled(false)
    disabledPurgeClock = fixedClock.addingTimeInterval(WafraLiveCaptureStore.recordTTL + 1)
    let disabledPurgeResult = try disabledPurge.stage(
      sender: knownSender,
      body: messageBody,
      eventId: eventId(71_001),
      observedAt: disabledPurgeClock
    )
    check(
      "disabled staging physically purges expired source before denying admission",
      try disabledPurgeResult == .disabled
        && !FileManager.default.fileExists(atPath: disabledPurgeFile.path)
        && disabledPurge.status().pending == 0
    )

    let oldManifestSeed = store(root: oldManifestRoot)
    try grantLifetimeAndEnable(oldManifestSeed)
    _ = try oldManifestSeed.stage(
      sender: knownSender,
      body: messageBody,
      eventId: eventId(72_000),
      observedAt: fixedClock
    )
    let oldManifestURL = oldManifestRoot.appendingPathComponent("manifest.plist")
    var oldManifest = try PropertyListSerialization.propertyList(
      from: Data(contentsOf: oldManifestURL),
      format: nil
    ) as! [String: Any]
    for key in [
      "localEntitlementLifetime", "localEntitlementExpiresAt",
      "storeEntitlementLifetime", "storeEntitlementExpiresAt", "storeEntitlementVerifiedAt",
    ] {
      oldManifest.removeValue(forKey: key)
    }
    try PropertyListSerialization.data(
      fromPropertyList: oldManifest,
      format: .binary,
      options: 0
    ).write(to: oldManifestURL, options: .atomic)
    let migratedOldManifest = store(root: oldManifestRoot)
    let oldManifestStage = try migratedOldManifest.stage(
      sender: knownSender,
      body: messageBody,
      eventId: eventId(72_001),
      observedAt: fixedClock
    )
    let oldManifestStatus = try migratedOldManifest.status()
    check(
      "old enabled manifest without lease migrates fail closed without deleting pending source",
      oldManifestStage == .disabled
        && oldManifestStatus.enabled
        && !oldManifestStatus.entitled
        && oldManifestStatus.pending == 1
    )

    let malformedLeaseSeed = store(root: malformedLeaseRoot)
    try grantLifetimeAndEnable(malformedLeaseSeed)
    _ = try malformedLeaseSeed.stage(
      sender: knownSender,
      body: messageBody,
      eventId: eventId(73_000),
      observedAt: fixedClock
    )
    let malformedLeaseURL = malformedLeaseRoot.appendingPathComponent("manifest.plist")
    var malformedLease = try PropertyListSerialization.propertyList(
      from: Data(contentsOf: malformedLeaseURL),
      format: nil
    ) as! [String: Any]
    malformedLease["localEntitlementLifetime"] = true
    malformedLease["localEntitlementExpiresAt"] = fixedClock.addingTimeInterval(60)
      .timeIntervalSince1970
    try PropertyListSerialization.data(
      fromPropertyList: malformedLease,
      format: .binary,
      options: 0
    ).write(to: malformedLeaseURL, options: .atomic)
    let malformedLeaseStatus = try store(root: malformedLeaseRoot).status()
    check(
      "malformed entitlement metadata fails closed through the corruption tombstone",
      !malformedLeaseStatus.enabled
        && !malformedLeaseStatus.entitled
        && malformedLeaseStatus.pending == 0
        && malformedLeaseStatus.corrupt
    )

    let validation = store(root: validationRoot)
    try grantLifetimeAndEnable(validation)
    check(
      "an unlisted alphanumeric sender is staged for the shared parser",
      try validation.stage(
        sender: "UNLISTED-BANK-ALERT",
        body: messageBody,
        eventId: eventId(3),
        observedAt: fixedClock
      ) == .accepted
    )
    check(
      "an unlisted phone-number sender is staged for the shared parser",
      try validation.stage(
        sender: "+971501234567",
        body: messageBody,
        eventId: eventId(4),
        observedAt: fixedClock
      ) == .accepted
    )
    let unlistedRows = try validation.listPendingRecords(limit: 50)
      .compactMap(decoded)
    check(
      "native admission preserves unlisted sender and body values for the shared parser",
      unlistedRows.count == 2
        && unlistedRows.allSatisfy { $0["text"] as? String == messageBody }
        && Set(unlistedRows.compactMap { $0["sender"] as? String })
          == Set(["UNLISTED-BANK-ALERT", "+971501234567"])
    )
    let appleMessageHash = String(repeating: "a", count: 64)
    check(
      "canonical lowercase Apple Message SHA-256 identity is staged unchanged",
      try validation.stage(
        sender: knownSender,
        body: messageBody,
        eventId: appleMessageHash,
        observedAt: fixedClock
      ) == .accepted
        && validation.listPendingRecords(limit: 50).compactMap(rowId)
          .contains(appleMessageHash)
    )
    check(
      "uppercase Apple Message SHA-256 identity is rejected as noncanonical",
      try validation.stage(
        sender: knownSender,
        body: messageBody,
        eventId: appleMessageHash.uppercased(),
        observedAt: fixedClock
      ) == .invalid
    )
    check(
      "empty Message GUID SHA-256 identity is rejected",
      try validation.stage(
        sender: knownSender,
        body: messageBody,
        eventId: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
        observedAt: fixedClock
      ) == .invalid
    )
    // Upgrade fixture: an older binary could admit this digest. Keep its
    // manifest readable so rejection of new input never deletes other alerts.
    let emptyGuidHash = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    let legacySourceId = String(repeating: "c", count: 64)
    let unrelatedId = String(repeating: "d", count: 64)
    let legacySeed = store(root: legacyEmptyGuidRoot)
    try grantLifetimeAndEnable(legacySeed)
    _ = try legacySeed.stage(sender: knownSender, body: messageBody,
      eventId: legacySourceId, observedAt: fixedClock)
    _ = try legacySeed.stage(sender: knownSender, body: messageBody,
      eventId: unrelatedId, observedAt: fixedClock)
    let legacyManifestURL = legacyEmptyGuidRoot.appendingPathComponent("manifest.plist")
    var legacyManifest = try PropertyListSerialization.propertyList(
      from: Data(contentsOf: legacyManifestURL), format: nil) as! [String: Any]
    var legacyRecords = legacyManifest["records"] as! [String: Any]
    legacyRecords[emptyGuidHash] = legacyRecords.removeValue(forKey: legacySourceId)
    legacyManifest["records"] = legacyRecords
    try PropertyListSerialization.data(fromPropertyList: legacyManifest,
      format: .binary, options: 0).write(to: legacyManifestURL, options: .atomic)
    let legacyDirectory = legacyEmptyGuidRoot.appendingPathComponent("records", isDirectory: true)
    let oldRecordURL = legacyDirectory.appendingPathComponent(legacySourceId + ".json")
    let legacyRecord = String(decoding: try Data(contentsOf: oldRecordURL), as: UTF8.self)
      .replacingOccurrences(of: legacySourceId, with: emptyGuidHash)
    try Data(legacyRecord.utf8).write(to: legacyDirectory.appendingPathComponent(emptyGuidHash + ".json"), options: .atomic)
    try FileManager.default.removeItem(at: oldRecordURL)
    let legacyReloaded = store(root: legacyEmptyGuidRoot)
    let legacyRows = try legacyReloaded.listPendingRecords(limit: 50).compactMap(rowId)
    let legacyStatus = try legacyReloaded.status()
    check("legacy empty-GUID digest does not tombstone unrelated queued alerts",
      !legacyStatus.corrupt && legacyStatus.pending == 2 &&
      Set(legacyRows) == Set([emptyGuidHash, unrelatedId]))
    let legacyAcknowledged = (try? legacyReloaded.acknowledgeRecords(ids: [emptyGuidHash])) != nil
    check("legacy empty-GUID digest can be retired without deleting unrelated alerts",
      legacyAcknowledged &&
      (try? legacyReloaded.listPendingRecords(limit: 50).compactMap(rowId)) == [unrelatedId])
    check(
      "invalid event identity is rejected",
      try validation.stage(
        sender: knownSender,
        body: messageBody,
        eventId: "not-an-id",
        observedAt: fixedClock
      ) == .invalid
    )
    check(
      "invalid date is rejected",
      try validation.stage(
        sender: knownSender,
        body: messageBody,
        eventId: eventId(6),
        observedAt: Date(timeIntervalSince1970: .nan)
      ) == .invalid
    )
    check(
      "negative observed date is rejected at native admission",
      try validation.stage(
        sender: knownSender,
        body: messageBody,
        eventId: eventId(61),
        observedAt: Date(timeIntervalSince1970: -0.001)
      ) == .invalid
    )
    check(
      "record at the native 30-day admission boundary is accepted",
      try validation.stage(
        sender: knownSender,
        body: messageBody,
        eventId: eventId(62),
        observedAt: fixedClock.addingTimeInterval(-WafraLiveCaptureStore.recordTTL)
      ) == .accepted
    )
    check(
      "already-expired record is rejected at native admission",
      try validation.stage(
        sender: knownSender,
        body: messageBody,
        eventId: eventId(63),
        observedAt: fixedClock.addingTimeInterval(-WafraLiveCaptureStore.recordTTL - 0.001)
      ) == .invalid
    )
    check(
      "record at the native future-skew boundary is accepted",
      try validation.stage(
        sender: knownSender,
        body: messageBody,
        eventId: eventId(64),
        observedAt: fixedClock.addingTimeInterval(WafraLiveCaptureStore.maxFutureSkew)
      ) == .accepted
    )
    check(
      "record beyond native future skew is rejected",
      try validation.stage(
        sender: knownSender,
        body: messageBody,
        eventId: eventId(65),
        observedAt: fixedClock.addingTimeInterval(WafraLiveCaptureStore.maxFutureSkew + 0.001)
      ) == .invalid
    )
    check(
      "empty body is rejected",
      try validation.stage(
        sender: knownSender,
        body: "",
        eventId: eventId(7),
        observedAt: fixedClock
      ) == .invalid
    )
    check(
      "oversized body is rejected",
      try validation.stage(
        sender: knownSender,
        body: String(repeating: "x", count: 16 * 1024 + 1),
        eventId: eventId(8),
        observedAt: fixedClock
      ) == .invalid
    )
    for (index, sender) in ["", String(repeating: "x", count: 81), "KNOWN\u{202E}", "KNOWN\u{0000}"]
      .enumerated()
    {
      check(
        "invalid sender case \(index + 1) is rejected",
        try validation.stage(
          sender: sender,
          body: messageBody,
          eventId: eventId(20 + index),
          observedAt: fixedClock
        ) == .invalid
      )
    }

    let ordering = store(root: orderingRoot)
    try grantLifetimeAndEnable(ordering)
    _ = try ordering.stage(
      sender: knownSender,
      body: messageBody,
      eventId: eventId(102),
      observedAt: fixedClock.addingTimeInterval(10)
    )
    _ = try ordering.stage(
      sender: knownSender,
      body: messageBody,
      eventId: eventId(101),
      observedAt: fixedClock
    )
    _ = try ordering.stage(
      sender: knownSender,
      body: messageBody,
      eventId: eventId(100),
      observedAt: fixedClock
    )
    let ordered = try ordering.listPendingRecords(limit: 50)
    check(
      "listing sorts by observed date and then ID",
      ordered.compactMap(rowId) == [eventId(100), eventId(101), eventId(102)]
    )
    check("negative list limit is empty", try ordering.listPendingRecords(limit: -1).isEmpty)
    check("listing is capped at 50", try ordering.listPendingRecords(limit: 500).count == 3)
    // Held records (for example money reviews waiting for Review space) can
    // fill a whole page. The drain names them so the reader pages past them.
    check(
      "an excluded held record is skipped before the page limit",
      try ordering.listPendingRecords(limit: 1, excluding: [eventId(100)]).compactMap(rowId) == [eventId(101)]
    )
    check(
      "exclusion ids are canonicalized like acknowledgements",
      try ordering.listPendingRecords(limit: 50, excluding: [eventId(100).lowercased(), eventId(102)])
        .compactMap(rowId) == [eventId(101)]
    )
    check(
      "an empty exclusion is identical to the default listing",
      try ordering.listPendingRecords(limit: 50, excluding: []) == ordering.listPendingRecords(limit: 50)
    )
    check(
      "an invalid exclusion id is refused instead of widening the page",
      (try? ordering.listPendingRecords(limit: 50, excluding: ["not-a-record-id"])) == nil
    )
    check(
      "an oversized exclusion list is refused",
      (try? ordering.listPendingRecords(
        limit: 50,
        excluding: Array(repeating: eventId(100), count: WafraLiveCaptureStore.maxExcludedRecords + 1)
      )) == nil
    )
    check(
      "excluded records stay pending and unacknowledged",
      try ordering.status().pending == 3 && ordering.listPendingRecords(limit: 50).count == 3
    )
    let snapshot = try ordering.listPendingRecords(limit: 2)
    _ = try ordering.stage(
      sender: knownSender,
      body: messageBody,
      eventId: eventId(103),
      observedAt: fixedClock.addingTimeInterval(20)
    )
    try ordering.acknowledgeRecords(ids: snapshot.compactMap(rowId))
    check(
      "acknowledgement cannot remove an append after the snapshot",
      try ordering.listPendingRecords(limit: 50).compactMap(rowId) == [eventId(102), eventId(103)]
    )
    expectsThrow("acknowledgement rejects more than 50 IDs") {
      try ordering.acknowledgeRecords(ids: (0...50).map(eventId))
    }
    expectsThrow("acknowledgement rejects a non-UUID ID") {
      try ordering.acknowledgeRecords(ids: ["not-an-id"])
    }
    try ordering.acknowledgeRecords(ids: (1...50).map { eventId(1_000 + $0) })
    check("acknowledgement accepts exactly 50 missing IDs", try ordering.status().pending == 2)

    var refuseAcknowledgementDeletion = true
    let acknowledgementDeletionFailure = store(
      root: acknowledgementDeletionFailureRoot,
      acknowledgementRemoveItem: { url in
        if refuseAcknowledgementDeletion { throw CocoaError(.fileWriteNoPermission) }
        try FileManager.default.removeItem(at: url)
      }
    )
    try grantLifetimeAndEnable(acknowledgementDeletionFailure)
    let acknowledgementDeletionFailureId = eventId(104)
    _ = try acknowledgementDeletionFailure.stage(
      sender: knownSender,
      body: messageBody,
      eventId: acknowledgementDeletionFailureId,
      observedAt: fixedClock
    )
    expectsThrow("acknowledgement fails while source bytes cannot be deleted") {
      try acknowledgementDeletionFailure.acknowledgeRecords(
        ids: [acknowledgementDeletionFailureId]
      )
    }
    check(
      "failed source deletion leaves the record durably pending for retry",
      try acknowledgementDeletionFailure.status().pending == 1
    )
    refuseAcknowledgementDeletion = false
    try acknowledgementDeletionFailure.acknowledgeRecords(
      ids: [acknowledgementDeletionFailureId]
    )
    check(
      "acknowledgement succeeds after source deletion becomes possible",
      try acknowledgementDeletionFailure.status().pending == 0
    )

    let precision = store(root: precisionRoot)
    try grantLifetimeAndEnable(precision)
    let submillisecondDate = Date(timeIntervalSince1970: fixedClock.timeIntervalSince1970 + 0.123456)
    _ = try precision.stage(
      sender: knownSender,
      body: messageBody,
      eventId: eventId(1_500),
      observedAt: submillisecondDate
    )
    check(
      "submillisecond observed dates remain readable",
      try precision.listPendingRecords(limit: 1).count == 1 && !precision.status().corrupt
    )

    let processStore = store(root: processRoot)
    try grantLifetimeAndEnable(processStore)
    let children = try (0..<24).map {
      try launchChild(["child-stage", processRoot.path, eventId(2_000 + $0)])
    }
    for child in children { child.waitUntilExit() }
    check("child processes serialize without lost appends", children.allSatisfy { $0.terminationStatus == 0 })
    check("interprocess contention preserves every append", try processStore.status().pending == 24)

    let raceStore = store(root: raceRoot)
    try grantLifetimeAndEnable(raceStore)
    let stageResultURL = raceRoot.appendingPathComponent("stage-result")
    let disableResultURL = raceRoot.appendingPathComponent("disable-result")
    let stageReadyURL = raceRoot.appendingPathComponent("stage-ready")
    let disableReadyURL = raceRoot.appendingPathComponent("disable-ready")
    let heldLockDescriptor = Darwin.open(
      raceRoot.appendingPathComponent(".lock").path,
      O_RDWR
    )
    guard heldLockDescriptor >= 0, wafraTestFlock(heldLockDescriptor, LOCK_EX) == 0 else {
      Foundation.exit(96)
    }
    let stageChild = try launchChild([
      "child-race-stage", raceRoot.path, stageResultURL.path, stageReadyURL.path,
      eventId(3_000),
    ])
    let disableChild = try launchChild([
      "child-race-disable", raceRoot.path, disableResultURL.path, disableReadyURL.path,
    ])
    let childrenReachedHeldLock = waitForFiles(
      [stageReadyURL, disableReadyURL],
      timeout: 2
    ) && stageChild.isRunning && disableChild.isRunning
    _ = wafraTestFlock(heldLockDescriptor, LOCK_UN)
    Darwin.close(heldLockDescriptor)
    stageChild.waitUntilExit()
    disableChild.waitUntilExit()
    let raceStageResult = try String(contentsOf: stageResultURL, encoding: .utf8)
    let raceStatus = try raceStore.status()
    check("disable and stage children overlap behind a held lock", childrenReachedHeldLock)
    check("disable and stage children both complete", stageChild.terminationStatus == 0 && disableChild.terminationStatus == 0)
    check("disable-versus-stage leaves admission disabled", raceStatus.enabled == false)
    check(
      "disable-versus-stage is ordered without a partial write",
      (raceStageResult == WafraLiveStageResult.accepted.rawValue && raceStatus.pending == 1)
        || (raceStageResult == WafraLiveStageResult.disabled.rawValue && raceStatus.pending == 0)
    )

    let reentrantNowChild = try launchChild(["child-reentrant-now", reentrantNowRoot.path])
    let reentrantNowCompleted = waitForExit(reentrantNowChild, timeout: 2)
    check(
      "reentrant now callback fails promptly without deadlocking",
      reentrantNowCompleted && reentrantNowChild.terminationStatus == 0
    )
    var expiryClock = fixedClock
    let expiry = store(root: expiryRoot, now: { expiryClock })
    try grantLifetimeAndEnable(expiry)
    _ = try expiry.stage(
      sender: knownSender,
      body: messageBody,
      eventId: eventId(4_000),
      observedAt: expiryClock
    )
    expiryClock = expiryClock.addingTimeInterval(30 * 24 * 60 * 60)
    check("record at the 30-day boundary is retained", try expiry.purgeExpired() == 0)
    check(
      "a retained record at the boundary is not counted as dropped",
      try expiry.status().dropped == 0 && expiry.status().warningId == nil
    )
    expiryClock = expiryClock.addingTimeInterval(1)
    check("record older than 30 days expires", try expiry.purgeExpired() == 1)
    check("expired record is absent", try expiry.status().pending == 0)
    let expiryWarning = try expiry.status()
    check(
      "an unacknowledged record purged by expiry increments dropped with a warning ID",
      expiryWarning.dropped == 1 && expiryWarning.warningId != nil
    )
    check(
      "a purge with nothing expired leaves the dropped warning unchanged",
      try expiry.purgeExpired() == 0 && expiry.status().dropped == 1
        && expiry.status().warningId == expiryWarning.warningId
    )
    check(
      "the purge warning clears only through the exact warning acknowledgement",
      try expiry.acknowledgeCaptureWarning(id: expiryWarning.warningId!)
        && expiry.status().dropped == 0 && expiry.status().warningId == nil
    )
    _ = try expiry.stage(
      sender: knownSender,
      body: messageBody,
      eventId: eventId(4_001),
      observedAt: expiryClock
    )
    expiryClock = expiryClock.addingTimeInterval((30 * 24 * 60 * 60) + 1)
    check(
      "status access physically removes logically expired source records",
      try expiry.status().pending == 0
    )
    let missingExpiryId = eventId(4_050)
    _ = try expiry.stage(
      sender: knownSender,
      body: messageBody,
      eventId: missingExpiryId,
      observedAt: expiryClock
    )
    try expiry.setCaptureEnabled(false)
    expiryClock = expiryClock.addingTimeInterval(WafraLiveCaptureStore.recordTTL + 1)
    try FileManager.default.removeItem(
      at: expiryRoot
        .appendingPathComponent("records", isDirectory: true)
        .appendingPathComponent(missingExpiryId + ".json")
    )
    check(
      "disabled-stage expiry treats a crash-deleted source file as completed cleanup",
      try expiry.stage(
        sender: knownSender,
        body: messageBody,
        eventId: eventId(4_051),
        observedAt: expiryClock
      ) == .disabled && expiry.status().pending == 0
    )

    var expiryDeletionClock = fixedClock
    let expiryDeletionFailure = store(
      root: expiryDeletionFailureRoot,
      now: { expiryDeletionClock }
    )
    try grantLifetimeAndEnable(expiryDeletionFailure)
    let expiryDeletionId = eventId(4_002)
    _ = try expiryDeletionFailure.stage(
      sender: knownSender,
      body: messageBody,
      eventId: expiryDeletionId,
      observedAt: expiryDeletionClock
    )
    try expiryDeletionFailure.setCaptureEnabled(false)
    expiryDeletionClock = expiryDeletionClock.addingTimeInterval(
      WafraLiveCaptureStore.recordTTL + 1
    )
    let expiryDeletionDirectory = expiryDeletionFailureRoot.appendingPathComponent(
      "records",
      isDirectory: true
    )
    let expiryDeletionFile = expiryDeletionDirectory.appendingPathComponent(
      expiryDeletionId + ".json"
    )
    try FileManager.default.setAttributes(
      [.posixPermissions: 0o500],
      ofItemAtPath: expiryDeletionDirectory.path
    )
    expectsThrow("failed expiry deletion keeps the disabled-stage retry durable") {
      _ = try expiryDeletionFailure.stage(
        sender: knownSender,
        body: messageBody,
        eventId: eventId(4_003),
        observedAt: expiryDeletionClock
      )
    }
    let expiryDeletionManifest = try PropertyListSerialization.propertyList(
      from: Data(contentsOf: expiryDeletionFailureRoot.appendingPathComponent("manifest.plist")),
      options: [],
      format: nil
    ) as! [String: Any]
    let retainedExpiryRecords = expiryDeletionManifest["records"] as! [String: Any]
    check(
      "failed expiry deletion retains its manifest reference and raw file for retry",
      retainedExpiryRecords[expiryDeletionId] != nil
        && FileManager.default.fileExists(atPath: expiryDeletionFile.path)
    )
    try FileManager.default.setAttributes(
      [.posixPermissions: 0o700],
      ofItemAtPath: expiryDeletionDirectory.path
    )
    check(
      "the next disabled stage physically completes the promised expiry deletion",
      try expiryDeletionFailure.stage(
        sender: knownSender,
        body: messageBody,
        eventId: eventId(4_004),
        observedAt: expiryDeletionClock
      ) == .disabled
        && !FileManager.default.fileExists(atPath: expiryDeletionFile.path)
        && expiryDeletionFailure.status().pending == 0
    )

    let countCapacity = store(root: countRoot)
    try grantLifetimeAndEnable(countCapacity)
    var countAccepted = true
    for index in 0..<2_000 {
      if try countCapacity.stage(
        sender: knownSender,
        body: "x",
        eventId: eventId(10_000 + index),
        observedAt: fixedClock
      ) != .accepted { countAccepted = false; break }
    }
    let countCapacityStatus = try countCapacity.status()
    check(
      "record capacity accepts 2,000 records",
      countAccepted && countCapacityStatus.pending == 2_000
    )
    check(
      "record capacity rejects the next record",
      try countCapacity.stage(
        sender: knownSender,
        body: "x",
        eventId: eventId(12_001),
        observedAt: fixedClock
      ) == .capacityReached
    )
    let firstCapacityWarning = try countCapacity.status()
    check(
      "record capacity increments a source-free dropped count with an opaque warning ID",
      firstCapacityWarning.dropped == 1 && firstCapacityWarning.warningId != nil
    )
    check(
      "an unrelated warning ID cannot clear dropped evidence",
      try !countCapacity.acknowledgeCaptureWarning(
        id: "00000000-0000-0000-0000-000000000001"
      ) && countCapacity.status().dropped == 1
    )
    _ = try countCapacity.stage(
      sender: knownSender,
      body: "x",
      eventId: eventId(12_002),
      observedAt: fixedClock
    )
    let newerCapacityWarning = try countCapacity.status()
    check(
      "a new drop rotates the warning ID and refuses a stale acknowledgement",
      try newerCapacityWarning.warningId != firstCapacityWarning.warningId
        && !countCapacity.acknowledgeCaptureWarning(id: firstCapacityWarning.warningId!)
        && countCapacity.status().dropped == 2
    )
    try countCapacity.recordSetupProof(version: 1, at: fixedClock)
    check(
      "matching warning acknowledgement preserves pending records, proof, and enablement",
      try countCapacity.acknowledgeCaptureWarning(id: newerCapacityWarning.warningId!)
        && countCapacity.status().dropped == 0
        && countCapacity.status().pending == 2_000
        && countCapacity.status().setupProofVersion == 1
        && countCapacity.status().enabled
    )

    check("capacity-refused Wallet event does not establish receipts", try countCapacity.stageApplePay(amount: Decimal(20), currency: "AED", merchant: "Shop", eventId: eventId(96_000), observedAt: fixedClock) == .capacityReached && countCapacity.status().firstApplePayReceivedAt == nil && countCapacity.status().lastApplePayReceivedAt == nil)
    check("capacity-refused notification does not establish receipts", try countCapacity.stageNotification(
      text: "notification", eventId: eventId(90_100), observedAt: fixedClock) == .capacityReached
      && countCapacity.status().firstNotificationReceivedAt == nil && countCapacity.status().lastNotificationReceivedAt == nil)

    let byteCapacity = store(root: byteRoot)
    try grantLifetimeAndEnable(byteCapacity)
    let largeBody = String(repeating: "x", count: 16 * 1024)
    var byteResult = WafraLiveStageResult.accepted
    var byteIndex = 0
    while byteResult == .accepted && byteIndex < 2_000 {
      byteResult = try byteCapacity.stage(
        sender: knownSender,
        body: largeBody,
        eventId: eventId(20_000 + byteIndex),
        observedAt: fixedClock
      )
      byteIndex += 1
    }
    let storedRecordFiles = try FileManager.default.contentsOfDirectory(
      at: byteRoot.appendingPathComponent("records", isDirectory: true),
      includingPropertiesForKeys: [.fileSizeKey]
    ).filter { $0.pathExtension == "json" }
    let storedRecordBytes = try storedRecordFiles.reduce(0) { total, file in
      total + (try file.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0)
    }
    let oneSerializedRecordBytes = try storedRecordFiles[0]
      .resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
    check(
      "serialized byte capacity uses the exact 8 MiB threshold",
      byteResult == .capacityReached
        && byteIndex < 2_000
        && storedRecordBytes <= 8 * 1024 * 1024
        && storedRecordBytes + oneSerializedRecordBytes > 8 * 1024 * 1024
    )
    let byteManifest = byteRoot.appendingPathComponent("manifest.plist")
    let byteMetadata = try String(decoding: Data(contentsOf: byteManifest), as: UTF8.self)
    check("persistent status metadata contains no message source", !byteMetadata.contains(knownSender) && !byteMetadata.contains(largeBody))

    let corrupt = store(root: corruptionRoot)
    try grantLifetimeAndEnable(corrupt)
    _ = try corrupt.stage(
      sender: knownSender,
      body: messageBody,
      eventId: eventId(30_000),
      observedAt: fixedClock
    )
    let recordsDirectory = corruptionRoot.appendingPathComponent("records", isDirectory: true)
    let corruptFile = try FileManager.default.contentsOfDirectory(
      at: recordsDirectory,
      includingPropertiesForKeys: nil
    ).first { $0.pathExtension == "json" }!
    try Data("not-json".utf8).write(to: corruptFile, options: .atomic)
    check("corrupt records are hidden from listing", try corrupt.listPendingRecords(limit: 50).isEmpty)
    let corruptStatus = try corrupt.status()
    check(
      "corruption sets a source-free tombstone status with an opaque warning ID",
      corruptStatus.corrupt && corruptStatus.pending == 0 && corruptStatus.warningId != nil
    )
    check("corrupt record deletion is attempted after tombstoning", !FileManager.default.fileExists(atPath: corruptFile.path))
    check(
      "matching warning acknowledgement clears a repaired corruption tombstone",
      try corrupt.acknowledgeCaptureWarning(id: corruptStatus.warningId!)
        && !corrupt.status().corrupt
        && corrupt.status().warningId == nil
    )

    let corruptManifestStore = store(root: manifestCorruptionRoot)
    try grantLifetimeAndEnable(corruptManifestStore)
    _ = try corruptManifestStore.stage(
      sender: knownSender,
      body: messageBody,
      eventId: eventId(31_000),
      observedAt: fixedClock
    )
    let corruptManifestURL = manifestCorruptionRoot.appendingPathComponent("manifest.plist")
    try Data("not-a-manifest".utf8).write(to: corruptManifestURL, options: .atomic)
    let recoveredManifestStatus = try corruptManifestStore.status()
    check(
      "manifest corruption fails closed with an empty tombstone",
      !recoveredManifestStatus.enabled && recoveredManifestStatus.pending == 0 && recoveredManifestStatus.corrupt
    )
    check("manifest corruption removes source records after tombstoning", try corruptManifestStore.listPendingRecords(limit: 50).isEmpty)

    let regularOrphanStore = store(root: regularOrphanRoot)
    _ = try regularOrphanStore.status()
    let regularOrphanDirectory = regularOrphanRoot.appendingPathComponent("records", isDirectory: true)
    try FileManager.default.createDirectory(at: regularOrphanDirectory, withIntermediateDirectories: true)
    let regularOrphan = regularOrphanDirectory.appendingPathComponent("unpublished-record.json")
    try Data(messageBody.utf8).write(to: regularOrphan, options: .atomic)
    let regularOrphanStatus = try regularOrphanStore.status()
    check(
      "regular orphan publishes corruption status and is deleted",
      regularOrphanStatus.corrupt && !FileManager.default.fileExists(atPath: regularOrphan.path)
    )

    let hiddenOrphanStore = store(root: hiddenOrphanRoot)
    _ = try hiddenOrphanStore.status()
    let hiddenOrphanDirectory = hiddenOrphanRoot.appendingPathComponent("records", isDirectory: true)
    try FileManager.default.createDirectory(at: hiddenOrphanDirectory, withIntermediateDirectories: true)
    let hiddenOrphan = hiddenOrphanDirectory.appendingPathComponent(".atomic-write-remnant")
    try Data(messageBody.utf8).write(to: hiddenOrphan, options: .atomic)
    let hiddenOrphanStatus = try hiddenOrphanStore.status()
    check(
      "hidden orphan publishes corruption status and is deleted",
      hiddenOrphanStatus.corrupt && !FileManager.default.fileExists(atPath: hiddenOrphan.path)
    )

    let deletionFailureStore = store(root: deletionFailureRoot)
    _ = try deletionFailureStore.status()
    let deletionFailureDirectory = deletionFailureRoot.appendingPathComponent("records", isDirectory: true)
    try FileManager.default.createDirectory(at: deletionFailureDirectory, withIntermediateDirectories: true)
    let undeletableOrphan = deletionFailureDirectory.appendingPathComponent(".undeletable-remnant")
    try Data(messageBody.utf8).write(to: undeletableOrphan, options: .atomic)
    try FileManager.default.setAttributes(
      [.posixPermissions: 0o500],
      ofItemAtPath: deletionFailureDirectory.path
    )
    let deletionFailureStatus = try deletionFailureStore.status()
    let sourceFreeTombstone = try Data(
      contentsOf: deletionFailureRoot.appendingPathComponent("manifest.plist")
    )
    check(
      "corrupt tombstone is durable before a failed orphan deletion",
      deletionFailureStatus.corrupt
        && FileManager.default.fileExists(atPath: undeletableOrphan.path)
        && !sourceFreeTombstone.contains(Data(messageBody.utf8))
    )
    try FileManager.default.setAttributes(
      [.posixPermissions: 0o700],
      ofItemAtPath: deletionFailureDirectory.path
    )

    var acknowledgedClock = fixedClock
    let acknowledgedRetry = store(root: acknowledgedRetryRoot, now: { acknowledgedClock })
    try grantLifetimeAndEnable(acknowledgedRetry)
    _ = try acknowledgedRetry.stage(
      sender: knownSender,
      body: messageBody,
      eventId: eventId(32_000),
      observedAt: fixedClock
    )
    try acknowledgedRetry.acknowledgeRecords(ids: [eventId(32_000)])
    let acknowledgedManifest = try Data(
      contentsOf: acknowledgedRetryRoot.appendingPathComponent("manifest.plist")
    )
    let acknowledgedPropertyList = try PropertyListSerialization.propertyList(
      from: acknowledgedManifest,
      format: nil
    ) as? [String: Any]
    let acknowledgedRows = acknowledgedPropertyList?["acknowledged"] as? [String: Any]
    let acknowledgedRow = acknowledgedRows?[eventId(32_000)] as? [String: Any]
    check(
      "acknowledgement stores the canonical SHA-256 digest",
      acknowledgedRow?["digest"] as? String
        == "93a9ddbe6bba3735d27ad973c6d594ec9b7932b2e9aea3678cc010f50aa82e88"
    )
    let identicalAfterAck = try acknowledgedRetry.stage(
      sender: knownSender,
      body: messageBody,
      eventId: eventId(32_000),
      observedAt: fixedClock
    )
    let identicalAfterAckStatus = try acknowledgedRetry.status()
    check(
      "identical retry after acknowledgement is accepted without restaging source",
      identicalAfterAck == .accepted && identicalAfterAckStatus.pending == 0
    )
    let conflictingAfterAck = try acknowledgedRetry.stage(
      sender: knownSender,
      body: messageBody + "-different",
      eventId: eventId(32_000),
      observedAt: fixedClock
    )
    let conflictingAfterAckStatus = try acknowledgedRetry.status()
    check(
      "conflicting reuse after acknowledgement is rejected without restaging source",
      conflictingAfterAck == .invalid && conflictingAfterAckStatus.pending == 0
    )
    check(
      "acknowledged retry metadata retains no source content",
      !acknowledgedManifest.contains(Data(messageBody.utf8))
        && !acknowledgedManifest.contains(Data(knownSender.utf8))
    )
    acknowledgedClock = fixedClock.addingTimeInterval(30 * 24 * 60 * 60 + 1)
    let afterWindow = try acknowledgedRetry.stage(
      sender: knownSender,
      body: messageBody + "-after-window",
      eventId: eventId(32_000),
      observedAt: acknowledgedClock
    )
    let afterWindowStatus = try acknowledgedRetry.status()
    check(
      "acknowledged retry tombstone expires after 30 days",
      afterWindow == .accepted && afterWindowStatus.pending == 1
    )

    try FileManager.default.createDirectory(
      at: partialManifestRoot,
      withIntermediateDirectories: true
    )
    let partialRecords = partialManifestRoot.appendingPathComponent("records", isDirectory: true)
    try FileManager.default.createDirectory(at: partialRecords, withIntermediateDirectories: true)
    let partialSource = partialRecords.appendingPathComponent("source-remnant.json")
    try Data(messageBody.utf8).write(to: partialSource, options: .atomic)
    try FileManager.default.setAttributes([.immutable: true], ofItemAtPath: partialSource.path)
    let partialData = try PropertyListSerialization.data(
      fromPropertyList: ["enabled": true],
      format: .binary,
      options: 0
    )
    try partialData.write(
      to: partialManifestRoot.appendingPathComponent("manifest.plist"),
      options: .atomic
    )
    let partialStatus = try store(root: partialManifestRoot).status()
    let partialTombstone = try PropertyListSerialization.propertyList(
      from: Data(contentsOf: partialManifestRoot.appendingPathComponent("manifest.plist")),
      format: nil
    ) as? [String: Any]
    check(
      "decodable partial manifest fails closed before source deletion",
      !partialStatus.enabled
        && partialStatus.corrupt
        && partialTombstone?["enabled"] as? Bool == false
        && partialTombstone?["corrupt"] as? Bool == true
        && FileManager.default.fileExists(atPath: partialSource.path)
    )
    try FileManager.default.setAttributes([.immutable: false], ofItemAtPath: partialSource.path)

    let unicodeDigestStore = store(root: unicodeDigestRoot)
    try grantLifetimeAndEnable(unicodeDigestStore)
    _ = try unicodeDigestStore.stage(
      sender: knownSender,
      body: messageBody,
      eventId: eventId(33_000),
      observedAt: fixedClock
    )
    try unicodeDigestStore.acknowledgeRecords(ids: [eventId(33_000)])
    let unicodeManifestURL = unicodeDigestRoot.appendingPathComponent("manifest.plist")
    var unicodeManifest = try PropertyListSerialization.propertyList(
      from: Data(contentsOf: unicodeManifestURL),
      format: nil
    ) as! [String: Any]
    var unicodeAcknowledged = unicodeManifest["acknowledged"] as! [String: Any]
    var unicodeAcknowledgement = unicodeAcknowledged[eventId(33_000)] as! [String: Any]
    unicodeAcknowledgement["digest"] = String(repeating: "ａ", count: 64)
    unicodeAcknowledged[eventId(33_000)] = unicodeAcknowledgement
    unicodeManifest["acknowledged"] = unicodeAcknowledged
    let unicodeManifestData = try PropertyListSerialization.data(
      fromPropertyList: unicodeManifest,
      format: .binary,
      options: 0
    )
    try unicodeManifestData.write(to: unicodeManifestURL, options: .atomic)
    let unicodeDigestStatus = try unicodeDigestStore.status()
    check(
      "non-ASCII digest metadata is treated as corrupt",
      !unicodeDigestStatus.enabled && unicodeDigestStatus.corrupt
    )

    let automationInputProbe = store(root: automationInputProbeRoot)
    check(
      "automation-input probe rejects non-matching text without recording proof",
      try !automationInputProbe.recordAutomationInputProbe(
        body: "not-the-probe-payload",
        at: fixedClock
      ) && automationInputProbe.automationInputProbeAt() == nil
    )
    check(
      "automation-input probe records only an exact synthetic payload match",
      try automationInputProbe.recordAutomationInputProbe(
        body: WafraLiveCaptureStore.automationInputProbePayload,
        at: fixedClock
      ) && automationInputProbe.automationInputProbeAt() == fixedClock.timeIntervalSince1970
    )
    let automationInputProbeManifest = try Data(
      contentsOf: automationInputProbeRoot.appendingPathComponent("manifest.plist")
    )
    check(
      "automation-input probe persists no synthetic or real Message text",
      automationInputProbeManifest.range(
        of: Data(WafraLiveCaptureStore.automationInputProbePayload.utf8)
      ) == nil
    )
    expectsThrow("automation-input probe rejects a non-finite timestamp") {
      _ = try automationInputProbe.recordAutomationInputProbe(
        body: WafraLiveCaptureStore.automationInputProbePayload,
        at: Date(timeIntervalSince1970: .nan)
      )
    }

    let milestones = store(root: milestoneRoot)
    try milestones.recordSetupProof(version: 1, at: fixedClock)
    var milestoneStatus = try milestones.status()
    check(
      "setup proof persists version and timestamp",
      milestoneStatus.setupProofVersion == 1 && milestoneStatus.setupProofAt == fixedClock.timeIntervalSince1970
    )
    try milestones.recordFirstCapturedAt(fixedClock.addingTimeInterval(20))
    try milestones.recordFirstCapturedAt(fixedClock.addingTimeInterval(40))
    try milestones.recordFirstCapturedAt(fixedClock.addingTimeInterval(10))
    milestoneStatus = try milestones.status()
    check(
      "first-captured milestone preserves the earliest value",
      milestoneStatus.firstCapturedAt == fixedClock.addingTimeInterval(10).timeIntervalSince1970
    )

    let erase = store(root: eraseRoot)
    try grantLifetimeAndEnable(erase)
    _ = try erase.setStoreEntitlementLease(
      expiresAt: fixedClock.addingTimeInterval(600),
      lifetime: false,
      verifiedAt: fixedClock.addingTimeInterval(100)
    )
    try erase.recordSetupProof(version: 1, at: fixedClock)
    _ = try erase.recordAutomationInputProbe(
      body: WafraLiveCaptureStore.automationInputProbePayload,
      at: fixedClock
    )
    try erase.recordFirstCapturedAt(fixedClock)
    _ = try erase.stage(
      sender: knownSender,
      body: messageBody,
      eventId: eventId(40_000),
      observedAt: fixedClock
    )
    try erase.eraseAll()
    let erased = try erase.status()
    let erasedAutomationInputProbeAt = try erase.automationInputProbeAt()
    check(
      "erase leaves only disabled empty state",
      !erased.enabled && !erased.entitled
        && erased.pending == 0 && erased.dropped == 0 && !erased.corrupt
        && erased.setupProofVersion == nil && erased.setupProofAt == nil && erased.firstCapturedAt == nil
        && erasedAutomationInputProbeAt == nil
    )
    let erasedFiles = try FileManager.default.contentsOfDirectory(
      at: eraseRoot,
      includingPropertiesForKeys: nil
    ).map(\.lastPathComponent).sorted()
    check("erase removes every data artifact except the lock and manifest", erasedFiles == [".lock", "manifest.plist"])
    check(
      "erase prevents an extant automation from recreating data",
      try erase.stage(
        sender: knownSender,
        body: messageBody,
        eventId: eventId(40_001),
        observedAt: fixedClock
      ) == .disabled && erase.status().pending == 0
    )
    check(
      "erase clears the monotonic store revision as well as both grants",
      try erase.setStoreEntitlementLease(
        expiresAt: fixedClock.addingTimeInterval(300),
        lifetime: false,
        verifiedAt: fixedClock
      ) && erase.status().entitled && !erase.status().enabled
    )

    let rootValues = try basicRoot.resourceValues(forKeys: [.isExcludedFromBackupKey])
    check("queue root is excluded from backups", rootValues.isExcludedFromBackup == true)
    let basicManifest = basicRoot.appendingPathComponent("manifest.plist")
    let protection = try FileManager.default.attributesOfItem(atPath: basicManifest.path)[.protectionKey]
      as? FileProtectionType
    check(
      "manifest uses complete-until-first-authentication protection",
      protection == .completeUntilFirstUserAuthentication
    )
    let protectedRecord = orderingRoot
      .appendingPathComponent("records", isDirectory: true)
      .appendingPathComponent(eventId(102) + ".json")
    let recordProtection = try FileManager.default.attributesOfItem(
      atPath: protectedRecord.path
    )[.protectionKey] as? FileProtectionType
    check(
      "records use complete-until-first-authentication protection",
      recordProtection == .completeUntilFirstUserAuthentication
    )

    try testCaptureOffNotice()
    try testInstantAlertPreference()
    try testApplePay()
    try testApplePayCardOrPass()
    try testNotifications()
    try testAutomationMessages()

    print("\nNative live capture store: \(passed) passed, \(failed) failed")
    if failed > 0 { Foundation.exit(1) }
  }
}
