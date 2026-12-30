package com.peoplehub.widgetpunch

import android.content.Context
import android.content.Intent
import android.util.Log
import android.widget.Toast
import com.facebook.react.HeadlessJsTaskService

/**
 * Starts the background punch when the attendance widget's button is tapped. Called from AttendanceWidgetProvider
 * (written by plugins/with-widget-punch.js), because expo-widgets only reports taps to JS that is already running.
 */
object WidgetPunch {
  private const val TAG = "WidgetPunch"
  private const val ACTION_INTERACTION = "expo.modules.widgets.ACTION_WIDGET_INTERACTION"
  private const val EXTRA_TARGET = "expo.modules.widgets.extra.TARGET"

  /** punch:<check-in|check-out>:<one-time key>, set in src/lib/widget-state.ts. */
  private val TARGET = Regex("^punch:(check-in|check-out):([0-9a-fA-F-]{36})$")

  /**
   * False when a punch was asked for and couldn't start, so the widget must not switch to "Checking in".
   * The receiver is exported, so the key is what proves the tap; the JS task checks it before doing anything.
   */
  fun onReceive(context: Context, intent: Intent): Boolean {
    if (intent.action != ACTION_INTERACTION) return true
    val match = TARGET.find(intent.getStringExtra(EXTRA_TARGET).orEmpty()) ?: return true
    val (action, key) = match.destructured

    return try {
      context.startForegroundService(
        Intent(context, WidgetPunchService::class.java)
          .putExtra(WidgetPunchService.EXTRA_ACTION, action)
          .putExtra(WidgetPunchService.EXTRA_KEY, key)
          .putExtra(WidgetPunchService.EXTRA_TAPPED_AT, System.currentTimeMillis())
      )
      // The phone may go back to sleep between this broadcast and the service starting.
      HeadlessJsTaskService.acquireWakeLockNow(context)
      true
    } catch (error: IllegalStateException) {
      // ForegroundServiceStartNotAllowedException: the system refused a start from the background.
      Log.w(TAG, "Could not start the punch service", error)
      Toast.makeText(context, R.string.widget_punch_open_app, Toast.LENGTH_LONG).show()
      false
    }
  }
}
