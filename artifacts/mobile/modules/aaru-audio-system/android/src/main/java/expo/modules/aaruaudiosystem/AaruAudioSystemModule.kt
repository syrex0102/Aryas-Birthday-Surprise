package expo.modules.aaruaudiosystem

import android.app.Activity
import android.app.PictureInPictureParams
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.audiofx.Equalizer
import android.media.MediaMetadataRetriever
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.os.PowerManager
import android.provider.OpenableColumns
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.Rational
import androidx.core.app.OnPictureInPictureModeChangedProvider
import androidx.core.app.PictureInPictureModeChangedInfo
import androidx.core.content.ContextCompat
import androidx.core.util.Consumer
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream
import java.lang.ref.WeakReference
import java.nio.ByteOrder
import java.util.concurrent.Executor
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

class AaruAudioSystemModule : Module() {
  private val mainHandler = Handler(Looper.getMainLooper())
  private val mainExecutor = Executor { command -> mainHandler.post(command) }
  private val ioExecutor = Executors.newCachedThreadPool()

  private var audioManager: AudioManager? = null
  private var playbackWakeLock: PowerManager.WakeLock? = null
  private var noisyReceiverRegistered = false
  private var lockScreenTransportRegistered = false
  private var modeListenerRegistered = false
  private var pendingPickPromise: Promise? = null
  private var pendingTrackId: String? = null
  private var pendingCallAction: String? = null
  private var pendingCallId: String? = null

  @Volatile private var autoEnterCallPip = false
  @Volatile private var pipAspectW = 9
  @Volatile private var pipAspectH = 16
  @Volatile private var lastKnownPipState = false
  private var pipListenerActivityRef: WeakReference<Activity>? = null
  private var pipListener: Consumer<PictureInPictureModeChangedInfo>? = null
  private var liveSpeechRecognizer: SpeechRecognizer? = null
  private var fileSpeechRecognizer: SpeechRecognizer? = null
  private var connectivityManager: ConnectivityManager? = null
  private var networkCallback: ConnectivityManager.NetworkCallback? = null
  @Volatile private var lastNetworkRouteSignature: String? = null

  private val becomingNoisyReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
      if (intent?.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY) {
        sendEvent("onAudioBecomingNoisy", mapOf("reason" to "headphone_disconnect"))
      }
    }
  }

  private val lockScreenTransportReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
      val cmd = intent?.getStringExtra("command") ?: return
      if (cmd == "next" || cmd == "previous" || cmd == "stop") {
        sendEvent("onLockScreenTrackCommand", mapOf("action" to cmd))
      }
    }
  }

  private val modeChangedListener: AudioManager.OnModeChangedListener? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      AudioManager.OnModeChangedListener { mode ->
        val callActive = mode == AudioManager.MODE_IN_CALL ||
          mode == AudioManager.MODE_RINGTONE ||
          mode == AudioManager.MODE_IN_COMMUNICATION ||
          mode == AudioManager.MODE_CALL_SCREENING
        sendEvent(
          "onAudioInterruption",
          mapOf(
            "reason" to "call",
            "active" to callActive,
            "mode" to mode,
          ),
        )
      }
    } else {
      null
    }

  override fun definition() = ModuleDefinition {
    Name("AaruAudioSystem")

    Events(
      "onAudioBecomingNoisy",
      "onAudioInterruption",
      "onLockScreenTrackCommand",
      "onPipModeChanged",
      "onNetworkRouteChanged",
      "onRemoteRangeRequest",
      "onSpeechDictationResult",
      "onSpeechDictationError",
      "onSpeechDictationEnd",
    )

    AsyncFunction("isPipSupported") {
      hasPipSupport()
    }

    AsyncFunction("setScreenOrientation") { mode: String ->
      val activity = appContext.currentActivity ?: return@AsyncFunction false
      activity.requestedOrientation = when (mode.lowercase()) {
        "landscape" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        "portrait" -> ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        else -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
      }
      true
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setAutoEnterCallPip") { enabled: Boolean, isVideo: Boolean ->
      autoEnterCallPip = enabled
      pipAspectW = if (isVideo) 9 else 3
      pipAspectH = if (isVideo) 16 else 4
      val activity = appContext.currentActivity
      attachPipListenerIfNeeded(activity)
      if (enabled && activity != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && hasPipSupport()) {
        try {
          activity.setPictureInPictureParams(buildPipParams(autoEnter = true, pipAspectW, pipAspectH))
        } catch (_: Exception) {
          // Ignore OEM PiP param quirks
        }
      } else if (!enabled && activity != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && hasPipSupport()) {
        try {
          activity.setPictureInPictureParams(buildPipParams(autoEnter = false, 9, 16))
        } catch (_: Exception) {
        }
      }
      true
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("enterCallPipMode") { aspectW: Int, aspectH: Int ->
      val activity = appContext.currentActivity
      if (!hasPipSupport() || activity == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
        return@AsyncFunction mapOf("supported" to false, "entered" to false)
      }
      attachPipListenerIfNeeded(activity)
      if (activity.isInPictureInPictureMode) {
        return@AsyncFunction mapOf("supported" to true, "entered" to true)
      }
      val safeW = max(1, aspectW)
      val safeH = max(1, aspectH)
      val entered = try {
        activity.enterPictureInPictureMode(buildPipParams(autoEnter = autoEnterCallPip, safeW, safeH))
      } catch (_: Exception) {
        false
      }
      mapOf("supported" to true, "entered" to entered)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("getSpeechRecognitionCapabilities") {
      val context = appContext.reactContext
      if (context == null) {
        mapOf(
          "liveAvailable" to false,
          "onDeviceAvailable" to false,
          "fileTranscriptionSupported" to false,
        )
      } else {
        val live = SpeechRecognizer.isRecognitionAvailable(context)
        val onDevice = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
          SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
        mapOf(
          "liveAvailable" to live,
          "onDeviceAvailable" to onDevice,
          "fileTranscriptionSupported" to (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && onDevice),
        )
      }
    }

    AsyncFunction("startVoiceDictation") { localeTag: String ->
      val context = appContext.reactContext ?: return@AsyncFunction mapOf(
        "started" to false,
        "error" to "Android context unavailable.",
      )
      stopLiveRecognizer()
      val recognizer = createPreferredRecognizer(context)
      if (recognizer == null) {
        return@AsyncFunction mapOf(
          "started" to false,
          "error" to "No Android speech recognition service is installed on this phone.",
        )
      }
      liveSpeechRecognizer = recognizer
      recognizer.setRecognitionListener(object : RecognitionListener {
        override fun onReadyForSpeech(params: Bundle?) {}
        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(rmsdB: Float) {}
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() {
          sendEvent("onSpeechDictationEnd", emptyMap())
        }
        override fun onError(error: Int) {
          sendEvent(
            "onSpeechDictationError",
            mapOf("code" to error, "message" to mapSpeechErrorMessage(error)),
          )
        }
        override fun onResults(results: Bundle?) {
          val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
          sendEvent("onSpeechDictationResult", mapOf("text" to text, "isFinal" to true))
        }
        override fun onPartialResults(partialResults: Bundle?) {
          val text = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
          if (text.isNotEmpty()) {
            sendEvent("onSpeechDictationResult", mapOf("text" to text, "isFinal" to false))
          }
        }
        override fun onEvent(eventType: Int, params: Bundle?) {}
      })
      val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
        if (localeTag.isNotBlank()) {
          putExtra(RecognizerIntent.EXTRA_LANGUAGE, localeTag)
        }
      }
      recognizer.startListening(intent)
      mapOf("started" to true)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stopVoiceDictation") {
      try {
        liveSpeechRecognizer?.stopListening()
      } catch (_: Exception) {
      }
      true
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("transcribeAudioFileOnDevice") { fileUri: String, localeTag: String, promise: Promise ->
      val context = appContext.reactContext
      if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
        !SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
      ) {
        promise.resolve(
          mapOf(
            "ok" to false,
            "supported" to false,
            "reason" to "On-device audio-file transcription requires Android 13+ with Android's free Offline Speech pack downloaded in System Settings.",
          ),
        )
        return@AsyncFunction
      }

      stopFileRecognizer()
      val recognizer = try {
        SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
      } catch (_: Exception) {
        null
      }
      if (recognizer == null) {
        promise.resolve(
          mapOf(
            "ok" to false,
            "supported" to false,
            "reason" to "Could not initialize Android on-device SpeechRecognizer.",
          ),
        )
        return@AsyncFunction
      }
      fileSpeechRecognizer = recognizer

      val pipe = try {
        ParcelFileDescriptor.createPipe()
      } catch (err: Exception) {
        recognizer.destroy()
        fileSpeechRecognizer = null
        promise.resolve(mapOf("ok" to false, "supported" to true, "reason" to (err.message ?: "Pipe creation failed.")))
        return@AsyncFunction
      }
      val readFd = pipe[0]
      val writeFd = pipe[1]
      var settled = false

      val finishOnce: (Map<String, Any?>) -> Unit = { payload ->
        mainHandler.post {
          if (!settled) {
            settled = true
            try { readFd.close() } catch (_: Exception) {}
            try { writeFd.close() } catch (_: Exception) {}
            stopFileRecognizer()
            promise.resolve(payload)
          }
        }
      }

      mainHandler.postDelayed({
        finishOnce(mapOf("ok" to false, "supported" to true, "reason" to "On-device transcription timed out."))
      }, 28_000L)

      val latestPartial = StringBuilder()
      recognizer.setRecognitionListener(object : RecognitionListener {
        override fun onReadyForSpeech(params: Bundle?) {}
        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(rmsdB: Float) {}
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() {}
        override fun onError(error: Int) {
          val partial = latestPartial.toString().trim()
          if (partial.isNotEmpty()) {
            finishOnce(mapOf("ok" to true, "supported" to true, "transcript" to partial))
          } else {
            finishOnce(mapOf("ok" to false, "supported" to true, "reason" to mapSpeechErrorMessage(error)))
          }
        }
        override fun onResults(results: Bundle?) {
          val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty().trim()
          val chosen = if (text.isNotEmpty()) text else latestPartial.toString().trim()
          if (chosen.isNotEmpty()) {
            finishOnce(mapOf("ok" to true, "supported" to true, "transcript" to chosen))
          } else {
            finishOnce(mapOf("ok" to false, "supported" to true, "reason" to "No clear speech detected in this voice note."))
          }
        }
        override fun onPartialResults(partialResults: Bundle?) {
          val text = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty().trim()
          if (text.isNotEmpty()) {
            latestPartial.setLength(0)
            latestPartial.append(text)
          }
        }
        override fun onEvent(eventType: Int, params: Bundle?) {}
      })

      val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
        putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, readFd)
        putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
        putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
        putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, 16000)
        if (localeTag.isNotBlank()) {
          putExtra(RecognizerIntent.EXTRA_LANGUAGE, localeTag)
        }
      }
      recognizer.startListening(intent)

      ioExecutor.execute {
        try {
          ParcelFileDescriptor.AutoCloseOutputStream(writeFd).use { out ->
            AaruMediaTranslateSpeechHelper.decodeAudioUriToPcm16kMono(context, fileUri, out)
          }
        } catch (err: Exception) {
          finishOnce(
            mapOf(
              "ok" to false,
              "supported" to true,
              "reason" to (err.message ?: "Could not decode encrypted voice note audio."),
            ),
          )
        }
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("prepareOfflineTranslationPair") { sourceLang: String, targetLang: String, promise: Promise ->
      AaruMediaTranslateSpeechHelper.prepareLanguagePairOffline(sourceLang, targetLang) { ready, msg ->
        promise.resolve(mapOf("ready" to ready, "message" to msg))
      }
    }

    AsyncFunction("translateOnDevice") { text: String, sourceLang: String, targetLang: String, autoDownload: Boolean, promise: Promise ->
      AaruMediaTranslateSpeechHelper.translateTextOffline(
        text,
        sourceLang,
        targetLang,
        autoDownload,
      ) { ok, translated, error, needsDownload ->
        promise.resolve(
          mapOf(
            "ok" to ok,
            "translatedText" to translated,
            "error" to error,
            "needsModelDownload" to needsDownload,
            "offlineOnly" to true,
          ),
        )
      }
    }

    AsyncFunction("startSystemAudioMonitoring") {
      registerReceivers()
      mapOf(
        "becomingNoisySupported" to true,
        "callModeSupported" to (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S),
      )
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stopSystemAudioMonitoring") {
      unregisterReceivers()
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setPlaybackWakeLock") { active: Boolean ->
      updateWakeLock(active)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("clearLockScreenMusicSession") {
      updateWakeLock(false)
      val ctx = appContext.reactContext ?: return@AsyncFunction true
      try {
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? android.app.NotificationManager
        if (nm != null) {
          nm.cancel("expo_audio_channel".hashCode())
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            nm.activeNotifications
              ?.filter { it.notification?.channelId == "expo_audio_channel" }
              ?.forEach { nm.cancel(it.tag, it.id) }
          }
        }
      } catch (_: Exception) {
      }
      try {
        val stopIntent = Intent().apply {
          setClassName(ctx, "expo.modules.audio.service.AudioControlsService")
          action = "expo.modules.audio.action.STOP_TRACK"
        }
        try {
          ctx.startService(stopIntent)
        } catch (_: Exception) {
          ctx.stopService(stopIntent)
        }
      } catch (_: Exception) {
      }
      true
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("ensurePrivateAudioSandbox") {
      val sandboxDir = ensureSandboxDir()
      mapOf(
        "directoryUri" to Uri.fromFile(sandboxDir).toString(),
        "noMediaExists" to File(sandboxDir, ".nomedia").exists(),
      )
    }

    AsyncFunction("probeAudioFile") { fileUri: String ->
      probeUri(fileUri)
    }

    AsyncFunction("extractAudioWaveform") { fileUri: String, bins: Int, promise: Promise ->
      ioExecutor.execute {
        promise.resolve(extractWaveformBins(fileUri, bins))
      }
    }

    AsyncFunction("probeNativeEqualizerSupport") {
      var eq: Equalizer? = null
      try {
        eq = Equalizer(0, 0)
        val bands = eq.numberOfBands.toInt()
        val range = eq.bandLevelRange
        mapOf(
          "supported" to (bands > 0),
          "bandCount" to bands,
          "minMb" to (range.getOrNull(0)?.toInt() ?: -1500),
          "maxMb" to (range.getOrNull(1)?.toInt() ?: 1500),
          "reason" to "Native Android output-mix Equalizer available."
        )
      } catch (err: Exception) {
        mapOf(
          "supported" to false,
          "bandCount" to 0,
          "reason" to "Android system EQ requires per-player audioSessionId on this device (${err.javaClass.simpleName}). Volume normalization and playback rate remain active."
        )
      } finally {
        try {
          eq?.release()
        } catch (_: Exception) {
        }
      }
    }

    AsyncFunction("setCallAudioRoute") { route: String ->
      val context = appContext.reactContext ?: return@AsyncFunction mapOf("applied" to false, "route" to "earpiece")
      val manager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        ?: return@AsyncFunction mapOf("applied" to false, "route" to "earpiece")
      try {
        manager.mode = AudioManager.MODE_IN_COMMUNICATION
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          val devices = manager.availableCommunicationDevices
          val target = when (route) {
            "bluetooth" -> devices.firstOrNull {
              it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
                it.type == AudioDeviceInfo.TYPE_BLE_HEADSET
            }
            "speaker" -> devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
            else -> devices.firstOrNull {
              it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
                it.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
                it.type == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
            }
          }
          if (target != null) {
            manager.setCommunicationDevice(target)
          } else {
            @Suppress("DEPRECATION")
            manager.isSpeakerphoneOn = (route == "speaker")
          }
        } else {
          @Suppress("DEPRECATION")
          if (route == "bluetooth") {
            manager.startBluetoothSco()
            manager.isBluetoothScoOn = true
            manager.isSpeakerphoneOn = false
          } else {
            manager.isBluetoothScoOn = false
            manager.stopBluetoothSco()
            manager.isSpeakerphoneOn = (route == "speaker")
          }
        }
        mapOf("applied" to true, "route" to route)
      } catch (err: Exception) {
        mapOf("applied" to false, "route" to route, "error" to (err.message ?: "Audio routing failed"))
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("clearCallAudioRoute") {
      val context = appContext.reactContext ?: return@AsyncFunction true
      val manager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return@AsyncFunction false
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          manager.clearCommunicationDevice()
        } else {
          @Suppress("DEPRECATION")
          manager.isBluetoothScoOn = false
          @Suppress("DEPRECATION")
          manager.stopBluetoothSco()
          @Suppress("DEPRECATION")
          manager.isSpeakerphoneOn = false
        }
        manager.mode = AudioManager.MODE_NORMAL
        true
      } catch (_: Exception) {
        false
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("startIncomingCallRing") {
      callerName: String, callType: String, callId: String, ringtoneRef: String?, vibrate: Boolean ->
      val context = appContext.reactContext ?: return@AsyncFunction false
      IncomingCallNotifier.start(context, callerName, callType, callId, ringtoneRef, vibrate)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stopIncomingCallRing") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      IncomingCallNotifier.stop(context)
      true
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("startOngoingCallService") {
      callType: String, callId: String, includeCamera: Boolean ->
      val context = appContext.reactContext ?: return@AsyncFunction false
      OngoingCallService.start(context, callType, callId, includeCamera)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stopOngoingCallService") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      OngoingCallService.stop(context)
      true
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setCallActionAuth") {
      supabaseUrl: String, anonKey: String, accessToken: String, expiresAtMs: Double, vaultId: String, deviceId: String ->
      val context = appContext.reactContext ?: return@AsyncFunction false
      CallActionStore.saveAuth(
        context,
        supabaseUrl,
        anonKey,
        accessToken,
        expiresAtMs.toLong(),
        vaultId,
        deviceId,
      )
      true
    }

    AsyncFunction("clearCallActionAuth") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      CallActionStore.clearAuth(context)
      true
    }

    AsyncFunction("consumePendingCallAction") {
      if (pendingCallAction == null) {
        capturePendingCallAction(appContext.currentActivity?.intent)
      }
      val action = pendingCallAction
      val callId = pendingCallId ?: ""
      pendingCallAction = null
      pendingCallId = null
      if (action == "answer" || action == "decline" || action == "open") {
        mapOf("action" to action, "callId" to callId)
      } else {
        null
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("canUseFullScreenIntent") {
      if (Build.VERSION.SDK_INT >= 34) {
        val context = appContext.reactContext
        val manager = context?.getSystemService(Context.NOTIFICATION_SERVICE) as? android.app.NotificationManager
        manager?.canUseFullScreenIntent() ?: true
      } else {
        true
      }
    }

    AsyncFunction("openFullScreenIntentSettings") {
      if (Build.VERSION.SDK_INT >= 34) {
        val context = appContext.reactContext ?: return@AsyncFunction false
        try {
          val intent = Intent(android.provider.Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT)
            .setData(Uri.parse("package:${context.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          context.startActivity(intent)
          true
        } catch (_: Exception) {
          false
        }
      } else {
        true
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("startNetworkMonitoring") {
      startNetworkCallback()
    }

    AsyncFunction("stopNetworkMonitoring") {
      stopNetworkCallback()
      true
    }

    AsyncFunction("inspectMediaUri") { uriStr: String ->
      val context = appContext.reactContext ?: throw IllegalStateException("Context unavailable")
      MediaBridgeHelper.inspectMediaUri(context, uriStr)
    }

    AsyncFunction("takePersistableMediaPermission") { uriStr: String, writable: Boolean ->
      val context = appContext.reactContext ?: return@AsyncFunction false
      MediaBridgeHelper.takePersistablePermission(context, uriStr, writable)
    }

    AsyncFunction("hashMediaUriSha256") { uriStr: String ->
      val context = appContext.reactContext ?: throw IllegalStateException("Context unavailable")
      MediaBridgeHelper.hashUriSha256Streaming(context, uriStr)
    }

    AsyncFunction("readMediaChunkBase64") { uriStr: String, offset: Double, length: Int ->
      val context = appContext.reactContext ?: throw IllegalStateException("Context unavailable")
      MediaBridgeHelper.readUriChunkBase64(context, uriStr, offset.toLong(), length)
    }

    AsyncFunction("writeStagingMediaChunk") { transferId: String, offset: Double, base64Data: String, expectedChunkSha256: String? ->
      val context = appContext.reactContext ?: throw IllegalStateException("Context unavailable")
      MediaBridgeHelper.writeTempChunk(context, transferId, offset.toLong(), base64Data, expectedChunkSha256)
    }

    AsyncFunction("finalizeStagingMedia") { transferId: String, targetTreeUri: String?, privateSubfolder: String?, fileName: String, mimeType: String, expectedSha256: String, expectedSize: Double, collisionMode: String ->
      val context = appContext.reactContext ?: throw IllegalStateException("Context unavailable")
      MediaBridgeHelper.finalizeTempToDestination(
        context,
        transferId,
        targetTreeUri,
        privateSubfolder,
        fileName,
        mimeType,
        expectedSha256,
        expectedSize.toLong(),
        collisionMode,
      )
    }

    AsyncFunction("cleanupMediaStaging") { transferId: String? ->
      val context = appContext.reactContext ?: return@AsyncFunction mapOf("removedCount" to 0, "freedBytes" to 0.0)
      MediaBridgeHelper.cleanupStaging(context, transferId)
    }

    AsyncFunction("getStorageOverview") { treeUriStr: String? ->
      val context = appContext.reactContext ?: throw IllegalStateException("Context unavailable")
      MediaBridgeHelper.getStorageOverview(context, treeUriStr)
    }

    AsyncFunction("getLocalWifiIpAddress") {
      val context = appContext.reactContext ?: return@AsyncFunction null
      MediaBridgeHelper.getLocalWifiIpAddress(context)
    }

    AsyncFunction("startLanTransferServer") { keyBase64: String, transferId: String ->
      val context = appContext.reactContext ?: throw IllegalStateException("Context unavailable")
      MediaBridgeHelper.startLanServer(context, keyBase64, transferId)
    }

    AsyncFunction("stopLanTransferServer") {
      MediaBridgeHelper.stopLanServer()
    }

    AsyncFunction("probeLanTransferEndpoint") { host: String, port: Int, keyBase64: String, transferId: String ->
      MediaBridgeHelper.probeLanEndpoint(host, port, keyBase64, transferId)
    }

    AsyncFunction("sendMediaChunkOverLan") { host: String, port: Int, keyBase64: String, transferId: String, uriStr: String, chunkIndex: Int, offset: Double, length: Int ->
      val context = appContext.reactContext ?: throw IllegalStateException("Context unavailable")
      MediaBridgeHelper.sendUriChunkOverLan(
        context,
        host,
        port,
        keyBase64,
        transferId,
        uriStr,
        chunkIndex,
        offset.toLong(),
        length,
      )
    }

    AsyncFunction("startLoopbackMediaProxy") { proxyId: String, uriStr: String, mimeType: String, totalBytes: Double, token: String ->
      val context = appContext.reactContext ?: throw IllegalStateException("Context unavailable")
      MediaBridgeHelper.startLoopbackMediaProxy(context, proxyId, uriStr, mimeType, totalBytes.toLong(), token)
    }

    AsyncFunction("stopLoopbackMediaProxy") { proxyId: String ->
      MediaBridgeHelper.stopLoopbackMediaProxy(proxyId)
    }

    AsyncFunction("registerHostStreamSource") { streamId: String, uriStr: String ->
      MediaBridgeHelper.registerHostStreamSource(streamId, uriStr)
    }

    AsyncFunction("unregisterHostStreamSource") { streamId: String ->
      MediaBridgeHelper.unregisterHostStreamSource(streamId)
    }

    AsyncFunction("startRemoteStreamProxy") { proxyId: String, mimeType: String, totalBytes: Double, token: String, streamId: String, lanHost: String?, lanPort: Int, lanKeyBase64: String? ->
      MediaBridgeHelper.startRemoteStreamProxy(
        proxyId = proxyId,
        mimeType = mimeType,
        totalBytes = totalBytes.toLong(),
        token = token,
        streamId = streamId,
        lanHost = lanHost,
        lanPort = lanPort,
        lanKeyBase64 = lanKeyBase64,
        onRequestChunk = { requestId, offset, length ->
          sendEvent(
            "onRemoteRangeRequest",
            mapOf(
              "proxyId" to proxyId,
              "streamId" to streamId,
              "requestId" to requestId,
              "offset" to offset.toDouble(),
              "length" to length,
            ),
          )
        },
      )
    }

    AsyncFunction("fulfillRemoteRangeRequest") { requestId: String, base64Data: String ->
      MediaBridgeHelper.fulfillRemoteRangeRequest(requestId, base64Data)
    }

    AsyncFunction("failRemoteRangeRequest") { requestId: String, errorMsg: String ->
      MediaBridgeHelper.failRemoteRangeRequest(requestId, errorMsg)
    }

    AsyncFunction("composePhotoStudioImage") { params: Map<String, Any?> ->
      val context = appContext.reactContext ?: throw IllegalStateException("Context unavailable")
      @Suppress("UNCHECKED_CAST")
      val slots = (params["slots"] as? List<Map<String, Any?>>) ?: emptyList()
      @Suppress("UNCHECKED_CAST")
      val matrix = (params["colorMatrix"] as? List<Number>)?.map { it.toDouble() } ?: emptyList()
      MediaBridgeHelper.composePhotoStudioImage(
        context = context,
        slots = slots,
        layoutId = (params["layoutId"] as? String) ?: "single",
        backgroundHex = (params["backgroundHex"] as? String) ?: "#140524",
        frameColorHex = (params["frameColorHex"] as? String) ?: "#F5D28A",
        frameWidthDp = (params["frameWidth"] as? Number)?.toDouble() ?: 3.0,
        cornerRadiusDp = (params["cornerRadius"] as? Number)?.toDouble() ?: 12.0,
        colorMatrixFloats = matrix,
        captionText = (params["captionText"] as? String) ?: "",
        captionColorHex = (params["captionColorHex"] as? String) ?: "#FFFFFF",
        outputFileName = (params["outputFileName"] as? String) ?: "studio-export.jpg",
        targetTreeUri = params["targetTreeUri"] as? String,
      )
    }

    AsyncFunction("pickAndImportAuthorizedAudio") { trackId: String, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.resolve(mapOf("canceled" to true, "valid" to false, "reason" to "Activity unavailable"))
        return@AsyncFunction
      }
      if (pendingPickPromise != null) {
        promise.resolve(mapOf("canceled" to true, "valid" to false, "reason" to "Picker already open"))
        return@AsyncFunction
      }

      val sanitizedTrackId = sanitizeTrackId(trackId)
      pendingPickPromise = promise
      pendingTrackId = sanitizedTrackId

      try {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
          addCategory(Intent.CATEGORY_OPENABLE)
          type = "audio/*"
          putExtra(
            Intent.EXTRA_MIME_TYPES,
            arrayOf(
              "audio/mp4",
              "audio/m4a",
              "audio/x-m4a",
              "audio/aac",
              "audio/mpeg",
              "audio/mp3",
              "audio/wav",
              "audio/x-wav",
              "audio/ogg",
              "audio/flac",
              "audio/*",
            ),
          )
        }
        activity.startActivityForResult(intent, REQUEST_PICK_AUDIO)
      } catch (err: Exception) {
        pendingPickPromise = null
        pendingTrackId = null
        promise.resolve(
          mapOf(
            "canceled" to true,
            "valid" to false,
            "reason" to (err.message ?: "Could not open document picker"),
          ),
        )
      }
    }.runOnQueue(Queues.MAIN)

    OnActivityResult { _, payload ->
      if (payload.requestCode != REQUEST_PICK_AUDIO) return@OnActivityResult
      val promise = pendingPickPromise ?: return@OnActivityResult
      val trackId = pendingTrackId ?: "track"
      pendingPickPromise = null
      pendingTrackId = null

      val uri = payload.data?.data
      if (payload.resultCode != Activity.RESULT_OK || uri == null) {
        promise.resolve(mapOf("canceled" to true, "valid" to false))
        return@OnActivityResult
      }

      ioExecutor.execute {
        val result = importDocumentIntoSandbox(uri, trackId)
        promise.resolve(result)
      }
    }

    OnUserLeavesActivity {
      val activity = appContext.currentActivity
      if (autoEnterCallPip &&
        activity != null &&
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
        Build.VERSION.SDK_INT < Build.VERSION_CODES.S &&
        hasPipSupport() &&
        !activity.isInPictureInPictureMode
      ) {
        try {
          attachPipListenerIfNeeded(activity)
          activity.enterPictureInPictureMode(buildPipParams(autoEnter = true, pipAspectW, pipAspectH))
        } catch (_: Exception) {
          // Ignore launcher restrictions on PiP entry
        }
      }
    }

    OnActivityEntersForeground {
      val activity = appContext.currentActivity
      attachPipListenerIfNeeded(activity)
      if (activity != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val currentPip = activity.isInPictureInPictureMode
        if (currentPip != lastKnownPipState) {
          lastKnownPipState = currentPip
          sendEvent("onPipModeChanged", mapOf("isInPip" to currentPip))
        }
      }
    }

    OnNewIntent { intent ->
      capturePendingCallAction(intent)
    }

    OnDestroy {
      updateWakeLock(false)
      unregisterReceivers()
      stopNetworkCallback()
      detachPipListener()
      stopLiveRecognizer()
      stopFileRecognizer()
      pendingPickPromise?.resolve(mapOf("canceled" to true, "valid" to false))
      pendingPickPromise = null
      pendingTrackId = null
      ioExecutor.shutdownNow()
    }
  }

  private fun capturePendingCallAction(intent: Intent?): Boolean {
    if (intent == null) return false
    val action = intent.getStringExtra("incomingCallAction") ?: return false
    val callId = intent.getStringExtra("incomingCallId") ?: ""
    intent.removeExtra("incomingCallAction")
    intent.removeExtra("incomingCallId")
    if (action == "answer" || action == "decline" || action == "open") {
      pendingCallAction = action
      pendingCallId = callId
      return true
    }
    return false
  }

  private fun ensureSandboxDir(): File {
    val context = appContext.reactContext ?: throw IllegalStateException("React context missing")
    val dir = File(context.filesDir, SANDBOX_DIR_NAME)
    if (!dir.exists()) {
      dir.mkdirs()
    }
    val noMedia = File(dir, ".nomedia")
    if (!noMedia.exists()) {
      try {
        noMedia.createNewFile()
      } catch (_: Exception) {
        // Non-fatal if already present
      }
    }
    return dir
  }

  private fun sanitizeTrackId(value: String): String {
    val cleaned = value.lowercase().replace(Regex("[^a-z0-9_-]"), "")
    return if (cleaned.isEmpty()) "track" else cleaned
  }

  private fun extensionFromDisplayName(name: String?, mimeType: String?): String {
    val lowerName = name?.lowercase().orEmpty()
    val dotIdx = lowerName.lastIndexOf('.')
    if (dotIdx >= 0) {
      val ext = lowerName.substring(dotIdx + 1)
      if (ext in ALLOWED_EXTENSIONS) return ext
    }
    return when (mimeType?.lowercase()) {
      "audio/mp4", "audio/m4a", "audio/x-m4a", "audio/aac" -> "m4a"
      "audio/mpeg", "audio/mp3" -> "mp3"
      "audio/wav", "audio/x-wav" -> "wav"
      "audio/ogg" -> "ogg"
      "audio/flac" -> "flac"
      else -> "m4a"
    }
  }

  private fun importDocumentIntoSandbox(sourceUri: Uri, trackId: String): Map<String, Any?> {
    val context = appContext.reactContext
      ?: return mapOf("canceled" to false, "valid" to false, "reason" to "App context unavailable")

    val sandboxDir = ensureSandboxDir()
    var displayName: String? = null
    try {
      context.contentResolver.query(sourceUri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) {
          val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
          if (idx >= 0) displayName = cursor.getString(idx)
        }
      }
    } catch (_: Exception) {
      // Optional display name
    }

    val mimeType = context.contentResolver.getType(sourceUri)
    val ext = extensionFromDisplayName(displayName, mimeType)
    val tempFile = File(sandboxDir, "$trackId.importing.$ext")

    try {
      var totalBytes = 0L
      val input = context.contentResolver.openInputStream(sourceUri)
        ?: return mapOf("canceled" to false, "valid" to false, "reason" to "Unable to read the selected audio file.")

      input.use { stream ->
        FileOutputStream(tempFile).use { out ->
          val buffer = ByteArray(8192)
          while (true) {
            val read = stream.read(buffer)
            if (read <= 0) break
            totalBytes += read
            if (totalBytes > MAX_IMPORT_BYTES) {
              tempFile.delete()
              return mapOf(
                "canceled" to false,
                "valid" to false,
                "reason" to "File exceeds the 40 MB offline limit for smooth low-RAM playback.",
              )
            }
            out.write(buffer, 0, read)
          }
        }
      }

      if (totalBytes < 64) {
        tempFile.delete()
        return mapOf(
          "canceled" to false,
          "valid" to false,
          "reason" to "Selected audio file is empty or corrupted.",
        )
      }

      val probe = probeUri(Uri.fromFile(tempFile).toString())
      if (probe["valid"] != true) {
        tempFile.delete()
        return mapOf(
          "canceled" to false,
          "valid" to false,
          "reason" to (probe["reason"] ?: "Audio format is unsupported or corrupted."),
        )
      }

      // Remove previous imports for this track ID so no duplicate copies accumulate
      sandboxDir.listFiles()?.forEach { file ->
        if (file.name.startsWith("$trackId.") && file != tempFile) {
          file.delete()
        }
      }

      val finalFile = File(sandboxDir, "$trackId.$ext")
      if (!tempFile.renameTo(finalFile)) {
        tempFile.copyTo(finalFile, overwrite = true)
        tempFile.delete()
      }

      return mapOf(
        "canceled" to false,
        "valid" to true,
        "uri" to Uri.fromFile(finalFile).toString(),
        "fileName" to (displayName ?: finalFile.name),
        "sizeBytes" to finalFile.length(),
        "durationSec" to probe["durationSec"],
      )
    } catch (err: Exception) {
      tempFile.delete()
      return mapOf(
        "canceled" to false,
        "valid" to false,
        "reason" to (err.message ?: "Failed to import audio file into private storage."),
      )
    }
  }

  private fun probeUri(fileUri: String): Map<String, Any?> {
    val retriever = MediaMetadataRetriever()
    return try {
      val parsed = Uri.parse(fileUri)
      if (parsed.scheme == "file" && parsed.path != null) {
        val file = File(parsed.path!!)
        if (!file.exists() || file.length() <= 0L) {
          return mapOf("valid" to false, "reason" to "Audio file is missing or empty.")
        }
        retriever.setDataSource(file.absolutePath)
      } else {
        val context = appContext.reactContext ?: return mapOf("valid" to false, "reason" to "Context unavailable")
        retriever.setDataSource(context, parsed)
      }

      val hasAudio = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO)
      val hasVideo = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_VIDEO)
      val durationMsStr = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
      val durationMs = durationMsStr?.toLongOrNull() ?: 0L
      if (durationMs <= 0L || hasAudio == "no" || hasVideo == "yes") {
        mapOf("valid" to false, "reason" to "File does not contain a playable audio stream.")
      } else {
        mapOf(
          "valid" to true,
          "durationSec" to (durationMs / 1000.0),
          "title" to retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE),
          "artist" to retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST),
        )
      }
    } catch (err: Exception) {
      mapOf(
        "valid" to false,
        "reason" to (err.message ?: "Could not decode audio file."),
      )
    } finally {
      try {
        retriever.release()
      } catch (_: Exception) {
        // Best-effort cleanup
      }
    }
  }

  private fun extractWaveformBins(fileUri: String, requestedBins: Int): Map<String, Any?> {
    val targetBins = requestedBins.coerceIn(16, 96)
    val context = appContext.reactContext
      ?: return mapOf("supported" to false, "bins" to emptyList<Double>())

    val extractor = MediaExtractor()
    var codec: MediaCodec? = null
    return try {
      val parsed = Uri.parse(fileUri)
      when {
        fileUri.startsWith("file:///android_asset/") -> {
          val assetPath = fileUri.removePrefix("file:///android_asset/")
          context.assets.openFd(assetPath).use { afd ->
            extractor.setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
          }
        }
        parsed.scheme == "file" && parsed.path != null -> {
          val file = File(parsed.path!!)
          if (!file.exists() || file.length() <= 0L) {
            return mapOf("supported" to false, "bins" to emptyList<Double>())
          }
          extractor.setDataSource(file.absolutePath)
        }
        parsed.scheme == "http" || parsed.scheme == "https" -> {
          extractor.setDataSource(fileUri)
        }
        else -> {
          extractor.setDataSource(context, parsed, null)
        }
      }

      var audioTrackIndex = -1
      var audioFormat: MediaFormat? = null
      for (i in 0 until extractor.trackCount) {
        val fmt = extractor.getTrackFormat(i)
        val mime = fmt.getString(MediaFormat.KEY_MIME)
        if (mime != null && mime.startsWith("audio/")) {
          audioTrackIndex = i
          audioFormat = fmt
          break
        }
      }

      if (audioTrackIndex < 0 || audioFormat == null) {
        return mapOf("supported" to false, "bins" to emptyList<Double>())
      }

      val mime = audioFormat.getString(MediaFormat.KEY_MIME)
        ?: return mapOf("supported" to false, "bins" to emptyList<Double>())
      val durationUs = if (audioFormat.containsKey(MediaFormat.KEY_DURATION)) {
        audioFormat.getLong(MediaFormat.KEY_DURATION)
      } else {
        0L
      }
      if (durationUs <= 0L) {
        return mapOf("supported" to false, "bins" to emptyList<Double>())
      }

      extractor.selectTrack(audioTrackIndex)
      codec = MediaCodec.createDecoderByType(mime).apply {
        configure(audioFormat, null, null, 0)
        start()
      }

      val bufferInfo = MediaCodec.BufferInfo()
      val rawLevels = DoubleArray(targetBins)
      val windowStartUs = (durationUs * 0.02).toLong()
      val windowSpanUs = max(1L, (durationUs * 0.96).toLong())

      for (bin in 0 until targetBins) {
        val targetUs = windowStartUs + ((bin.toDouble() + 0.5) / targetBins.toDouble() * windowSpanUs).toLong()
        extractor.seekTo(targetUs, MediaExtractor.SEEK_TO_CLOSEST_SYNC)
        try {
          codec.flush()
        } catch (_: Exception) {
          // Ignore flush edge cases on some devices
        }

        var sumSquares = 0.0
        var sampleCount = 0L
        var packetsFed = 0
        var iterations = 0

        while (iterations < 16 && sampleCount < 4096L) {
          iterations += 1
          if (packetsFed < 4) {
            val inIdx = codec.dequeueInputBuffer(8000L)
            if (inIdx >= 0) {
              val inputBuffer = codec.getInputBuffer(inIdx)
              if (inputBuffer != null) {
                val sampleSize = extractor.readSampleData(inputBuffer, 0)
                if (sampleSize < 0) {
                  codec.queueInputBuffer(inIdx, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                  packetsFed = 4
                } else {
                  val sampleTime = extractor.sampleTime
                  codec.queueInputBuffer(inIdx, 0, sampleSize, sampleTime, 0)
                  extractor.advance()
                  packetsFed += 1
                }
              }
            }
          }

          val outIdx = codec.dequeueOutputBuffer(bufferInfo, 8000L)
          if (outIdx >= 0) {
            val outBuf = codec.getOutputBuffer(outIdx)
            if (outBuf != null && bufferInfo.size > 0) {
              outBuf.position(bufferInfo.offset)
              outBuf.limit(bufferInfo.offset + bufferInfo.size)
              val shortBuf = outBuf.order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
              while (shortBuf.hasRemaining()) {
                val sample = shortBuf.get().toDouble() / 32768.0
                sumSquares += sample * sample
                sampleCount += 1L
              }
            }
            codec.releaseOutputBuffer(outIdx, false)
            if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
              break
            }
          }
        }

        rawLevels[bin] = if (sampleCount > 0L) sqrt(sumSquares / sampleCount.toDouble()) else 0.0
      }

      var minVal = Double.MAX_VALUE
      var maxVal = 0.0
      for (v in rawLevels) {
        if (v < minVal) minVal = v
        if (v > maxVal) maxVal = v
      }
      val span = max(0.0001, maxVal - minVal)
      val normalized = rawLevels.map { v ->
        val norm = if (maxVal <= 0.0001) 0.2 else ((v - minVal) / span)
        ((0.14 + norm * 0.86) * 1000.0).toInt() / 1000.0
      }

      mapOf(
        "supported" to true,
        "bins" to normalized,
        "durationSec" to (durationUs / 1_000_000.0),
      )
    } catch (_: Exception) {
      mapOf("supported" to false, "bins" to emptyList<Double>())
    } finally {
      try {
        codec?.stop()
      } catch (_: Exception) {
      }
      try {
        codec?.release()
      } catch (_: Exception) {
      }
      try {
        extractor.release()
      } catch (_: Exception) {
      }
    }
  }

  private fun hasPipSupport(): Boolean {
    val context = appContext.reactContext ?: return false
    return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
      context.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
  }

  private fun buildPipParams(autoEnter: Boolean, w: Int, h: Int): PictureInPictureParams {
    val builder = PictureInPictureParams.Builder()
      .setAspectRatio(Rational(max(1, w), max(1, h)))
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      builder.setAutoEnterEnabled(autoEnter)
    }
    return builder.build()
  }

  private fun attachPipListenerIfNeeded(activity: Activity?) {
    if (activity == null) return
    val current = pipListenerActivityRef?.get()
    if (current === activity && pipListener != null) return
    detachPipListener()
    val provider = activity as? OnPictureInPictureModeChangedProvider ?: return
    val consumer = Consumer<PictureInPictureModeChangedInfo> { info ->
      lastKnownPipState = info.isInPictureInPictureMode
      sendEvent("onPipModeChanged", mapOf("isInPip" to info.isInPictureInPictureMode))
    }
    provider.addOnPictureInPictureModeChangedListener(consumer)
    pipListenerActivityRef = WeakReference(activity)
    pipListener = consumer
  }

  private fun detachPipListener() {
    val prevActivity = pipListenerActivityRef?.get()
    val prevConsumer = pipListener
    if (prevActivity is OnPictureInPictureModeChangedProvider && prevConsumer != null) {
      try {
        prevActivity.removeOnPictureInPictureModeChangedListener(prevConsumer)
      } catch (_: Exception) {
      }
    }
    pipListenerActivityRef = null
    pipListener = null
  }

  private fun createPreferredRecognizer(context: Context): SpeechRecognizer? {
    return try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
        SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
      ) {
        SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
      } else if (SpeechRecognizer.isRecognitionAvailable(context)) {
        SpeechRecognizer.createSpeechRecognizer(context)
      } else {
        null
      }
    } catch (_: Exception) {
      null
    }
  }

  private fun stopLiveRecognizer() {
    try {
      liveSpeechRecognizer?.destroy()
    } catch (_: Exception) {
    }
    liveSpeechRecognizer = null
  }

  private fun stopFileRecognizer() {
    try {
      fileSpeechRecognizer?.destroy()
    } catch (_: Exception) {
    }
    fileSpeechRecognizer = null
  }

  private fun mapSpeechErrorMessage(code: Int): String =
    when (code) {
      SpeechRecognizer.ERROR_AUDIO -> "Audio recording or decoding error."
      SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Microphone permission is required for voice dictation."
      SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT ->
        "Offline speech model is not downloaded on this device yet."
      SpeechRecognizer.ERROR_NO_MATCH -> "Could not recognize clear words."
      SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "No speech detected."
      SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE, SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED ->
        "This offline speech language pack is not installed in Android Settings."
      else -> "Speech recognition could not complete (code $code)."
    }

  private fun registerReceivers() {
    val context = appContext.reactContext ?: return
    val manager = (context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager).also {
      audioManager = it
    }
    if (!noisyReceiverRegistered) {
      try {
        ContextCompat.registerReceiver(
          context,
          becomingNoisyReceiver,
          IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY),
          ContextCompat.RECEIVER_EXPORTED,
        )
        noisyReceiverRegistered = true
      } catch (_: Exception) {
        noisyReceiverRegistered = false
      }
    }
    if (!lockScreenTransportRegistered) {
      try {
        ContextCompat.registerReceiver(
          context,
          lockScreenTransportReceiver,
          IntentFilter("com.aryasbirthday.LOCKSCREEN_TRACK_ACTION"),
          ContextCompat.RECEIVER_NOT_EXPORTED,
        )
        lockScreenTransportRegistered = true
      } catch (_: Exception) {
        lockScreenTransportRegistered = false
      }
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !modeListenerRegistered && manager != null) {
      modeChangedListener?.let { listener ->
        try {
          manager.addOnModeChangedListener(mainExecutor, listener)
          modeListenerRegistered = true
        } catch (_: Exception) {
          modeListenerRegistered = false
        }
      }
    }
  }

  private fun unregisterReceivers() {
    val context = appContext.reactContext
    if (noisyReceiverRegistered && context != null) {
      try {
        context.unregisterReceiver(becomingNoisyReceiver)
      } catch (_: Exception) {
        // Receiver may already be unregistered
      }
    }
    noisyReceiverRegistered = false

    if (lockScreenTransportRegistered && context != null) {
      try {
        context.unregisterReceiver(lockScreenTransportReceiver)
      } catch (_: Exception) {
        // Receiver may already be unregistered
      }
    }
    lockScreenTransportRegistered = false

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && modeListenerRegistered) {
      modeChangedListener?.let { listener ->
        try {
          audioManager?.removeOnModeChangedListener(listener)
        } catch (_: Exception) {
          // Best-effort teardown
        }
      }
    }
    modeListenerRegistered = false
  }

  private fun classifyNetworkTransport(caps: NetworkCapabilities?): String {
    if (caps == null) return "none"
    return when {
      caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
      caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "cellular"
      caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ethernet"
      caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN) -> "vpn"
      else -> "other"
    }
  }

  private fun emitNetworkRoute(transport: String, netId: String, validated: Boolean) {
    val signature = "$transport:$netId:$validated"
    val previous = lastNetworkRouteSignature
    if (signature == previous) return
    lastNetworkRouteSignature = signature
    mainHandler.post {
      if (networkCallback != null) {
        sendEvent(
          "onNetworkRouteChanged",
          mapOf(
            "transport" to transport,
            "validated" to validated,
            "changed" to (previous != null),
            "timestampMs" to System.currentTimeMillis().toDouble(),
          ),
        )
      }
    }
  }

  private fun startNetworkCallback(): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
    if (networkCallback != null) return true
    val context = appContext.reactContext ?: return false
    val manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
      ?: return false
    connectivityManager = manager

    return try {
      val initialNet = manager.activeNetwork
      if (initialNet != null) {
        val initialCaps = manager.getNetworkCapabilities(initialNet)
        val initialTransport = classifyNetworkTransport(initialCaps)
        val initialValidated = initialCaps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
        lastNetworkRouteSignature = "$initialTransport:$initialNet:$initialValidated"
      } else {
        lastNetworkRouteSignature = "none:none:false"
      }

      val callback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
          val caps = manager.getNetworkCapabilities(network)
          val transport = classifyNetworkTransport(caps)
          val validated = caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
          emitNetworkRoute(transport, network.toString(), validated)
        }

        override fun onCapabilitiesChanged(network: Network, networkCapabilities: NetworkCapabilities) {
          val transport = classifyNetworkTransport(networkCapabilities)
          val validated = networkCapabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
          emitNetworkRoute(transport, network.toString(), validated)
        }

        override fun onLost(network: Network) {
          val active = manager.activeNetwork
          if (active == null) {
            emitNetworkRoute("none", "none", false)
          } else {
            val caps = manager.getNetworkCapabilities(active)
            val transport = classifyNetworkTransport(caps)
            val validated = caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
            emitNetworkRoute(transport, active.toString(), validated)
          }
        }
      }

      manager.registerDefaultNetworkCallback(callback)
      networkCallback = callback
      true
    } catch (_: Exception) {
      networkCallback = null
      false
    }
  }

  private fun stopNetworkCallback() {
    val cb = networkCallback ?: return
    networkCallback = null
    lastNetworkRouteSignature = null
    try {
      connectivityManager?.unregisterNetworkCallback(cb)
    } catch (_: Exception) {
      // Ignore already-unregistered callback
    }
  }

  private fun updateWakeLock(active: Boolean): Boolean {
    val context = appContext.reactContext ?: return false
    return try {
      if (!active) {
        playbackWakeLock?.let { lock ->
          if (lock.isHeld) {
            lock.release()
          }
        }
        return true
      }

      val lock = playbackWakeLock ?: run {
        val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
          ?: return false
        powerManager.newWakeLock(
          PowerManager.PARTIAL_WAKE_LOCK,
          "AryasBirthday::AudioPlaybackWakeLock",
        ).apply {
          setReferenceCounted(false)
        }.also {
          playbackWakeLock = it
        }
      }

      // Bounded 20-minute lease renewed on playback transitions prevents battery leaks even if killed
      lock.acquire(20L * 60L * 1000L)
      true
    } catch (_: Exception) {
      false
    }
  }

  private companion object {
    const val REQUEST_PICK_AUDIO = 44291
    const val SANDBOX_DIR_NAME = "aaru-melody-audio"
    const val MAX_IMPORT_BYTES = 40L * 1024L * 1024L
    val ALLOWED_EXTENSIONS = setOf("m4a", "mp3", "aac", "wav", "ogg", "flac", "mp4")
  }
}
