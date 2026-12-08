package expo.modules.aaruaudiosystem

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.OpenableColumns
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteOrder
import java.util.concurrent.Executor
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

class AaruAudioSystemModule : Module() {
  private val mainHandler = Handler(Looper.getMainLooper())
  private val mainExecutor = Executor { command -> mainHandler.post(command) }
  private val ioExecutor = Executors.newSingleThreadExecutor()

  private var audioManager: AudioManager? = null
  private var playbackWakeLock: PowerManager.WakeLock? = null
  private var noisyReceiverRegistered = false
  private var modeListenerRegistered = false
  private var pendingPickPromise: Promise? = null
  private var pendingTrackId: String? = null

  private val becomingNoisyReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
      if (intent?.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY) {
        sendEvent("onAudioBecomingNoisy", mapOf("reason" to "headphone_disconnect"))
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

    Events("onAudioBecomingNoisy", "onAudioInterruption")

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

    OnDestroy {
      updateWakeLock(false)
      unregisterReceivers()
      pendingPickPromise?.resolve(mapOf("canceled" to true, "valid" to false))
      pendingPickPromise = null
      pendingTrackId = null
      ioExecutor.shutdownNow()
    }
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
