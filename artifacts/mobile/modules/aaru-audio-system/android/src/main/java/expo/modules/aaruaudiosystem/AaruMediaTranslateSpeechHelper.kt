package expo.modules.aaruaudiosystem

import android.content.Context
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.common.model.RemoteModelManager
import com.google.mlkit.nl.translate.TranslateLanguage
import com.google.mlkit.nl.translate.TranslateRemoteModel
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.TranslatorOptions
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.OutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.max
import kotlin.math.min

internal object AaruMediaTranslateSpeechHelper {
  fun resolveMlKitLanguage(code: String): String? =
    when (code.trim().lowercase()) {
      "en", "english" -> TranslateLanguage.ENGLISH
      "hi", "hindi" -> TranslateLanguage.HINDI
      "mr", "marathi" -> TranslateLanguage.MARATHI
      else -> null
    }

  fun checkPairDownloaded(
    sourceCode: String,
    targetCode: String,
    callback: (sourceDownloaded: Boolean, targetDownloaded: Boolean) -> Unit,
  ) {
    val src = resolveMlKitLanguage(sourceCode)
    val dst = resolveMlKitLanguage(targetCode)
    if (src == null || dst == null) {
      callback(false, false)
      return
    }
    val modelManager = RemoteModelManager.getInstance()
    val srcModel = TranslateRemoteModel.Builder(src).build()
    val dstModel = TranslateRemoteModel.Builder(dst).build()
    modelManager.isModelDownloaded(srcModel)
      .addOnSuccessListener { srcOk ->
        modelManager.isModelDownloaded(dstModel)
          .addOnSuccessListener { dstOk -> callback(srcOk == true, dstOk == true) }
          .addOnFailureListener { callback(srcOk == true, false) }
      }
      .addOnFailureListener { callback(false, false) }
  }

  fun prepareLanguagePairOffline(
    sourceCode: String,
    targetCode: String,
    onResult: (ready: Boolean, message: String) -> Unit,
  ) {
    val src = resolveMlKitLanguage(sourceCode)
    val dst = resolveMlKitLanguage(targetCode)
    if (src == null || dst == null) {
      onResult(false, "Only English (en), Hindi (hi), and Marathi (mr) are configured offline.")
      return
    }
    val options = TranslatorOptions.Builder()
      .setSourceLanguage(src)
      .setTargetLanguage(dst)
      .build()
    val translator = Translation.getClient(options)
    val conditions = DownloadConditions.Builder().build()
    translator.downloadModelIfNeeded(conditions)
      .addOnSuccessListener {
        translator.close()
        onResult(true, "Offline model pack ready (${sourceCode.uppercase()} -> ${targetCode.uppercase()}).")
      }
      .addOnFailureListener { err ->
        translator.close()
        onResult(false, err.message ?: "Could not download offline ML Kit translation pack.")
      }
  }

  fun translateTextOffline(
    text: String,
    sourceCode: String,
    targetCode: String,
    autoDownloadIfMissing: Boolean,
    onResult: (ok: Boolean, translated: String?, error: String?, needsModelDownload: Boolean) -> Unit,
  ) {
    val trimmed = text.trim()
    if (trimmed.isEmpty()) {
      onResult(false, null, "Nothing to translate.", false)
      return
    }
    val src = resolveMlKitLanguage(sourceCode)
    val dst = resolveMlKitLanguage(targetCode)
    if (src == null || dst == null) {
      onResult(false, null, "Unsupported language code (supported: en, hi, mr).", false)
      return
    }
    if (src == dst) {
      onResult(true, trimmed, null, false)
      return
    }

    val runTranslation = {
      val options = TranslatorOptions.Builder()
        .setSourceLanguage(src)
        .setTargetLanguage(dst)
        .build()
      val translator = Translation.getClient(options)
      val proceedTranslate = {
        translator.translate(trimmed)
          .addOnSuccessListener { translated ->
            translator.close()
            onResult(true, translated, null, false)
          }
          .addOnFailureListener { err ->
            translator.close()
            onResult(false, null, err.message ?: "Offline translation failed.", false)
          }
      }

      if (autoDownloadIfMissing) {
        translator.downloadModelIfNeeded(DownloadConditions.Builder().build())
          .addOnSuccessListener { proceedTranslate() }
          .addOnFailureListener { err ->
            translator.close()
            onResult(
              false,
              null,
              err.message ?: "Connect briefly once to cache the free offline language pack.",
              true,
            )
          }
      } else {
        proceedTranslate()
      }
    }

    if (autoDownloadIfMissing) {
      runTranslation()
    } else {
      checkPairDownloaded(sourceCode, targetCode) { srcOk, dstOk ->
        if (!srcOk || !dstOk) {
          onResult(
            false,
            null,
            "Offline ${sourceCode.uppercase()} / ${targetCode.uppercase()} language pack is not cached on this phone yet.",
            true,
          )
        } else {
          runTranslation()
        }
      }
    }
  }

  /**
   * Decodes a local encrypted/sandbox audio file (.m4a/.mp3/.wav/.aac) to 16 kHz mono 16-bit PCM
   * into [outputStream] for Android 13+ on-device SpeechRecognizer EXTRA_AUDIO_SOURCE input.
   */
  fun decodeAudioUriToPcm16kMono(context: Context, fileUri: String, outputStream: OutputStream) {
    val extractor = MediaExtractor()
    var codec: MediaCodec? = null
    try {
      val uri = Uri.parse(fileUri)
      if (uri.scheme == "file" && uri.path != null) {
        extractor.setDataSource(File(uri.path!!).absolutePath)
      } else if (uri.scheme == "content") {
        extractor.setDataSource(context, uri, null)
      } else {
        extractor.setDataSource(fileUri)
      }

      var audioTrackIdx = -1
      var inputFormat: MediaFormat? = null
      for (i in 0 until extractor.trackCount) {
        val fmt = extractor.getTrackFormat(i)
        val mime = fmt.getString(MediaFormat.KEY_MIME).orEmpty()
        if (mime.startsWith("audio/")) {
          audioTrackIdx = i
          inputFormat = fmt
          break
        }
      }
      if (audioTrackIdx < 0 || inputFormat == null) {
        throw IllegalArgumentException("No audio track found in file.")
      }
      extractor.selectTrack(audioTrackIdx)

      val mime = inputFormat.getString(MediaFormat.KEY_MIME)!!
      var sampleRate = if (inputFormat.containsKey(MediaFormat.KEY_SAMPLE_RATE)) {
        inputFormat.getInteger(MediaFormat.KEY_SAMPLE_RATE)
      } else 44100
      var channels = if (inputFormat.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
        max(1, inputFormat.getInteger(MediaFormat.KEY_CHANNEL_COUNT))
      } else 1

      codec = MediaCodec.createDecoderByType(mime).apply {
        configure(inputFormat, null, null, 0)
        start()
      }

      val bufferInfo = MediaCodec.BufferInfo()
      var inputDone = false
      var outputDone = false
      val pcmAccumulator = ByteArrayOutputStream(65536)

      while (!outputDone) {
        if (!inputDone) {
          val inIdx = codec.dequeueInputBuffer(10_000L)
          if (inIdx >= 0) {
            val inBuf = codec.getInputBuffer(inIdx)
            val sampleSize = if (inBuf != null) extractor.readSampleData(inBuf, 0) else -1
            if (sampleSize < 0) {
              codec.queueInputBuffer(inIdx, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
              inputDone = true
            } else {
              codec.queueInputBuffer(inIdx, 0, sampleSize, extractor.sampleTime, 0)
              extractor.advance()
            }
          }
        }

        val outIdx = codec.dequeueOutputBuffer(bufferInfo, 10_000L)
        if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
          val outFmt = codec.outputFormat
          if (outFmt.containsKey(MediaFormat.KEY_SAMPLE_RATE)) {
            sampleRate = outFmt.getInteger(MediaFormat.KEY_SAMPLE_RATE)
          }
          if (outFmt.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
            channels = max(1, outFmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT))
          }
        } else if (outIdx >= 0) {
          val outBuf = codec.getOutputBuffer(outIdx)
          if (outBuf != null && bufferInfo.size > 0) {
            outBuf.position(bufferInfo.offset)
            outBuf.limit(bufferInfo.offset + bufferInfo.size)
            val chunk = ByteArray(bufferInfo.size)
            outBuf.get(chunk)
            pcmAccumulator.write(chunk)
          }
          codec.releaseOutputBuffer(outIdx, false)
          if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
            outputDone = true
          }
          // Cap decoded memory at ~60 seconds to prevent OOM on large audio
          if (pcmAccumulator.size() >= sampleRate * channels * 2 * 60) {
            outputDone = true
          }
        }
      }

      val rawBytes = pcmAccumulator.toByteArray()
      val totalFrames = rawBytes.size / (2 * channels)
      if (totalFrames <= 0) return

      val shortBuf = ByteBuffer.wrap(rawBytes).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
      val mono = ShortArray(totalFrames)
      for (f in 0 until totalFrames) {
        var acc = 0L
        for (c in 0 until channels) {
          acc += shortBuf.get(f * channels + c).toLong()
        }
        mono[f] = (acc / channels).toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
      }

      val targetRate = 16000
      val outCount = max(1, ((mono.size.toLong() * targetRate) / sampleRate).toInt())
      val outByteBuf = ByteBuffer.allocate(outCount * 2).order(ByteOrder.LITTLE_ENDIAN)
      for (i in 0 until outCount) {
        val srcPos = (i.toDouble() * sampleRate) / targetRate
        val idx0 = min(mono.size - 1, srcPos.toInt())
        val idx1 = min(mono.size - 1, idx0 + 1)
        val frac = srcPos - idx0
        val sample = (mono[idx0] * (1.0 - frac) + mono[idx1] * frac).toInt()
          .coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
        outByteBuf.putShort(sample)
      }
      outputStream.write(outByteBuf.array())
      outputStream.flush()
    } finally {
      try {
        codec?.stop()
        codec?.release()
      } catch (_: Exception) {
      }
      try {
        extractor.release()
      } catch (_: Exception) {
      }
      try {
        outputStream.close()
      } catch (_: Exception) {
      }
    }
  }
}
