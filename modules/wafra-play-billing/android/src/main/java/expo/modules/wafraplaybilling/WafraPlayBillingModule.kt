package expo.modules.wafraplaybilling

import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlin.coroutines.resume

class WafraPlayBillingModule : Module() {
  // A React Native Modal (the Pro sheet) takes focus from its host window.
  // The activity's resumed session is the reliable foreground boundary.
  private var foregroundSession: Any? = null
  private val catalog by lazy {
    PlayCatalog(
      context = { appContext.reactContext?.applicationContext },
      session = {
        val activity = appContext.currentActivity
        if (activity == null || activity.isFinishing || activity.isDestroyed) null else foregroundSession
      }
    )
  }

  private fun newQueries(recoverAcknowledgements: Boolean) =
    SubscriptionQuery(AndroidSubscriptionClient.MainScheduler()) {
      val context = appContext.reactContext?.applicationContext ?: throw IllegalStateException()
      AndroidSubscriptionClient(context, recoverAcknowledgements)
    }

  private val queries by lazy { newQueries(false) }
  private val acknowledgements by lazy { newQueries(true) }

  private suspend fun query(queue: SubscriptionQuery): Map<String, Any?> =
    withContext(Dispatchers.Main.immediate) {
      suspendCancellableCoroutine { continuation ->
        val ticket = queue.query { result ->
          if (continuation.isActive) continuation.resume(result.toMap())
        }
        continuation.invokeOnCancellation { queue.cancel(ticket) }
      }
    }

  override fun definition() = ModuleDefinition {
    Name("WafraPlayBilling")
    OnActivityEntersForeground { foregroundSession = Any() }
    OnActivityEntersBackground { foregroundSession = null }
    AsyncFunction("queryProPrices") Coroutine { -> catalog.prices() }
    AsyncFunction("purchaseQuotedPro") Coroutine { quote: Map<String, String> ->
      withContext(Dispatchers.Main.immediate) { catalog.purchase(quote) }
    }
    AsyncFunction("querySubscriptions") Coroutine { -> query(queries) }
    // JS must grant and durably save the queried Pro entitlement before invoking this.
    // Purchase tokens are queried and acknowledged entirely on the native side.
    AsyncFunction("acknowledgeSubscriptions") Coroutine { -> query(acknowledgements) }
    OnDestroy { catalog.destroy(); queries.destroy(); acknowledgements.destroy() }
  }
}
