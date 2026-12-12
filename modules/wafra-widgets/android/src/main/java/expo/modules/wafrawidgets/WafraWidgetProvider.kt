package expo.modules.wafrawidgets

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.os.Bundle

/** Each launcher component renders the same snapshot through [WafraWidgets]. */
abstract class WafraWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    WafraWidgets.refreshAll(context)
  }

  /** Resized: re-render so the layout follows the new height. */
  override fun onAppWidgetOptionsChanged(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetId: Int,
    newOptions: Bundle?,
  ) {
    WafraWidgets.refreshAll(context)
  }

  override fun onReceive(context: Context, intent: Intent) {
    if (WafraWidgets.isRefreshAction(intent.action)) {
      WafraWidgets.refreshAll(context)
    } else {
      super.onReceive(context, intent)
    }
  }
}

// The launcher identifies pinned widgets by these manifest class names.
class TodayWidgetProvider : WafraWidgetProvider()
class UpcomingWidgetProvider : WafraWidgetProvider()
class SpendingWidgetProvider : WafraWidgetProvider()
