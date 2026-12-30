package expo.modules.wafrawidgets

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.os.Bundle

/** "Spending this month" widget (4x2). Rendering lives in [WafraWidgets]. */
class SpendingWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    WafraWidgets.refreshAll(context, goAsync())
  }

  /** Resized: re-render so the layout follows the new height. */
  override fun onAppWidgetOptionsChanged(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetId: Int,
    newOptions: Bundle?,
  ) {
    WafraWidgets.refreshAll(context, goAsync())
  }

  override fun onReceive(context: Context, intent: Intent) {
    if (WafraWidgets.isRefreshAction(intent.action)) {
      WafraWidgets.refreshAll(context, goAsync())
    } else {
      super.onReceive(context, intent)
    }
  }
}
