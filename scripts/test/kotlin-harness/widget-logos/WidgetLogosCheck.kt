// Runs the Android widgets' own snapshot reader (WidgetSnapshot.kt), address
// rules (WidgetLogoRules.kt) and logo loading (WidgetLogos.kt) on a plain JVM.
// Only the HTTP client and the drawing are stand-ins, below. Compiled and run
// by scripts/test/repair/widget-logos-android.test.cjs; nothing here uses the
// network. The Swift half is scripts/test/widget-native.
package expo.modules.wafrawidgets

import android.content.Context
import android.graphics.Bitmap
import android.os.SystemClock
import java.io.File
import java.util.Base64
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

private var failures = 0
private var checks = 0

private fun expect(condition: Boolean, message: String) {
  checks += 1
  if (condition) return
  failures += 1
  println("FAIL: $message")
}

/** The shipping client is OkHttp; this one answers from a table and remembers every request. */
internal object WidgetLogoHttp {
  data class Request(val url: String, val referer: String?, val ms: Long)

  private val requests = ArrayList<Request>()
  var answers: Map<String, () -> LogoAnswer> = emptyMap()
  @Volatile var forgotten = 0
  /** How long emptying the cache takes. */
  @Volatile var emptying: () -> Unit = {}

  val asked: List<Request> get() = synchronized(requests) { requests.toList() }
  val urls: List<String> get() = asked.map { it.url }
  fun clear() = synchronized(requests) { requests.clear() }

  fun ask(context: Context, url: String, referer: String?, ms: Long): LogoAnswer {
    synchronized(requests) { requests.add(Request(url, referer, ms)) }
    return (answers[url] ?: throw java.io.IOException("offline"))()
  }

  fun forget(context: Context) {
    emptying()
    forgotten += 1
  }
}

/** The shipping one decodes and draws. Here the "image" says its own size. */
internal object WidgetGraphics {
  fun logoTile(context: Context, image: ByteArray, minSide: Int): Bitmap? {
    val side = String(image).substringAfter("px").toIntOrNull() ?: return null
    return if (side >= minSide) Bitmap(String(image)) else null
  }
}

private fun image(name: String): () -> LogoAnswer = { LogoAnswer(image = name.toByteArray()) }
private fun moved(to: String?): () -> LogoAnswer = { LogoAnswer(movedTo = to) }
private val miss: () -> LogoAnswer = { LogoAnswer() }

private val context = Context()
private const val LOGO = "https://cdn.brandfetch.io/domain/a.test/w/192/h/192/fallback/404?c=x"
private const val ICON = "https://t3.gstatic.com/faviconV2?url=https%3A%2F%2Fa.test&size=128"
private const val APP = "https://is1-ssl.mzstatic.com/image/b.jpg"
private const val MOVED = "https://cdn.brandfetch.io/id/abc/w/192/h/192/icon.webp"
private const val SITE = "https://site.test/"

private fun bill(vararg logos: String) = WidgetBill("Bill", null, false, "2026-09-29", logos.toList())

/** What one update sees: whether it had to wait, how often it was told, and with what. */
private class Update(bills: List<WidgetBill>, referer: String? = SITE) {
  private val told = CountDownLatch(1)
  @Volatile var calls = 0
  @Volatile var arrived = false
  val waits = WidgetLogos.load(context, bills, referer) { calls += 1; arrived = it; told.countDown() }

  fun end(): Update {
    if (waits) expect(told.await(5, TimeUnit.SECONDS), "an update that waits is always told")
    Thread.sleep(20) // a second call would show up here
    expect(calls == if (waits) 1 else 0, "told once, or not at all: $calls")
    return this
  }
}

/** A clean start, as in a new process, then one update. */
private fun load(bills: List<WidgetBill>, referer: String? = SITE, answers: Map<String, () -> LogoAnswer>): Update {
  WidgetLogos.forget(context)
  WidgetLogoHttp.answers = answers
  WidgetLogoHttp.clear()
  return Update(bills, referer).end()
}

private fun checkAddresses(file: String) {
  val cases = File(file).readLines().map { it.substringBefore(' ') to String(Base64.getDecoder().decode(it.substringAfter(' ')), Charsets.UTF_8) }
  expect(cases.count { it.first == "keep" } > 400, "the whole catalogue is listed")
  for ((verdict, value) in cases) when (verdict) {
    "keep" -> expect(WidgetLogoRules.address(value) == value, "the app may write it, so the widget must take it: $value")
    "refuse" -> expect(WidgetLogoRules.address(value) == null, "refused: $value")
    // The client makes a redirect's address absolute before it is judged.
    "follow" -> expect(WidgetLogoRules.address(value) == value, "a redirect to $value is followed")
    "stop" -> expect(WidgetLogoRules.address(value) == null, "a redirect to $value is not")
    "site" -> expect(WidgetLogoRules.referer(value) == value, "a site: $value")
    "notSite" -> expect(WidgetLogoRules.referer(value) == null, "not a site: $value")
    else -> expect(false, "an unknown verdict: $verdict")
  }
  expect(WidgetLogoRules.address(null) == null && WidgetLogoRules.referer(null) == null, "nothing is nothing")

  for (type in listOf("image/webp", "image/png", "IMAGE/JPEG", "image/x-icon; charset=binary")) expect(WidgetLogoRules.isImage(200, type), "$type is an image")
  for (type in listOf(null, "", "text/html", "application/octet-stream", "image/svg+xml", "Image/SVG+XML; charset=utf-8", "imagery/png")) {
    expect(!WidgetLogoRules.isImage(200, type), "$type is not one the widget draws")
  }
  for (status in listOf(204, 206, 301, 403, 404, 429, 500)) expect(!WidgetLogoRules.isImage(status, "image/webp"), "status $status is no image")
}

private fun checkSnapshot() {
  fun snapshot(bill: String, extra: String = "") = WidgetSnapshot.parse(
    """{"version":1,"generatedAt":1790000000000,"language":"en","todayISO":"2026-09-28","currency":"USD","exponent":2,"hidden":false,
      "todayMinor":2400,"todayCount":3,"last7Minor":[1,2,3,4,5,6,7],"leftInBudgetsMinor":36000,
      "bills":[{"title":"City Power",$bill"amountMinor":45000,"estimated":true,"dueISO":"2026-09-29"}]$extra}""",
  )
  fun logos(bill: String) = snapshot(bill)?.bills?.single()?.logoUrls

  val old = snapshot("")
  expect(old?.bills?.single() == WidgetBill("City Power", 45000L, true, "2026-09-29", emptyList()) && old.logoReferer == null,
    "a snapshot from before logos reads as it always did: $old")
  expect(logos("\"logoId\":\"dewa\",") == emptyList<String>(), "an old build's artwork id is a letter")
  expect(logos("\"logoUrl\":\"$LOGO\",\"logoFallbackUrl\":\"$ICON\",") == listOf(LOGO, ICON), "both addresses, in order")
  expect(logos("\"logoUrl\":\"$LOGO\",") == listOf(LOGO), "no fallback")
  expect(logos("\"logoUrl\":\"https://evil.test/x\",\"logoFallbackUrl\":\"$ICON\",") == listOf(ICON), "a refused address leaves the other")
  expect(logos("\"logoUrl\":\"$LOGO\",\"logoFallbackUrl\":\"$LOGO\",") == listOf(LOGO), "the same address is asked once")
  expect(logos("\"logoUrl\":7,\"logoFallbackUrl\":{\"a\":1},") == emptyList<String>(), "wrong types never break the bill")
  expect(logos("\"logoUrl\":null,") == emptyList<String>(), "nor does null")
  expect(snapshot("", ",\"logoReferer\":\"$SITE\"")?.logoReferer == SITE, "the Referer is read")
  expect(snapshot("", ",\"logoReferer\":\"${SITE}x\"")?.logoReferer == null, "and checked")
  expect(snapshot("", ",\"logoReferer\":7")?.bills?.size == 1, "and never fatal")
}

private fun checkLoading() {
  // A manual clock: nothing below waits for real time to pass.
  SystemClock.now = 1_000_000L

  var update = load(listOf(bill(LOGO, ICON), bill(APP)), answers = mapOf(LOGO to image("a px192"), APP to image("b px256")))
  expect(update.waits && update.arrived, "logos load in the background, and the widget is told")
  expect(WidgetLogos.tile(bill(LOGO, ICON))?.drawnFrom == "a px192" && WidgetLogos.tile(bill(APP))?.drawnFrom == "b px256", "each bill gets its own")
  expect(WidgetLogoHttp.urls.sorted() == listOf(LOGO, APP).sorted(), "one request each, no fallback needed: ${WidgetLogoHttp.urls}")
  expect(WidgetLogoHttp.asked.single { it.url == LOGO }.referer == SITE, "Brandfetch gets the Referer it asks for")
  expect(WidgetLogoHttp.asked.single { it.url == APP }.referer == null, "no other host is told where the request comes from")
  expect(WidgetLogos.tile(bill()) == null, "a bill without an address is a letter")

  // The next update, moments later: everything is in hand.
  WidgetLogoHttp.clear()
  update = Update(listOf(bill(LOGO, ICON), bill(APP))).end()
  expect(!update.waits && WidgetLogoHttp.urls.isEmpty(), "a logo in hand is not asked for again")
  expect(!Update(emptyList()).end().waits && !Update(listOf(bill())).end().waits, "nothing to load, nothing to wait for")

  load(listOf(bill(LOGO), bill(LOGO)), answers = mapOf(LOGO to image("px192")))
  expect(WidgetLogoHttp.urls == listOf(LOGO), "two bills of one shop make one request")

  // A change of time zone reaches all three widgets at once.
  WidgetLogos.forget(context)
  WidgetLogoHttp.clear()
  val gate = CountDownLatch(1)
  WidgetLogoHttp.answers = mapOf(LOGO to { gate.await(5, TimeUnit.SECONDS); LogoAnswer(image = "px192".toByteArray()) })
  val together = List(3) { Update(listOf(bill(LOGO))) }
  Thread.sleep(30)
  expect(together.all { it.waits && it.calls == 0 }, "each waits for the same request")
  gate.countDown()
  expect(together.all { it.end().arrived } && WidgetLogoHttp.urls == listOf(LOGO), "three updates, one request: ${WidgetLogoHttp.urls}")

  // Redirects: judged like any address, each with what is left of the first one's time.
  load(listOf(bill(LOGO)), answers = mapOf(LOGO to { SystemClock.now += 400; LogoAnswer(movedTo = MOVED) }, MOVED to image("px192")))
  expect(WidgetLogos.tile(bill(LOGO)) != null && WidgetLogoHttp.urls == listOf(LOGO, MOVED), "the CDN may point at its own image")
  expect(WidgetLogoHttp.asked.map { it.referer } == listOf(SITE, SITE), "and is still told the site")
  expect(WidgetLogoHttp.asked.map { it.ms } == listOf(2_500L, 2_100L), "a redirect gets no new time: ${WidgetLogoHttp.asked}")
  load(listOf(bill(APP)), answers = mapOf(APP to moved(MOVED), MOVED to image("px192")))
  expect(WidgetLogoHttp.asked.map { it.referer } == listOf(null, SITE), "the Referer follows the host, not the first request")
  for (target in listOf("https://evil.test/x.png", "http://cdn.brandfetch.io/x.png", "https://cdn.brandfetch.io@evil.test/x.png", null)) {
    load(listOf(bill(LOGO)), answers = mapOf(LOGO to moved(target)))
    expect(WidgetLogos.tile(bill(LOGO)) == null && WidgetLogoHttp.urls == listOf(LOGO), "never followed: $target ${WidgetLogoHttp.urls}")
  }
  load(listOf(bill(LOGO)), answers = mapOf(LOGO to moved(MOVED), MOVED to moved(LOGO)))
  expect(WidgetLogos.tile(bill(LOGO)) == null && WidgetLogoHttp.urls.size == 5, "a redirect loop ends: ${WidgetLogoHttp.urls.size}")

  // A miss, a wrong answer, a slow one or no network: the next address, then the letter.
  val slow: () -> LogoAnswer = { SystemClock.now += 2_500; throw java.io.InterruptedIOException("timeout") }
  val failing = mapOf("a miss" to miss, "not an image" to image("nothing"), "one pixel" to image("px1"), "offline" to { throw java.io.IOException("offline") },
    "slow" to slow, "out of memory" to { throw OutOfMemoryError("test") })
  for ((name, answer) in failing) {
    update = load(listOf(bill(LOGO, ICON)), answers = mapOf(LOGO to answer, ICON to image("px48")))
    expect(update.arrived && WidgetLogoHttp.urls == listOf(LOGO, ICON), "$name: the site icon is tried next, once: ${WidgetLogoHttp.urls}")
    expect(WidgetLogoHttp.asked.all { it.ms == 2_500L }, "$name: each address has its own time")
    update = load(listOf(bill(LOGO)), answers = mapOf(LOGO to answer))
    expect(update.waits && !update.arrived && WidgetLogos.tile(bill(LOGO)) == null, "$name: no other address, so the letter, and nothing to redraw")
    // The other two widgets' updates follow at once; a later one tries again.
    WidgetLogoHttp.clear()
    expect(!Update(listOf(bill(LOGO))).end().waits && WidgetLogoHttp.urls.isEmpty(), "$name: not asked again by the next update")
    SystemClock.now += WidgetLogos.MISS_MS
    WidgetLogoHttp.answers = mapOf(LOGO to image("px192"))
    expect(Update(listOf(bill(LOGO))).end().arrived, "$name: and a later one gets the logo")
  }
  load(listOf(bill(ICON)), answers = mapOf(ICON to image("px47")))
  expect(WidgetLogos.tile(bill(ICON)) == null, "a favicon under 48 px would be a blur, so the letter stays, as in the app")
  update = load(listOf(bill(LOGO), bill(APP)), answers = mapOf(APP to image("px256")))
  expect(update.arrived && WidgetLogos.tile(bill(APP)) != null && WidgetLogos.tile(bill(LOGO)) == null, "one miss doesn't cost the others their logo")

  // Memory holds only the logos of the bills on the widget.
  WidgetLogos.keep(listOf(bill(LOGO)))
  expect(WidgetLogos.tile(bill(APP)) == null, "a logo leaves with its bill")

  // Local-only mode, or everything erased, while a logo is still on its way.
  // The client stops the request, which looks like being offline; one that had
  // just been answered may still bring an image, or another address to ask.
  val stopped = mapOf<String, () -> LogoAnswer>("stopped" to { throw java.io.IOException("Canceled") }, "answered" to image("px192"), "moved" to moved(MOVED))
  for ((name, answer) in stopped) {
    WidgetLogos.forget(context)
    Thread.sleep(30)
    WidgetLogoHttp.clear()
    val before = WidgetLogoHttp.forgotten
    val late = CountDownLatch(1)
    WidgetLogoHttp.answers = mapOf(LOGO to { late.await(5, TimeUnit.SECONDS); answer() }, ICON to image("px48"), MOVED to image("px192"))
    val erased = Update(listOf(bill(LOGO, ICON)))
    Thread.sleep(30)
    WidgetLogos.forget(context)
    late.countDown()
    expect(!erased.end().arrived && WidgetLogos.tile(bill(LOGO)) == null, "$name: a logo that lands after an erase is dropped")
    expect(WidgetLogoHttp.urls == listOf(LOGO), "$name: and nothing more is asked: ${WidgetLogoHttp.urls}")
    expect(WidgetLogoHttp.forgotten == before + 1, "$name: and the HTTP cache is emptied")
  }

  // Turning App Lock on clears the summary and writes a new one at once. The
  // clearing stops every request there is, so the new ones wait for it.
  val emptied = CountDownLatch(1)
  WidgetLogoHttp.emptying = { emptied.await(5, TimeUnit.SECONDS) }
  WidgetLogos.forget(context)
  WidgetLogoHttp.clear()
  WidgetLogoHttp.answers = mapOf(LOGO to image("px192"))
  val next = Update(listOf(bill(LOGO)))
  Thread.sleep(50)
  expect(next.waits && WidgetLogoHttp.urls.isEmpty(), "nothing is asked while the last logos are being cleared: ${WidgetLogoHttp.urls}")
  emptied.countDown()
  expect(next.end().arrived && WidgetLogoHttp.urls == listOf(LOGO), "then the new summary gets its logo")
  WidgetLogoHttp.emptying = {}

  expect(WidgetLogos.ATTEMPT_MS * 2 <= WidgetLogos.TOTAL_MS && WidgetLogos.TOTAL_MS <= 7_000L, "room for the second address, well inside a broadcast's ten seconds")
}

fun main(args: Array<String>) {
  checkAddresses(args[0])
  checkSnapshot()
  checkLoading()
  println(if (failures == 0) "widget logos: all $checks checks passed" else "widget logos: $failures of $checks failed")
  System.exit(if (failures == 0) 0 else 1)
}
