package expo.modules.wafraplaybilling

import com.android.billingclient.api.ProductDetails
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test

class PlayCatalogTest {
  // Invoke the SDK's JSON constructor on synthetic products. The parser,
  // offer getters, recurring phases and localized price all come from Billing 8.
  private fun product(
    plan: String = "weekly", base: String = plan, period: String = if (plan == "weekly") "P1W" else "P1Y",
    micros: Long = 4123000, currency: String = "KWD", price: String = "د.ك ٤٫١٢٣",
    recurrence: Int = 1, promo: Boolean = false, twoPhases: Boolean = false, twoOffers: Boolean = false,
    type: String = "subs", token: String = "private-token"
  ): ProductDetails {
    val phase = """{"billingPeriod":"$period","priceCurrencyCode":"$currency","formattedPrice":"$price","priceAmountMicros":$micros,"recurrenceMode":$recurrence}"""
    val phases = if (twoPhases) "$phase,$phase" else phase
    val offer = """{"basePlanId":"$base","offerIdToken":"$token","pricingPhases":[$phases]}"""
    val discounted = """{"offerId":"discount","basePlanId":"$base","offerIdToken":"promo","pricingPhases":[$phase,$phase]}"""
    val offers = if (twoOffers) "$offer,$discounted" else if (promo) discounted else offer
    val json = """{"productId":"wafra_pro_$plan","type":"$type","subscriptionOfferDetails":[$offers]}"""
    return ProductDetails::class.java.getDeclaredConstructor(String::class.java).apply { isAccessible = true }.newInstance(json)
  }

  private fun answer(products: List<ProductDetails>?) =
    products?.let { PlayRead.success(it) } ?: PlayRead.failure(null)

  @Test fun aFailedReadCarriesOnlyItsCodeAndAnEmptyCatalogStaysAList() = runBlocking {
    for (code in listOf(3, 2, -3, null)) {
      val catalog = PlayCatalog({ null }, { Any() }, { PlayRead.failure(code) }) { error("No purchase expected") }
      assertEquals(mapOf("responseCode" to code), catalog.prices())
      assertEquals("unavailable", catalog.purchase(PlayQuote.select(listOf(product())).single().fields))
    }
    val empty = PlayCatalog({ null }, { Any() }, { PlayRead.success(emptyList()) }) { error("No purchase expected") }
    assertEquals(emptyList<Any>(), empty.prices())
  }

  @Test fun onlyExactPlansAndDisplayValuesCrossBridge() {
    val rows = PlayQuote.select(listOf(product(), product("yearly")))
    assertEquals(listOf("wafra_pro_weekly:weekly:sw-none", "wafra_pro_yearly:yearly:sw-none"),
      rows.map { it.fields["productId"] })
    assertEquals(mapOf("productId" to "wafra_pro_weekly:weekly:sw-none", "currencyCode" to "KWD",
      "priceMicros" to "4123000", "priceString" to "د.ك ٤٫١٢٣"), rows.first().fields)
    assertEquals(1, PlayQuote.select(listOf(product(base = "other"), product("yearly"))).size)
    assertEquals(2, PlayQuote.select(listOf(product(period = "P7D"), product("yearly", period = "P12M"))).size)
  }

  @Test fun ineligibleOrAmbiguousRowsNeverAuthorizeAPurchase() {
    for (invalid in listOf(product(plan = "monthly"), product(base = "other"), product(period = "P1M"),
      product(plan = "yearly", period = "P1W"), product(micros = 0), product(price = " "), product(currency = ""),
      product(recurrence = 2), product(recurrence = 3), product(type = "inapp"), product(token = ""),
      product(promo = true), product(twoPhases = true), product(twoOffers = true))) {
      assertTrue(PlayQuote.select(listOf(invalid)).isEmpty())
    }
    assertTrue(PlayQuote.select(listOf(product(), product())).isEmpty())
  }

  @Test fun checkoutComparesTheFreshQuoteAndDoesNotKeepPlayTokens() = runBlocking {
    var now: List<ProductDetails>? = listOf(product())
    var purchases = 0
    var foreground: Any? = Any()
    val catalog = PlayCatalog({ null }, { foreground }, { answer(now) }) { fresh ->
      purchases++
      assertSame(now!!.single(), fresh.details)
      "pending"
    }
    val quote = PlayQuote.select(now!!).single().fields
    assertEquals(listOf(quote), catalog.prices())
    for (change in listOf(product("yearly"), product(micros = 4123001), product(price = "4.123"),
      product(currency = "USD"), product(twoOffers = true))) {
      now = listOf(change)
      assertEquals("unavailable", catalog.purchase(quote))
    }
    now = null
    assertEquals("unavailable", catalog.purchase(quote))
    now = listOf(product(token = "fresh"))
    foreground = null
    assertEquals("unavailable", catalog.purchase(quote))
    foreground = Any()
    assertEquals(0, purchases)
    assertEquals("pending", catalog.purchase(quote))
    assertEquals(1, purchases)
  }

  @Test fun leavingAndReturningDuringPriceVerificationCannotLaunchCheckout() = runBlocking {
    var session = Any()
    val quote = PlayQuote.select(listOf(product())).single().fields
    val catalog = PlayCatalog({ null }, { session }, { session = Any(); answer(listOf(product())) }) {
      error("A fresh tap is required after returning to the app")
    }
    assertEquals("unavailable", catalog.purchase(quote))
  }

  @Test fun doubleTapAndTeardownCannotLaunchDelayedCheckout() = runBlocking {
    val start = CompletableDeferred<Unit>()
    val response = CompletableDeferred<List<ProductDetails>>()
    val quote = PlayQuote.select(listOf(product())).single().fields
    val foreground = Any()
    val catalog = PlayCatalog({ null }, { foreground }, { start.complete(Unit); answer(response.await()) }) {
      error("No purchase expected")
    }
    val first = async { catalog.purchase(quote) }
    start.await()
    assertEquals("unavailable", catalog.purchase(quote))
    catalog.destroy()
    response.complete(listOf(product()))
    assertEquals("unavailable", first.await())
    assertNull(catalog.prices())
  }
}
