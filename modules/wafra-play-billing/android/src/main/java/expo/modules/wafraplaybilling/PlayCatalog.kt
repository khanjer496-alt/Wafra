package expo.modules.wafraplaybilling

import android.content.Context
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.QueryProductDetailsParams
import com.superwall.sdk.Superwall
import com.superwall.sdk.delegate.PurchaseResult
import com.superwall.sdk.store.abstractions.product.BasePlanType
import com.superwall.sdk.store.abstractions.product.OfferType
import com.superwall.sdk.store.abstractions.product.RawStoreProduct
import com.superwall.sdk.store.abstractions.product.StoreProduct
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.coroutines.resume
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/** The same two base plans as purchases.ts. Never resolve a bare SKU to the first available plan. */
private val plans = mapOf("wafra_pro_weekly" to "weekly", "wafra_pro_yearly" to "yearly")

internal class PlayQuote private constructor(
  val details: ProductDetails,
  val plan: String,
  val fields: Map<String, String>
) {
  companion object {
    fun select(products: List<ProductDetails>): List<PlayQuote> = plans.mapNotNull { (sku, plan) ->
      val product = products.singleOrNull { it.productId == sku } ?: return@mapNotNull null
      if (product.productType != BillingClient.ProductType.SUBS) return@mapNotNull null
      // Superwall's purchase controller can auto-select a promotion if a
      // second offer exists on this base plan. Reject ambiguous catalogs.
      val offer = product.subscriptionOfferDetails?.singleOrNull { it.basePlanId == plan }
        ?: return@mapNotNull null
      if (offer.offerId != null || offer.installmentPlanDetails != null || offer.offerToken.isBlank())
        return@mapNotNull null
      val price = offer.pricingPhases.pricingPhaseList.singleOrNull() ?: return@mapNotNull null
      val matchesPeriod = if (plan == "weekly") price.billingPeriod in setOf("P1W", "P7D")
        else price.billingPeriod in setOf("P1Y", "P12M")
      if (!matchesPeriod || price.recurrenceMode != ProductDetails.RecurrenceMode.INFINITE_RECURRING ||
        price.priceAmountMicros <= 0 || price.formattedPrice.isBlank() ||
        !price.priceCurrencyCode.matches(Regex("[A-Z]{3}"))) return@mapNotNull null
      PlayQuote(product, plan, mapOf(
        "productId" to "$sku:$plan:sw-none",
        "priceString" to price.formattedPrice,
        "currencyCode" to price.priceCurrencyCode,
        "priceMicros" to price.priceAmountMicros.toString()
      ))
    }
  }
}

/** One answer from Play: its products, or only the response code of the failure. */
internal class PlayRead private constructor(val products: List<ProductDetails>?, val failureCode: Int?) {
  companion object {
    fun success(products: List<ProductDetails>) = PlayRead(products, null)
    /** Never carries BillingResult.debugMessage. A null code means Play gave none. */
    fun failure(code: Int?) = PlayRead(null, code)
  }
}

/**
 * A short-lived, read-only Play connection bypasses Superwall 2.7.24's cached
 * failed product IDs. Only Superwall presents checkout. No Play tokens or
 * ProductDetails cross into JS, and no ProductDetails survive between calls.
 */
internal class PlayCatalog(
  context: () -> Context?,
  private val session: () -> Any?,
  private val read: suspend () -> PlayRead = { context()?.let { readProducts(it) } ?: PlayRead.failure(null) },
  private val buy: suspend (PlayQuote) -> String = ::purchaseThroughSuperwall
) {
  private val purchasing = AtomicBoolean()
  @Volatile private var destroyed = false

  fun destroy() { destroyed = true }

  /** A list of quotes, or `{ responseCode }` alone when Play did not answer. */
  suspend fun prices(): Any? {
    if (destroyed) return null
    val answer = read()
    if (destroyed) return null
    val products = answer.products ?: return mapOf("responseCode" to answer.failureCode)
    return PlayQuote.select(products).map { it.fields }
  }

  suspend fun purchase(quote: Map<String, String>): String {
    val foreground = session() ?: return "unavailable"
    if (destroyed || !purchasing.compareAndSet(false, true)) return "unavailable"
    try {
      // Recheck everything on tap, including the exact display string and
      // unrounded amount. A changed price requires another explicit selection.
      val products = read().products ?: return "unavailable"
      val fresh = PlayQuote.select(products).singleOrNull { it.fields == quote } ?: return "unavailable"
      if (destroyed || foreground !== session()) return "unavailable"
      return buy(fresh)
    } finally {
      purchasing.set(false)
    }
  }
}

private suspend fun purchaseThroughSuperwall(quote: PlayQuote): String {
  val product = StoreProduct(RawStoreProduct(
    quote.details, quote.fields.getValue("productId"), BasePlanType.Specific(quote.plan), OfferType.None
  ))
  return when (Superwall.instance.purchase(product).getOrThrow()) {
    is PurchaseResult.Purchased -> "purchased"
    is PurchaseResult.Cancelled -> "cancelled"
    is PurchaseResult.Pending -> "pending"
    is PurchaseResult.Failed -> "failed"
  }
}

/** Billing's own SERVICE_TIMEOUT value, which the library has deprecated. */
private const val READ_TIMED_OUT = -3

private suspend fun readProducts(context: Context): PlayRead = withContext(Dispatchers.Main.immediate) {
  val client = BillingClient.newBuilder(context)
    .setListener { _, _ -> /* read only */ }
    .enableAutoServiceReconnection()
    .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
    .build()
  try {
    withTimeoutOrNull(6_000) {
      suspendCancellableCoroutine<PlayRead> { continuation ->
        val finished = AtomicBoolean()
        val started = AtomicBoolean()
        fun finish(answer: PlayRead) {
          if (finished.compareAndSet(false, true)) continuation.resume(answer)
        }
        continuation.invokeOnCancellation { finished.set(true) }
        client.startConnection(object : BillingClientStateListener {
          override fun onBillingServiceDisconnected() =
            finish(PlayRead.failure(BillingClient.BillingResponseCode.SERVICE_DISCONNECTED))

          override fun onBillingSetupFinished(result: BillingResult) {
            if (finished.get() || !started.compareAndSet(false, true)) return
            if (result.responseCode != BillingClient.BillingResponseCode.OK)
              return finish(PlayRead.failure(result.responseCode))
            try {
              val request = QueryProductDetailsParams.newBuilder().setProductList(plans.keys.map {
                QueryProductDetailsParams.Product.newBuilder().setProductId(it)
                  .setProductType(BillingClient.ProductType.SUBS).build()
              }).build()
              client.queryProductDetailsAsync(request) { answer, details ->
                finish(if (answer.responseCode == BillingClient.BillingResponseCode.OK)
                  PlayRead.success(details.productDetailsList) else PlayRead.failure(answer.responseCode))
              }
            } catch (_: Exception) {
              finish(PlayRead.failure(null))
            }
          }
        })
      }
    } ?: PlayRead.failure(READ_TIMED_OUT)
  } catch (cancel: CancellationException) {
    throw cancel
  } catch (_: Exception) {
    PlayRead.failure(null)
  } finally {
    runCatching { client.endConnection() }
  }
}
