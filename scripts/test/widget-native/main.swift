import Foundation

// Logic checks for the iOS widget's Foundation-only code
// (targets/widget/WafraSnapshot.swift), coins included, and for its logo loader
// (WafraLogoLoader.swift, in logo-loader.swift). Compiled and run on macOS by
// scripts/test/repair/widget-native-e.test.cjs; synthetic figures only.

var failures = 0

func check(_ condition: Bool, _ message: String) {
  if !condition {
    failures += 1
    print("FAIL: \(message)")
  }
}

func day(_ iso: String) -> Date {
  guard let date = WafraDates.parse(iso) else { fatalError("bad fixture date \(iso)") }
  return date
}

// Monday 28 September 2026, mid-afternoon local time.
let now = day("2026-09-28").addingTimeInterval(15 * 60 * 60)
let en = WafraStrings(language: .en)
let ar = WafraStrings(language: .ar)

// Due words: today, tomorrow, the weekday within the coming week, a date beyond it.
check(WafraDates.dueLabel(day("2026-09-28"), now: now, strings: en) == "Today", "today")
check(WafraDates.dueLabel(day("2026-09-29"), now: now, strings: en) == "Tomorrow", "tomorrow")
check(WafraDates.dueLabel(day("2026-09-30"), now: now, strings: en) == "Wednesday", "two days ahead is a weekday")
check(WafraDates.dueLabel(day("2026-10-04"), now: now, strings: en) == "Sunday", "six days ahead is a weekday")
let weekOut = WafraDates.dueLabel(day("2026-10-05"), now: now, strings: en)
check(weekOut == "in 7 days", "seven days ahead counts days, never this Monday's name: \(weekOut)")
check(WafraDates.dueLabel(day("2026-10-07"), now: now, strings: ar) == "بعد 9 أيام", "Arabic 3–10 days")
check(WafraDates.dueLabel(day("2026-10-12"), now: now, strings: ar) == "بعد 14 يومًا", "Arabic 11+ days")
check(WafraDates.dueLabel(day("2026-09-28"), now: now, strings: ar) == "اليوم", "Arabic today")
check(WafraDates.dueLabel(day("2026-09-29"), now: now, strings: ar) == "غداً", "Arabic tomorrow")
let arWeekday = WafraDates.dueLabel(day("2026-09-30"), now: now, strings: ar)
check(arWeekday == "الأربعاء", "Arabic weekday: \(arWeekday)")
let arDate = WafraDates.dueLabel(day("2026-10-12"), now: now, strings: ar)
// Scalars, not String.contains: Foundation matches "١" against "1".
let arabicIndic = arDate.unicodeScalars.contains { (0x0660...0x0669).contains($0.value) }
check(arDate.unicodeScalars.contains { $0 == "1" } && !arabicIndic, "Arabic dates keep Latin digits: \(arDate)")

// Across a month end and just before midnight.
let lateNight = day("2026-09-30").addingTimeInterval(23 * 60 * 60 + 59 * 60)
check(WafraDates.dueLabel(day("2026-10-01"), now: lateNight, strings: en) == "Tomorrow", "tomorrow across month end")

// Merchant tile initials.
check(WafraInitial.of("DEWA") == "D", "initial of DEWA")
check(WafraInitial.of("  netflix") == "N", "initial skips spaces and uppercases")
check(WafraInitial.of("•••• 1234") == nil, "masked card has no letter, so no digit tile")
check(WafraInitial.of("كهرباء") == "ك", "Arabic initial")
check(WafraInitial.of("الكهرباء") == "ك", "Arabic initial skips the article")
check(WafraInitial.of("الإيجار") == "إ", "Arabic initial skips the article before a hamza")
check(WafraInitial.of("ال") == "ا", "a bare article keeps its first letter")
check(WafraInitial.of("Allianz") == "A", "Latin titles are untouched")

// Masked card titles hold left to right inside Arabic only.
check(WafraTitle.display("•••• 1234", .ar) == "\u{200E}•••• 1234\u{200E}", "masked card title is isolated in Arabic")
check(WafraTitle.display("•••• 1234", .en) == "•••• 1234", "English titles are unchanged")
check(WafraTitle.display("الكهرباء", .ar) == "الكهرباء", "Arabic titles with letters are unchanged")
check(WafraInitial.of("") == nil, "empty title")

// Snapshot decoding and money parts.
func snapshot(hidden: Bool, extra: String = "", billLogo: String = "", week: String = "[100,200,0,null,500,600,2400]") -> WafraSnapshot? {
  let generated = Int64(now.timeIntervalSince1970 * 1000)
  let json = """
  {"version":1,"generatedAt":\(generated),"language":"en","todayISO":"2026-09-28","currency":"AED",
   "exponent":2,"amountsSensitive":true,"hidden":\(hidden),"todayMinor":2400,"todayCount":3,
   "last7Minor":\(week),"leftInBudgetsMinor":36000,"perDayMinor":1200,
   "budgetsOver":0,"bills":[{"title":"DEWA",\(billLogo)"amountMinor":45000,"estimated":true,"dueISO":"2026-09-29"},
   {"title":"ADCB","amountMinor":120000,"estimated":false,"dueISO":"2026-10-05"}]\(extra)}
  """
  return WafraSnapshot.decode(json.data(using: .utf8)!)
}

if let shown = snapshot(hidden: false) {
  let parts = WafraMoney.parts(shown.todayMinor, in: shown)
  check(parts?.currency == "AED" && parts?.number == "24.00", "figure parts: \(String(describing: parts))")
  check(WafraMoney.format(shown.leftInBudgetsMinor, in: shown) == "AED 360.00", "left in budgets amount")
  check(shown.amountsSensitive, "amounts stay privacy-sensitive")
  check(shown.upcomingBills(at: now).map(\.title) == ["DEWA", "ADCB"], "bills soonest first")
} else {
  check(false, "valid snapshot decodes")
}

if let hidden = snapshot(hidden: true) {
  check(WafraMoney.parts(hidden.todayMinor, in: hidden) == nil, "hidden amounts have no figure parts")
  check(WafraMoney.format(hidden.leftInBudgetsMinor, in: hidden) == "—", "hidden left line is a dash")
  check(hidden.bills.allSatisfy { $0.amountMinor == nil }, "hidden bills carry no amounts")
} else {
  check(false, "hidden snapshot decodes")
}

// Copy parity for the new Today line.
check(en.leftInBudgets == "left in budgets" && en.amountLeadsBudgetLine, "English line reads amount first")
check(!ar.leftInBudgets.isEmpty && !ar.amountLeadsBudgetLine, "Arabic line reads words first")
check(!ar.amountHidden.isEmpty && en.amountHidden == "Amount hidden", "hidden amount is spoken")

check(snapshot(hidden: false)?.weekTotalMinor == nil, "partial week never has a guessed total")
check(snapshot(hidden: false, week: "[1,2,3,4,5,6,7]")?.weekTotalMinor == 28, "seven-day total retains minor units exactly")
check(snapshot(hidden: true, week: "[1,2,3,4,5,6,7]")?.weekTotalMinor == nil, "hidden week has no total")
check(snapshot(hidden: false, week: "[9007199254740991,1,0,0,0,0,0]")?.weekTotalMinor == nil, "unsafe week total is hidden")

// Logo addresses: https on an exact host the app draws logos from, nothing
// else. The cases, shared with Android, are in logo-addresses.cjs; every
// address the app can write is among those to keep.
let logoAddress = "https://cdn.brandfetch.io/domain/netflix.com/w/192/h/192/fallback/404?c=fixture"
let siteIcon = "https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https%3A%2F%2Fnetflix.com&size=128"
let cases = CommandLine.arguments.count > 1 ? (try? String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8)) ?? "" : ""
var kept = 0
for line in cases.split(separator: "\n") {
  let parts = line.split(separator: " ", maxSplits: 1, omittingEmptySubsequences: false)
  guard parts.count == 2, let data = Data(base64Encoded: String(parts[1])), let value = String(data: data, encoding: .utf8) else {
    check(false, "unreadable case: \(line)")
    continue
  }
  switch parts[0] {
  case "keep":
    kept += 1
    check(WafraLogoAddress.validated(value)?.absoluteString == value, "the app may write it, so the widget must take it: \(value)")
  case "refuse": check(WafraLogoAddress.validated(value) == nil, "refused: \(value)")
  // A redirect is judged by the same rule once it is a URL.
  case "follow": check(URL(string: value).map(WafraLogoAddress.allows) == true, "a redirect to \(value) is followed")
  case "stop": check(URL(string: value).map(WafraLogoAddress.allows) != true, "a redirect to \(value) is not")
  case "site": check(WafraLogoAddress.referer(value) == value, "a site: \(value)")
  case "notSite": check(WafraLogoAddress.referer(value) == nil, "not a site: \(value)")
  default: check(false, "an unknown verdict: \(parts[0])")
  }
}
check(kept > 400, "the whole catalogue is listed: \(kept)")
check(WafraLogoAddress.validated(nil) == nil && WafraLogoAddress.referer(nil) == nil, "nothing is nothing")

// In the snapshot: first address, then its fallback; anything else is a letter.
func logos(_ fields: String, extra: String = "") -> [String]? {
  snapshot(hidden: false, extra: extra, billLogo: fields)?.bills.first?.logoURLs.map(\.absoluteString)
}
check(logos("\"logoUrl\":\"\(logoAddress)\",\"logoFallbackUrl\":\"\(siteIcon)\",") == [logoAddress, siteIcon], "both addresses, in order")
check(logos("\"logoUrl\":\"\(logoAddress)\",") == [logoAddress], "no fallback")
check(logos("\"logoUrl\":\"https://evil.test/x\",\"logoFallbackUrl\":\"\(siteIcon)\",") == [siteIcon], "a refused address leaves the other")
check(logos("\"logoUrl\":\"\(logoAddress)\",\"logoFallbackUrl\":\"\(logoAddress)\",") == [logoAddress], "the same address is asked once")
check(logos("\"logoUrl\":7,\"logoFallbackUrl\":{\"a\":1},") == [], "wrong types never break the bill")
check(logos("") == [], "a snapshot from before logos draws letters")
check(logos("\"logoId\":\"dewa\",") == [] && logos("\"logoId\":\"../../dewa\",") == [], "an old build's artwork id draws letters")
check(snapshot(hidden: true, billLogo: "\"logoUrl\":\"\(logoAddress)\",")?.bills.first?.logoURLs.count == 1, "hidden amounts don't hide the logo the app wrote")
check(snapshot(hidden: false, extra: ",\"logoReferer\":\"https://site.test/\"")?.logoReferer == "https://site.test/", "the Referer is read")
check(snapshot(hidden: false, extra: ",\"logoReferer\":\"https://site.test/x\"")?.logoReferer == nil, "and checked")
check(snapshot(hidden: false)?.logoReferer == nil && snapshot(hidden: false, extra: ",\"logoReferer\":7") != nil, "optional, and never fatal")

checkLogoLoader()

// The Spending month: optional, validated, hidden-safe.
check(snapshot(hidden: false)?.spending == nil, "an older snapshot has no month")
let month = ",\"spending\":{\"monthKey\":\"2026-09\",\"totalMinor\":548000,\"categories\":[{\"label\":\"Groceries\",\"amountMinor\":183600},{\"label\":\" \",\"amountMinor\":1},{\"label\":\"Dining\",\"amountMinor\":100400}],\"otherMinor\":264000}"
if let spent = snapshot(hidden: false, extra: month)?.spending {
  check(spent.month == 9 && spent.totalMinor == 548000, "month and total")
  check(spent.categories.map(\.label) == ["Groceries", "Dining"], "blank labels are dropped")
  let segments = spent.segments(hidden: false)
  check(segments.map(\.alpha) == [0.92, 0.7, 0.24], "named segments then the quiet rest: \(segments)")
  check(abs(segments.map(\.share).reduce(0, +) - 1) < 0.000001, "shares fill the bar")
  check(spent.segments(hidden: true).isEmpty, "hidden draws no shares")
} else {
  check(false, "month decodes")
}
if let hiddenMonth = snapshot(hidden: true, extra: month)?.spending {
  check(hiddenMonth.totalMinor == nil && hiddenMonth.categories.allSatisfy { $0.amountMinor == nil }, "hidden month has names only")
} else {
  check(false, "hidden month decodes")
}
check(snapshot(hidden: false, extra: ",\"spending\":{\"monthKey\":\"2026-13\"}")?.spending == nil, "bad month is no month")
check(snapshot(hidden: false, extra: ",\"spending\":7") != nil, "a wrong-typed month never breaks the snapshot")
check(WafraMoney.whole(183650, exponent: 2) == "1,837" && WafraMoney.whole(183649, exponent: 2) == "1,836", "whole units half up")
check(WafraMoney.whole(1234, exponent: 0) == "1,234" && WafraMoney.whole(-40, exponent: 2) == "0", "whole edge cases")
check(WafraDates.monthName(9, language: .en) == "September", "month name")
check(WafraDates.monthName(9, language: .ar) == "سبتمبر", "Arabic month name: \(WafraDates.monthName(9, language: .ar))")
if let shown = snapshot(hidden: false) {
  let listed = shown.upcomingBills(at: now)
  check(WafraMoney.billsTotal(listed, in: shown) == "≈ AED 1,650.00", "total due: \(String(describing: WafraMoney.billsTotal(listed, in: shown)))")
  check(shown.budgetFraction == nil, "no limits, no budget bar")
}
if let budgeted = snapshot(hidden: false, extra: ",\"budgetTotalMinor\":100000") {
  check(budgeted.budgetFraction == 0.64, "budget used: \(String(describing: budgeted.budgetFraction))")
}

// Coins (WafraCoinMath, mirroring src/lib/widget-coins.ts).
check(WafraCoinMath.todayCoins(nil) == 0 && WafraCoinMath.todayCoins(0) == 0, "no payments, no coins")
check(WafraCoinMath.todayCoins(3) == 3 && WafraCoinMath.todayCoins(40) == 6, "one coin per payment, at most six")
let disc = WafraCoinMath.disc(width: 22)
check(disc.face == 8 && disc.edge == 3, "disc geometry matches coin-disc.tsx: \(disc)")
check(WafraCoinMath.filledCoins(0, total: 12) == 0 && WafraCoinMath.filledCoins(0.01, total: 12) == 1, "a little is one coin")
check(WafraCoinMath.filledCoins(0.99, total: 12) == 11 && WafraCoinMath.filledCoins(1, total: 12) == 12, "only all is all")
check(WafraCoinMath.filledCoins(0.5, total: 12) == 6, "half fills half the ring")
let widths = WafraCoinMath.coinWidths([600, 300, 100, 1], available: 200)
check(abs(widths.reduce(0, +) - (200 + 5 * 3)) < 0.0001, "coins fill the row with their overlaps: \(widths)")
check(widths[3] == 16 && widths[0] > widths[1] && widths[1] > widths[2], "flex by share, tiny shares at the minimum: \(widths)")
let equal = WafraCoinMath.coinWidths([nil, nil, nil], available: 200)
check(Set(equal).count == 1, "unknown amounts draw equal coins")
let ltr = WafraCoinMath.coinOffsets([100, 60], available: 155, rtl: false)
let rtl = WafraCoinMath.coinOffsets([100, 60], available: 155, rtl: true)
check(ltr == [0, 95] && rtl == [55, 0], "offsets overlap and mirror: \(ltr) \(rtl)")
check(WafraCoinMath.pinPosition(0) == 3 && WafraCoinMath.pinPosition(30) == 97 && WafraCoinMath.pinPosition(99) == 97, "pin positions")
let centers = WafraCoinMath.stripCenters([1, 1, 2], width: 300)
check(centers[1] - centers[0] >= 14 - 0.0001 && centers[2] - centers[1] >= 14 - 0.0001, "same-day tiles are nudged apart: \(centers)")
let crowded = WafraCoinMath.stripCenters([30, 30], width: 300)
check(crowded[1] == 290 && crowded[0] <= 276.0001, "tiles stay inside the strip: \(crowded)")
check(WafraCoinMath.dayOffset(from: now, to: day("2026-10-05")) == 7, "day offset counts whole days")

// Category colours: optional, validated, never an amount.
let coloured = ",\"spending\":{\"monthKey\":\"2026-09\",\"totalMinor\":400,\"categories\":[{\"label\":\"Groceries\",\"amountMinor\":300,\"color\":\"#FFB86B\"},{\"label\":\"Dining\",\"amountMinor\":60,\"color\":\"#EC9FE8\"}],\"otherMinor\":40,\"otherColor\":\"#A39E95\"}"
if let colouredMonth = snapshot(hidden: false, extra: coloured)?.spending {
  check(colouredMonth.categories.map(\.color) == [0xFFB86B, 0xEC9FE8] && colouredMonth.otherColor == 0xA39E95, "colours decode")
  let coins = colouredMonth.coins(hidden: false)
  check(coins == [WafraCoinSpec(color: 0xFFB86B, value: 300), WafraCoinSpec(color: 0xEC9FE8, value: 60), WafraCoinSpec(color: 0xA39E95, value: 40)],
        "each category's coin, then the rest: \(String(describing: coins))")
} else {
  check(false, "coloured month decodes")
}
if let hiddenMonth = snapshot(hidden: true, extra: coloured)?.spending {
  check(hiddenMonth.coins(hidden: true) == [WafraCoinSpec(color: 0xFFB86B, value: nil), WafraCoinSpec(color: 0xEC9FE8, value: nil)],
        "hidden amounts: equal coins, no rest coin")
}
check(snapshot(hidden: false, extra: month)?.spending?.coins(hidden: false) == nil, "an older snapshot keeps the share bar")
let badColour = coloured.replacingOccurrences(of: "#EC9FE8", with: "+EC9FE8")
check(snapshot(hidden: false, extra: badColour)?.spending?.coins(hidden: false) == nil, "a malformed colour is no colour")
check(WafraHexColor.parse("#+FFFFF") == nil && WafraHexColor.parse("#ffb86b") == 0xFFB86B, "hex colours")

// Today's face: stored in the App Group, today by default.
if let scratch = UserDefaults(suiteName: "wafra.widget.tests.\(UUID().uuidString)") {
  check(WafraTodayFace.stored(in: scratch) == .today, "today by default")
  check(WafraTodayFace.toggleStored(in: scratch) == .week && WafraTodayFace.stored(in: scratch) == .week, "a tap turns to the week")
  check(WafraTodayFace.toggleStored(in: scratch) == .today, "and back")
  scratch.set("sideways", forKey: WafraTodayFace.storageKey)
  check(WafraTodayFace.stored(in: scratch) == .today, "an unknown face is today")
}

if failures == 0 {
  print("widget logic: all checks passed")
  exit(0)
}
print("widget logic: \(failures) failure(s)")
exit(1)
