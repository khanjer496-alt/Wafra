import Foundation

/**
 The iPhone counterpart of InstantAlert.read() on Android: decide whether a
 bank message plainly says money moved, and pull out what the banner shows.

 Production financial previews use WafraBackgroundAlertParser and the shared
 TypeScript parser in an isolated JavaScriptCore context. This legacy reader
 remains the Android parity fixture and native pre-storage credential boundary.
 NOTHING HERE IS EVER STORED: the ledger row is produced by the foreground
 parser from the queued text. Its legacy preview is deliberately one-sided:
 unless the
 message plainly states a completed movement, it returns nil and no banner is
 shown. The patterns are generated from InstantAlert.kt and
 SensitiveMessageFilter.kt (WafraInstantAlertPatterns.generated.swift); only
 the control flow below is restated, and it mirrors InstantAlert.read(),
 readCode(), readSymbol() and merchant() line for line.
 */
public enum WafraInstantAlertReader {
  public struct Read: Equatable {
    /// What the banner prints: "AED 150.00", or a symbol amount as the bank wrote it.
    public let amount: String
    public let currency: String
    public let figure: String
    public let credit: Bool
    public let merchant: String?
    public let last4: String?
  }

  private struct Compiled {
    let unsafeTransaction: NSRegularExpression
    let purchasePrefix: NSRegularExpression
    let promoFooter: NSRegularExpression
    let refuse: NSRegularExpression
    let credit: NSRegularExpression
    let debit: NSRegularExpression
    let amount: NSRegularExpression
    let unsafeAmountPrefix: NSRegularExpression
    let last4: NSRegularExpression
    let merchant: NSRegularExpression
    let paymentMerchant: NSRegularExpression
    let bankWord: NSRegularExpression
    let directionMark: NSRegularExpression
    let spaces: NSRegularExpression
    let symbolAmount: NSRegularExpression
    let symbolDebit: NSRegularExpression
    let symbolDebitEu: NSRegularExpression
    let symbolCredit: NSRegularExpression
    let symbolRefuse: NSRegularExpression
    let symbolMerchant: NSRegularExpression
    let symbolLast4: NSRegularExpression
  }

  // A pattern that fails to compile disables the banner entirely rather than
  // reading with a partial rule set.
  private static let compiled: Compiled? = {
    func re(_ pattern: String) throws -> NSRegularExpression {
      try NSRegularExpression(pattern: pattern, options: [.caseInsensitive])
    }
    typealias P = WafraInstantAlertPatterns
    return try? Compiled(
      unsafeTransaction: re(P.unsafeTransaction),
      purchasePrefix: re(P.purchasePrefix),
      promoFooter: re(P.promoFooter),
      refuse: re(P.refuse),
      credit: re(P.credit),
      debit: re(P.debit),
      amount: re(P.amount),
      unsafeAmountPrefix: re(P.unsafeAmountPrefix),
      last4: re(P.last4),
      merchant: re(P.merchant),
      paymentMerchant: re(P.paymentMerchant),
      bankWord: re(P.bankWord),
      directionMark: re(P.directionMark),
      spaces: re(P.spaces),
      symbolAmount: re(P.symbolAmount),
      symbolDebit: re(P.symbolDebit),
      symbolDebitEu: re(P.symbolDebitEu),
      symbolCredit: re(P.symbolCredit),
      symbolRefuse: re(P.symbolRefuse),
      symbolMerchant: re(P.symbolMerchant),
      symbolLast4: re(P.symbolLast4)
    )
  }()

  public static var isAvailable: Bool { compiled != nil }

  // Queue privacy depends only on the credential pattern. A broken preview
  // amount/merchant pattern must not discard otherwise safe bank messages.
  private static let credential: (pattern: NSRegularExpression, format: NSRegularExpression)? = {
    func re(_ pattern: String) throws -> NSRegularExpression {
      try NSRegularExpression(pattern: pattern, options: [.caseInsensitive])
    }
    return try? (re(WafraInstantAlertPatterns.credential), re(WafraInstantAlertPatterns.credentialFormat))
  }()

  /// SensitiveMessageFilter.shouldReject: credentials never reach storage or a banner.
  public static func isSensitive(_ body: String) -> Bool {
    guard let credential else { return true }
    let normalized = body.precomposedStringWithCompatibilityMapping
    let text = credential.format.stringByReplacingMatches(
      in: normalized, range: NSRange(normalized.startIndex..., in: normalized), withTemplate: "")
    return contains(credential.pattern, text)
  }

  /// InstantAlert.MAX_LENGTH: no bank alert is longer.
  private static let maxLength = 2000

  /// Nil when the message is not plainly a completed transaction.
  public static func read(_ body: String) -> Read? {
    guard let p = compiled, body.utf16.count <= maxLength else { return nil }
    if contains(p.unsafeTransaction, body) { return nil }
    let text = contains(p.purchasePrefix, body) ? replacing(p.promoFooter, in: body, with: "") : body
    if contains(p.refuse, text) { return nil }
    // A code decides first. A symbol can add a banner but never change one.
    return readCode(text, p) ?? readSymbol(text, p)
  }

  /// "AED 150.00" and "150.00 درهم".
  private static func readCode(_ text: String, _ p: Compiled) -> Read? {
    let credit = contains(p.credit, text)
    let debit = contains(p.debit, text)
    if credit == debit { return nil }

    guard let amount = p.amount.firstMatch(in: text, range: NSRange(text.startIndex..., in: text))
    else { return nil }
    if contains(p.unsafeAmountPrefix, (text as NSString).substring(to: amount.range.location)) { return nil }
    // Groups 1/2 are "AED 150.00", groups 3/4 are "150.00 درهم".
    let code = nonEmpty(group(amount, 1, in: text)) ?? group(amount, 4, in: text)
    let figure = nonEmpty(group(amount, 2, in: text)) ?? group(amount, 3, in: text)
    // A redacted figure is not a figure.
    if figure.contains(where: { $0 == "·" || $0 == "*" || $0 == "X" || $0 == "x" }) { return nil }
    if !figure.unicodeScalars.contains(where: { CharacterSet.decimalDigits.contains($0) }) { return nil }

    return Read(
      amount: "\(code.uppercased()) \(figure)",
      currency: code.uppercased(),
      figure: figure,
      credit: credit,
      merchant: merchant(text, p),
      last4: p.last4.firstMatch(in: text, range: NSRange(text.startIndex..., in: text))
        .map { group($0, 1, in: text) }
    )
  }

  /// "$45.20" and "12,50 €". Groups 1/2 are the sign in front, 3/4 the sign behind.
  private static func readSymbol(_ text: String, _ p: Compiled) -> Read? {
    let plain = replacing(p.spaces, in: replacing(p.directionMark, in: text, with: ""), with: " ")
    let source = plain as NSString
    let whole = NSRange(location: 0, length: source.length)
    guard let amount = p.symbolAmount.firstMatch(in: plain, range: whole) else { return nil }
    let figure = nonEmpty(group(amount, 2, in: plain)) ?? group(amount, 3, in: plain)
    if !figure.contains(where: { ("1"..."9").contains($0) }) { return nil }
    let before = source.substring(to: amount.range.location)
    if contains(p.unsafeAmountPrefix, before) { return nil }
    if contains(p.amount, before) { return nil }

    if plain.contains("¤") { return nil }
    let after = source.substring(from: NSMaxRange(amount.range))
    let said = "\(before)¤\(after)"
    let debit = contains(p.symbolDebit, said) || contains(p.symbolDebitEu, said)
    let credit = contains(p.symbolCredit, said)
    if credit == debit { return nil }
    if contains(p.symbolRefuse, said) { return nil }
    if contains(debit ? p.credit : p.debit, plain) { return nil }

    return Read(
      amount: "\u{2066}\(source.substring(with: amount.range))\u{2069}",
      currency: nonEmpty(group(amount, 1, in: plain)) ?? group(amount, 4, in: plain),
      figure: figure,
      credit: credit,
      merchant: p.symbolMerchant.firstMatch(in: after, range: NSRange(after.startIndex..., in: after))
        .flatMap { shopName(group($0, 1, in: after), p) },
      last4: p.symbolLast4.firstMatch(in: said, range: NSRange(said.startIndex..., in: said))
        .map { group($0, 1, in: said) }
    )
  }

  private static func merchant(_ body: String, _ p: Compiled) -> String? {
    let range = NSRange(body.startIndex..., in: body)
    guard let match = p.paymentMerchant.firstMatch(in: body, range: range)
      ?? p.merchant.firstMatch(in: body, range: range)
    else { return nil }
    return shopName(group(match, 1, in: body), p)
  }

  private static func shopName(_ words: String, _ p: Compiled) -> String? {
    var name = words.trimmingCharacters(in: .whitespacesAndNewlines)
    while let last = name.last, last == "," || last == "." || last == "-" || last == " " {
      name.removeLast()
    }
    // Kotlin measures String.length in UTF-16 units.
    let length = name.utf16.count
    if length < 3 || length > 28 { return nil }
    if !name.contains(where: { $0.isLetter }) { return nil }
    let firstWord = name.split(separator: " ", maxSplits: 1, omittingEmptySubsequences: false)
      .first.map(String.init) ?? name
    if fullyMatches(p.bankWord, firstWord) { return nil }
    return name
  }

  private static func replacing(_ regex: NSRegularExpression, in text: String, with template: String) -> String {
    regex.stringByReplacingMatches(in: text, range: NSRange(text.startIndex..., in: text), withTemplate: template)
  }

  private static func contains(_ regex: NSRegularExpression, _ text: String) -> Bool {
    regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) != nil
  }

  private static func fullyMatches(_ regex: NSRegularExpression, _ text: String) -> Bool {
    let whole = NSRange(text.startIndex..., in: text)
    return regex.firstMatch(in: text, options: [.anchored], range: whole)?.range == whole
  }

  private static func group(_ match: NSTextCheckingResult, _ index: Int, in text: String) -> String {
    guard index < match.numberOfRanges,
          let range = Range(match.range(at: index), in: text) else { return "" }
    return String(text[range])
  }

  private static func nonEmpty(_ value: String) -> String? { value.isEmpty ? nil : value }
}
