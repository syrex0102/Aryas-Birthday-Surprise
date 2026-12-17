package expo.modules.aaruaudiosystem

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.NotificationCompat
import androidx.core.app.Person

/**
 * Native incoming-call ring for Android.
 *
 * Plays a looping original chime (bundled res/raw) plus looping vibration, keeps
 * the CPU awake with a bounded wake lock, and posts a high-priority incoming
 * call notification (CallStyle on Android 12+) with a full-screen intent so
 * the call screen can appear over the lock screen when Android allows it.
 *
 * stop() is idempotent and must be called on accept, decline, cancel, timeout
 * or unmount so no ring or vibration continues after the call ends.
 */
object IncomingCallNotifier {
  private const val CHANNEL_ID = "incoming_calls_ring"
  private const val NOTIFICATION_ID = 73021
  private const val WAKE_LOCK_TAG = "AryasBirthday::IncomingCallWakeLock"
  private val VIBRATION_PATTERN = longArrayOf(0, 700, 900, 700, 900)

  private var mediaPlayer: MediaPlayer? = null
  private var vibrator: Vibrator? = null
  private var wakeLock: PowerManager.WakeLock? = null

  @Synchronized
  fun start(
    context: Context,
    callerName: String,
    callType: String,
    callId: String,
    ringtoneRef: String? = null,
    vibrate: Boolean = true,
  ): Boolean {
    val appContext = context.applicationContext
    stopInternal(appContext)

    val safeName = callerName.trim().ifBlank { "Your partner" }
    val isVideo = callType == "video"

    var startedAny = startWakeLock(appContext)
    if (vibrate && startVibration(appContext)) startedAny = true
    if (startRingtone(appContext, ringtoneRef)) startedAny = true
    showNotification(appContext, safeName, isVideo, callId)
    return startedAny
  }

  @Synchronized
  fun stop(context: Context) {
    stopInternal(context.applicationContext)
  }

  private fun resolveRawUri(context: Context, rawName: String?): Uri? {
    if (rawName.isNullOrBlank()) return null
    return try {
      val rawId = context.resources.getIdentifier(rawName, "raw", context.packageName)
      if (rawId != 0) Uri.parse("android.resource://${context.packageName}/$rawId") else null
    } catch (_: Exception) {
      null
    }
  }

  private fun startRingtone(context: Context, ringtoneRef: String?): Boolean {
    val attrs = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()

    val candidates = mutableListOf<Uri>()
    val ref = ringtoneRef?.trim().orEmpty()
    // Selected tone first: "raw:<resource name>" or a file:/content: URI for
    // an imported custom ringtone.
    when {
      ref.startsWith("raw:") -> {
        resolveRawUri(context, ref.removePrefix("raw:"))?.let { candidates.add(it) }
      }
      ref.startsWith("file:") || ref.startsWith("content:") || ref.startsWith("android.resource:") -> {
        try {
          candidates.add(Uri.parse(ref))
        } catch (_: Exception) {
          // Ignore malformed URI and use the bundled fallback below.
        }
      }
    }
    // Always keep the bundled chime and device ringtone as fallbacks.
    resolveRawUri(context, "ringtone_gentle_chime")?.let { candidates.add(it) }
    try {
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)?.let { candidates.add(it) }
    } catch (_: Exception) {
      // No default ringtone on this device.
    }

    for (uri in candidates) {
      val player = MediaPlayer()
      try {
        player.setAudioAttributes(attrs)
        player.setDataSource(context, uri)
        player.isLooping = true
        player.prepare()
        player.start()
        mediaPlayer = player
        return true
      } catch (_: Exception) {
        try {
          player.release()
        } catch (_: Exception) {
          // Ignore partial player cleanup.
        }
      }
    }
    return false
  }

  private fun startVibration(context: Context): Boolean {
    return try {
      val vib: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val manager = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
        manager?.defaultVibrator
      } else {
        @Suppress("DEPRECATION")
        context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
      }
      if (vib == null || !vib.hasVibrator()) return false
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        vib.vibrate(VibrationEffect.createWaveform(VIBRATION_PATTERN, 0))
      } else {
        @Suppress("DEPRECATION")
        vib.vibrate(VIBRATION_PATTERN, 0)
      }
      vibrator = vib
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun startWakeLock(context: Context): Boolean {
    return try {
      val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return false
      val lock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, WAKE_LOCK_TAG).apply {
        setReferenceCounted(false)
      }
      // Bounded lease so a crash cannot drain the battery.
      lock.acquire(10L * 60L * 1000L)
      wakeLock = lock
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun showNotification(
    context: Context,
    callerName: String,
    isVideo: Boolean,
    callId: String,
  ) {
    try {
      val manager =
        context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        if (manager.getNotificationChannel(CHANNEL_ID) == null) {
          val channel = NotificationChannel(
            CHANNEL_ID,
            "Incoming calls",
            NotificationManager.IMPORTANCE_HIGH,
          ).apply {
            description = "Full-screen ringing alerts for incoming private calls"
            // The native ringtone and vibration loop instead of the channel.
            setSound(null, null)
            enableVibration(false)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            setShowBadge(false)
          }
          manager.createNotificationChannel(channel)
        }
      }

      val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
        addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        putExtra("incomingCallId", callId)
        putExtra("incomingCallAction", "open")
      }
      val pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      val contentIntent = launchIntent?.let {
        PendingIntent.getActivity(context, 7302, it, pendingFlags)
      }

      val appIcon = context.applicationInfo.icon
      val smallIcon = if (appIcon != 0) appIcon else android.R.drawable.ic_menu_call
      val title = if (isVideo) "Incoming video call" else "Incoming voice call"

      val builder = NotificationCompat.Builder(context, CHANNEL_ID)
        .setSmallIcon(smallIcon)
        .setContentTitle(title)
        .setContentText(callerName)
        .setCategory(NotificationCompat.CATEGORY_CALL)
        .setPriority(NotificationCompat.PRIORITY_MAX)
        .setOngoing(true)
        .setAutoCancel(false)
        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
        .setSilent(true)
        .setContentIntent(contentIntent)

      if (contentIntent != null) {
        builder.setFullScreenIntent(contentIntent, true)
      }

      // CallStyle is not available in the bundled androidx.core version.
      // Keep the full-screen intent notification instead.

      manager.notify(NOTIFICATION_ID, builder.build())
    } catch (_: Exception) {
      // Notification permission denial or OEM restriction must never crash the ring.
    }
  }

  private fun stopInternal(context: Context) {
    try {
      mediaPlayer?.let { player ->
        try {
          if (player.isPlaying) player.stop()
        } catch (_: Exception) {
          // Ignore stop errors on an already released player.
        }
        player.release()
      }
    } catch (_: Exception) {
      // Ignore player release errors.
    }
    mediaPlayer = null

    try {
      vibrator?.cancel()
    } catch (_: Exception) {
      // Ignore vibration cancel errors.
    }
    vibrator = null

    try {
      wakeLock?.let { lock ->
        if (lock.isHeld) lock.release()
      }
    } catch (_: Exception) {
      // Ignore wake lock release errors.
    }
    wakeLock = null

    try {
      val manager =
        context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
      manager?.cancel(NOTIFICATION_ID)
    } catch (_: Exception) {
      // Ignore notification cancel errors.
    }
  }
}
