package expo.modules.wafrawidgets

import java.net.URI
import java.net.URISyntaxException
import java.util.Locale

/**
 * What a logo may be loaded from, and what counts as one. The addresses come
 * from the snapshot (src/lib/widget-logo.ts) and are checked again here:
 * whatever the JSON says, the widget asks only the hosts the app draws logos
 * from, over https. Anything else is no logo, and the tile is a letter. iOS has
 * the same rules in WafraLogoAddress. Nothing here is Android's, so
 * scripts/test/repair/widget-logos-android.test.cjs runs it.
 */
internal object WidgetLogoRules {
  /** LOGO_IMAGE_HOSTS in src/lib/verified-logo-identities.ts. */
  private val HOSTS = setOf("cdn.brandfetch.io", "is1-ssl.mzstatic.com", "t3.gstatic.com")
  /** The one host that asks for a Referer; no other is sent one. */
  private const val REFERER_HOST = "cdn.brandfetch.io"
  private const val SITE_ICON_HOST = "t3.gstatic.com"
  private const val MAX_LENGTH = 512
  /** A smaller site icon would be a blur (MIN_SITE_ICON_PIXELS in the app). */
  private const val MIN_SITE_ICON_SIDE = 48
  const val MAX_BYTES = 512L * 1024L

  /** [value] as written when it may be loaded, or null. Also judges where a redirect points. */
  fun address(value: String?): String? {
    if (value == null || value.length > MAX_LENGTH || !isPlain(value)) return null
    // Read from the text first: with this exact start there is no room for a
    // user name, a port or a longer host before the first slash.
    if (HOSTS.none { value.startsWith("https://$it/") }) return null
    val uri = parse(value) ?: return null
    return value.takeIf { uri.scheme == "https" && uri.rawUserInfo == null && uri.port == -1 && uri.host in HOSTS }
  }

  /** "https://site/" and nothing more, or null. */
  fun referer(value: String?): String? {
    if (value == null || value.length > 128 || !isPlain(value)) return null
    val host = parse(value)?.host
    return value.takeIf { !host.isNullOrEmpty() && value == "https://$host/" }
  }

  fun refererFor(address: String, referer: String?): String? = referer.takeIf { address.startsWith("https://$REFERER_HOST/") }

  /** The shortest side worth drawing from this address. */
  fun minSide(address: String): Int = if (address.startsWith("https://$SITE_ICON_HOST/")) MIN_SITE_ICON_SIDE else 2

  fun isImage(status: Int, type: String?): Boolean {
    val name = type?.lowercase(Locale.ROOT) ?: return false
    return status == 200 && name.startsWith("image/") && !name.startsWith("image/svg")
  }

  private fun parse(value: String): URI? = try { URI(value) } catch (_: URISyntaxException) { null }

  /** Printable ASCII, as everything the app writes here is: no space, line break or look-alike letter. */
  private fun isPlain(value: String): Boolean = value.all { it.code in 0x21..0x7E }
}
