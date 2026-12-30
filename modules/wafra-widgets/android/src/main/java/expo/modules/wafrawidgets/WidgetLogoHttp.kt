package expo.modules.wafrawidgets

import android.content.Context
import okhttp3.Cache
import okhttp3.CookieJar
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.util.concurrent.TimeUnit

/**
 * The widgets' only networking: one GET for one logo, for WidgetLogos.
 *
 * It has a client of its own, so its small HTTP cache holds nothing but logos
 * and no other part of the app is affected. The cache keeps a response only as
 * long as the host allows. No cookies, and no redirect is followed here:
 * WidgetLogos judges each address first.
 */
internal object WidgetLogoHttp {
  private const val CACHE_BYTES = 2L * 1024L * 1024L

  private var client: OkHttpClient? = null

  private fun directory(context: Context) = File(context.cacheDir, "wafra_widget_logos")

  @Synchronized
  private fun client(context: Context): OkHttpClient = client ?: OkHttpClient.Builder()
    .cache(Cache(directory(context), CACHE_BYTES))
    .cookieJar(CookieJar.NO_COOKIES)
    .followRedirects(false)
    .followSslRedirects(false)
    .build()
    .also { client = it }

  /** Throws when the whole answer isn't there within [ms]. */
  fun ask(context: Context, url: String, referer: String?, ms: Long): LogoAnswer {
    val request = Request.Builder().url(url)
    if (referer != null) request.header("Referer", referer)
    val call = client(context).newCall(request.build())
    call.timeout().timeout(ms, TimeUnit.MILLISECONDS)
    call.execute().use { response ->
      if (response.isRedirect) {
        return LogoAnswer(movedTo = response.header("Location")?.let { response.request.url.resolve(it) }?.toString())
      }
      val body = response.body
      if (body == null || !WidgetLogoRules.isImage(response.code, body.contentType()?.toString())) return LogoAnswer()
      // One byte past the limit is enough to know it is too long.
      val source = body.source()
      return if (source.request(WidgetLogoRules.MAX_BYTES + 1)) LogoAnswer() else LogoAnswer(image = source.readByteArray())
    }
  }

  /** Stops what is on its way and empties the cache. Touches the disk. */
  fun forget(context: Context) {
    if (synchronized(this) { client } == null && !directory(context).exists()) return
    val http = client(context)
    http.dispatcher.cancelAll()
    http.cache?.evictAll()
  }
}
