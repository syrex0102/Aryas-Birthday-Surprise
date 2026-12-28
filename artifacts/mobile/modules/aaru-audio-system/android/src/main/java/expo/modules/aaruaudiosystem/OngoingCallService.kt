package expo.modules.aaruaudiosystem

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

/**
 * Foreground service keeping ongoing WebRTC voice/video calls resilient across
 * multi-hour Android backgrounding and screen-off Doze intervals.
 *
 * Strictly obeys Android 14+ foreground-service type rules:
 *  - Always uses MICROPHONE type for active calls.
 *  - Only includes CAMERA type when requested by an active video call with granted permission.
 *  - Automatically renews a bounded 30-minute partial wake lock every 15 minutes until stopped.
 */
class OngoingCallService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private var wakeLock: PowerManager.WakeLock? = null
  private var currentCallType = "voice"
  private var currentIncludeCamera = false
  private var active = false

  private val wakeRenewRunnable = object : Runnable {
    override fun run() {
      if (!active) return
      acquireOrRenewWakeLock()
      handler.postDelayed(this, WAKE_RENEW_INTERVAL_MS)
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      stopSelfSafely()
      return START_NOT_STICKY
    }

    currentCallType = intent?.getStringExtra(EXTRA_CALL_TYPE) ?: "voice"
    currentIncludeCamera = intent?.getBooleanExtra(EXTRA_INCLUDE_CAMERA, false) ?: false
    active = true

    ensureChannel(this)
    val notification = buildNotification(this, currentCallType)
    val fgsStarted = startForegroundTyped(notification, currentIncludeCamera)
    if (!fgsStarted) {
      stopSelfSafely()
      return START_NOT_STICKY
    }

    handler.removeCallbacks(wakeRenewRunnable)
    acquireOrRenewWakeLock()
    handler.postDelayed(wakeRenewRunnable, WAKE_RENEW_INTERVAL_MS)
    return START_STICKY
  }

  override fun onDestroy() {
    active = false
    handler.removeCallbacks(wakeRenewRunnable)
    releaseWakeLock()
    super.onDestroy()
  }

  private fun stopSelfSafely() {
    active = false
    handler.removeCallbacks(wakeRenewRunnable)
    releaseWakeLock()
    try {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } catch (_: Exception) {
      // Ignore stopForeground error on shutdown
    }
    stopSelf()
  }

  private fun startForegroundTyped(notification: Notification, includeCamera: Boolean): Boolean {
    return try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        val hasCameraPerm = ContextCompat.checkSelfPermission(
          this,
          Manifest.permission.CAMERA,
        ) == PackageManager.PERMISSION_GRANTED
        val serviceType = if (includeCamera && currentCallType == "video" && hasCameraPerm) {
          ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
        } else {
          ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        }
        try {
          startForeground(NOTIFICATION_ID, notification, serviceType)
        } catch (_: SecurityException) {
          // If camera FGS was rejected in background, cleanly fall back to microphone-only
          startForeground(
            NOTIFICATION_ID,
            notification,
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE,
          )
        }
      } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        val hasCameraPerm = ContextCompat.checkSelfPermission(
          this,
          Manifest.permission.CAMERA,
        ) == PackageManager.PERMISSION_GRANTED
        val serviceType = if (includeCamera && currentCallType == "video" && hasCameraPerm) {
          ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
        } else {
          ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        }
        startForeground(NOTIFICATION_ID, notification, serviceType)
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun acquireOrRenewWakeLock() {
    try {
      val lock = wakeLock ?: run {
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
        pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, WAKE_LOCK_TAG).apply {
          setReferenceCounted(false)
        }.also { wakeLock = it }
      }
      lock.acquire(WAKE_LOCK_LEASE_MS)
    } catch (_: Exception) {
      // Optional on restricted profiles
    }
  }

  private fun releaseWakeLock() {
    try {
      wakeLock?.let { lock ->
        if (lock.isHeld) lock.release()
      }
    } catch (_: Exception) {
      // Ignore release errors
    } finally {
      wakeLock = null
    }
  }

  companion object {
    private const val CHANNEL_ID = "ongoing_call_session"
    private const val NOTIFICATION_ID = 73041
    private const val WAKE_LOCK_TAG = "AryasBirthday::OngoingCallWakeLock"
    private const val WAKE_LOCK_LEASE_MS = 30L * 60L * 1000L
    private const val WAKE_RENEW_INTERVAL_MS = 15L * 60L * 1000L
    private const val ACTION_START = "expo.modules.aaruaudiosystem.ACTION_START_ONGOING_CALL"
    private const val ACTION_STOP = "expo.modules.aaruaudiosystem.ACTION_STOP_ONGOING_CALL"
    private const val EXTRA_CALL_TYPE = "callType"
    private const val EXTRA_CALL_ID = "callId"
    private const val EXTRA_INCLUDE_CAMERA = "includeCamera"

    fun start(context: Context, callType: String, callId: String, includeCamera: Boolean): Boolean {
      val appCtx = context.applicationContext
      val hasMic = ContextCompat.checkSelfPermission(
        appCtx,
        Manifest.permission.RECORD_AUDIO,
      ) == PackageManager.PERMISSION_GRANTED
      if (!hasMic) return false

      return try {
        val intent = Intent(appCtx, OngoingCallService::class.java).apply {
          action = ACTION_START
          putExtra(EXTRA_CALL_TYPE, callType)
          putExtra(EXTRA_CALL_ID, callId)
          putExtra(EXTRA_INCLUDE_CAMERA, includeCamera)
        }
        ContextCompat.startForegroundService(appCtx, intent)
        true
      } catch (_: Exception) {
        false
      }
    }

    fun stop(context: Context) {
      val appCtx = context.applicationContext
      try {
        appCtx.stopService(Intent(appCtx, OngoingCallService::class.java))
      } catch (_: Exception) {
        // Ignore service stop error
      }
    }

    private fun ensureChannel(context: Context) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        ?: return
      if (manager.getNotificationChannel(CHANNEL_ID) != null) return
      val ch = NotificationChannel(
        CHANNEL_ID,
        "Active Call",
        NotificationManager.IMPORTANCE_LOW,
      ).apply {
        description = "Keeps ongoing private voice and video calls connected cleanly."
        setShowBadge(false)
        setSound(null, null)
      }
      manager.createNotificationChannel(ch)
    }

    private fun buildNotification(context: Context, callType: String): Notification {
      val pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      val openPending = context.packageManager.getLaunchIntentForPackage(context.packageName)?.let { base ->
        Intent(base).apply {
          addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
      }?.let { PendingIntent.getActivity(context, 73042, it, pendingFlags) }

      val appIcon = context.applicationInfo.icon
      val smallIcon = if (appIcon != 0) appIcon else android.R.drawable.ic_menu_call
      val subtitle = if (callType == "video") "Private video call active" else "Private voice call active"

      val builder = NotificationCompat.Builder(context, CHANNEL_ID)
        .setSmallIcon(smallIcon)
        .setContentTitle("Ongoing call")
        .setContentText(subtitle)
        .setCategory(NotificationCompat.CATEGORY_CALL)
        .setPriority(NotificationCompat.PRIORITY_LOW)
        .setOngoing(true)
        .setAutoCancel(false)
        .setUsesChronometer(true)
        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
        .setSilent(true)

      if (openPending != null) {
        builder.setContentIntent(openPending)
      }
      return builder.build()
    }
  }
}
