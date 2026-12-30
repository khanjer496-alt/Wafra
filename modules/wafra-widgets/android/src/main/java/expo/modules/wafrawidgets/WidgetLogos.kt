package expo.modules.wafrawidgets

import android.content.Context
import android.graphics.Bitmap
import android.os.SystemClock
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/** What a logo host answered: an image, another address to ask, or neither. */
internal class LogoAnswer(val image: ByteArray? = null, val movedTo: String? = null)

/**
 * Coming up's logos: the tiles in hand, and the loading of those still missing.
 * A logo is known by the first address of its bill.
 *
 * No image is ever saved. The logo host wants its images loaded from its own
 * address, so only the ordinary HTTP cache (WidgetLogoHttp) may hold one, and
 * the drawn tiles last as long as the process. Whatever goes wrong, the tile
 * keeps its letter and a later update tries again.
 */
internal object WidgetLogos {
  /** A broadcast has about ten seconds in all; after this a letter will do. */
  const val TOTAL_MS = 6_000L
  /** Then the second address gets its turn. */
  const val ATTEMPT_MS = 2_500L
  /** One change of time zone updates the widgets three times over: a miss isn't asked for again each time. */
  const val MISS_MS = 60_000L
  private const val MAX_REDIRECTS = 4
  private const val THREAD = "wafra-widget-logos"

  private val tiles = HashMap<String, Bitmap>()
  private val missed = HashMap<String, Long>()
  private val loading = HashMap<String, CountDownLatch>()
  /** Empties the HTTP cache; the logos of the next summary wait for it. */
  private var emptying: Thread? = null

  /** The bill's logo, ready to draw, or null for its letter. */
  @Synchronized
  fun tile(bill: WidgetBill): Bitmap? = bill.logoUrls.firstOrNull()?.let { tiles[it] }

  /** Keeps only the logos of [bills]: one leaves memory with its bill. */
  @Synchronized
  fun keep(bills: List<WidgetBill>) {
    val listed = bills.mapNotNull { it.logoUrls.firstOrNull() }.toSet()
    tiles.keys.retainAll(listed)
    missed.keys.retainAll(listed)
  }

  /**
   * Loads the logos [bills] still lack, each once however many updates want it
   * at the same time. [done] is then called once, from a background thread and
   * within [TOTAL_MS], with whether there is a new tile to draw. False when
   * there is nothing to load; [done] is then never called.
   */
  fun load(context: Context, bills: List<WidgetBill>, referer: String?, done: (Boolean) -> Unit): Boolean {
    val started = SystemClock.elapsedRealtime()
    val wanted = HashMap<String, CountDownLatch>()
    synchronized(this) {
      for (bill in bills) {
        val logo = bill.logoUrls.firstOrNull() ?: continue
        val miss = missed[logo]
        if (logo in tiles || (miss != null && started - miss < MISS_MS)) continue
        wanted[logo] = loading.getOrPut(logo) { start(context, bill.logoUrls, referer) }
      }
    }
    if (wanted.isEmpty()) return false
    thread(name = THREAD) {
      for (load in wanted.values) load.await(TOTAL_MS - (SystemClock.elapsedRealtime() - started), TimeUnit.MILLISECONDS)
      done(synchronized(this) { wanted.keys.any { it in tiles } })
    }
    return true
  }

  /** Local-only mode, or everything erased: no logo stays, in memory or in the HTTP cache. */
  @Synchronized
  fun forget(context: Context) {
    tiles.clear()
    missed.clear()
    loading.clear()
    // The cache is on disk, and this is called from the main and JS threads.
    emptying = thread(name = THREAD) { runCatching { WidgetLogoHttp.forget(context) } }
  }

  private fun start(context: Context, addresses: List<String>, referer: String?): CountDownLatch {
    val logo = addresses.first()
    val load = CountDownLatch(1)
    // forget() may run at any moment. From then on nothing is asked or kept.
    val wanted = { synchronized(this) { loading[logo] === load } }
    val first = emptying
    thread(name = THREAD) {
      first?.join()
      // Offline, a timeout, memory: whatever is thrown only means this address
      // has no logo. The next one gets its turn, then the letter.
      val tile = addresses.firstNotNullOfOrNull { runCatching { fromAddress(context, it, referer, wanted) }.getOrNull() }
      synchronized(this) {
        if (wanted()) {
          loading.remove(logo)
          if (tile != null) tiles[logo] = tile else missed[logo] = SystemClock.elapsedRealtime()
        }
      }
      load.countDown()
    }
    return load
  }

  private fun fromAddress(context: Context, address: String, referer: String?, wanted: () -> Boolean): Bitmap? {
    val until = SystemClock.elapsedRealtime() + ATTEMPT_MS
    var url = address
    repeat(MAX_REDIRECTS + 1) {
      val left = until - SystemClock.elapsedRealtime()
      if (left <= 0 || !wanted()) return null
      val answer = WidgetLogoHttp.ask(context, url, WidgetLogoRules.refererFor(url, referer), left)
      if (answer.image != null) return WidgetGraphics.logoTile(context, answer.image, WidgetLogoRules.minSide(address))
      url = WidgetLogoRules.address(answer.movedTo) ?: return null
    }
    return null
  }
}
