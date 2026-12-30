package com.peoplehub.widgetpunch

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.util.Log
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/**
 * Runs the JS task "WidgetPunch" (src/lib/widget-punch.ts) without opening the app. It is a location foreground
 * service: Android gives those the while-in-use location when they start from a tap on the app's widget, so
 * ACCESS_BACKGROUND_LOCATION isn't needed.
 */
class WidgetPunchService : HeadlessJsTaskService() {
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val action = intent?.getStringExtra(EXTRA_ACTION)
    val located = enterForeground(action)
    intent?.putExtra(EXTRA_LOCATED, located)
    super.onStartCommand(intent, flags, startId)
    // Never replayed after a kill: a punch the user has stopped waiting for must not appear later.
    return START_NOT_STICKY
  }

  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig? {
    val action = intent?.getStringExtra(EXTRA_ACTION) ?: return null
    val key = intent.getStringExtra(EXTRA_KEY) ?: return null
    val data = Arguments.createMap().apply {
      putString("action", action)
      putString("key", key)
      putDouble("tappedAt", intent.getLongExtra(EXTRA_TAPPED_AT, System.currentTimeMillis()).toDouble())
      putBoolean("canLocate", intent.getBooleanExtra(EXTRA_LOCATED, false))
    }
    return HeadlessJsTaskConfig(TASK_NAME, data, TASK_TIMEOUT_MS, true)
  }

  /** Only shortService has a time limit (3 minutes); past it Android would crash the app. */
  override fun onTimeout(startId: Int) = stopSelf()

  /**
   * True when location is available to the service. Every start must reach startForeground() or Android kills the
   * app, so when the location type is refused (permission taken away since the widget was drawn) it runs as a
   * shortService, which needs no permission, and the JS task asks the user to open the app.
   */
  private fun enterForeground(action: String?): Boolean {
    val notification = notification(action)
    return try {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
      true
    } catch (error: SecurityException) {
      Log.w("WidgetPunch", "Location foreground service refused", error)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE)
      }
      false
    }
  }

  private fun notification(action: String?): Notification {
    getSystemService(NotificationManager::class.java).createNotificationChannel(
      NotificationChannel(CHANNEL_ID, getString(R.string.widget_punch_channel), NotificationManager.IMPORTANCE_LOW)
    )
    val title = if (action == "check-out") R.string.widget_punch_checking_out else R.string.widget_punch_checking_in
    return Notification.Builder(this, CHANNEL_ID)
      .setSmallIcon(R.drawable.widget_punch_notification)
      .setContentTitle(getString(title))
      .setOngoing(true)
      .build()
  }

  companion object {
    const val EXTRA_ACTION = "action"
    const val EXTRA_KEY = "key"
    const val EXTRA_TAPPED_AT = "tappedAt"
    private const val EXTRA_LOCATED = "located"
    private const val TASK_NAME = "WidgetPunch"
    private const val TASK_TIMEOUT_MS = 90_000L
    private const val CHANNEL_ID = "widget_punch"
    private const val NOTIFICATION_ID = 4801
  }
}
