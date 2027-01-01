package expo.modules.aaruaudiosystem

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.graphics.RectF
import android.media.ExifInterface
import android.media.MediaMetadataRetriever
import java.io.ByteArrayOutputStream
import java.io.FileOutputStream
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import android.os.StatFs
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.util.Base64
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.InputStream
import java.io.OutputStream
import java.io.RandomAccessFile
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

internal object MediaBridgeHelper {
  private const val BUFFER_BYTES = 64 * 1024
  private const val MAX_CHUNK_BYTES = 1024 * 1024
  private const val STAGING_DIR = "arya_media_bridge_staging"

  private val lanExecutor = Executors.newCachedThreadPool()
  private val proxyExecutor = Executors.newCachedThreadPool()

  private var lanServerSocket: ServerSocket? = null
  @Volatile private var lanServerRunning = false
  @Volatile private var lanSessionKey: ByteArray? = null

  private val loopbackServers = ConcurrentHashMap<String, Pair<ServerSocket, () -> Unit>>()
  private val hostStreamUris = ConcurrentHashMap<String, String>()

  private class PendingRemoteRange {
    val latch = CountDownLatch(1)
    @Volatile var bytes: ByteArray? = null
    @Volatile var error: String? = null
  }
  private val pendingRemoteRanges = ConcurrentHashMap<String, PendingRemoteRange>()

  fun inspectMediaUri(context: Context, uriStr: String): Map<String, Any?> {
    val parsed = Uri.parse(uriStr)
    var accessible = false
    var byteSize = 0L
    var displayName: String? = null
    var mimeType: String? = null
    var durationMs = 0L
    var width = 0
    var height = 0

    try {
      if (parsed.scheme == "file" || parsed.scheme == null) {
        val f = File(parsed.path ?: uriStr)
        accessible = f.exists() && f.canRead()
        if (accessible) {
          byteSize = f.length()
          displayName = f.name
        }
      } else {
        context.contentResolver.query(
          parsed,
          arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
          null,
          null,
          null,
        )?.use { cursor ->
          if (cursor.moveToFirst()) {
            val nIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            val sIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
            if (nIdx >= 0) displayName = cursor.getString(nIdx)
            if (sIdx >= 0 && !cursor.isNull(sIdx)) byteSize = cursor.getLong(sIdx)
          }
        }
        mimeType = context.contentResolver.getType(parsed)
        context.contentResolver.openFileDescriptor(parsed, "r")?.use { pfd ->
          accessible = true
          if (byteSize <= 0L && pfd.statSize > 0L) {
            byteSize = pfd.statSize
          }
        }
      }
    } catch (_: Exception) {
      accessible = false
    }

    if (accessible) {
      val mmr = MediaMetadataRetriever()
      try {
        if (parsed.scheme == "file" || parsed.scheme == null) {
          mmr.setDataSource(parsed.path ?: uriStr)
        } else {
          mmr.setDataSource(context, parsed)
        }
        durationMs = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
        width = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
        height = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
        if (mimeType == null) {
          mimeType = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_MIMETYPE)
        }
      } catch (_: Exception) {
      } finally {
        try {
          mmr.release()
        } catch (_: Exception) {
        }
      }
    }

    return mapOf(
      "accessible" to accessible,
      "byteSize" to byteSize.toDouble(),
      "displayName" to displayName,
      "mimeType" to mimeType,
      "durationMs" to durationMs.toDouble(),
      "width" to width,
      "height" to height,
    )
  }

  fun takePersistablePermission(context: Context, uriStr: String, writable: Boolean): Boolean {
    return try {
      val uri = Uri.parse(uriStr)
      val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or
        if (writable) Intent.FLAG_GRANT_WRITE_URI_PERMISSION else 0
      context.contentResolver.takePersistableUriPermission(uri, flags)
      true
    } catch (_: Exception) {
      false
    }
  }

  fun hashUriSha256Streaming(context: Context, uriStr: String): Map<String, Any?> {
    val digest = MessageDigest.getInstance("SHA-256")
    var totalRead = 0L
    val buffer = ByteArray(BUFFER_BYTES)
    openReadableStream(context, uriStr).use { input ->
      while (true) {
        val count = input.read(buffer)
        if (count <= 0) break
        digest.update(buffer, 0, count)
        totalRead += count
      }
    }
    val hex = digest.digest().joinToString("") { "%02x".format(it) }
    return mapOf(
      "sha256Hex" to hex,
      "byteSize" to totalRead.toDouble(),
    )
  }

  fun readUriChunkBase64(context: Context, uriStr: String, offset: Long, length: Int): Map<String, Any?> {
    val safeLen = length.coerceIn(1, MAX_CHUNK_BYTES)
    val parsed = Uri.parse(uriStr)
    val out = ByteArray(safeLen)
    var readTotal = 0

    if (parsed.scheme == "file" || parsed.scheme == null) {
      RandomAccessFile(File(parsed.path ?: uriStr), "r").use { raf ->
        if (offset > raf.length()) {
          return mapOf("bytesRead" to 0, "base64" to "", "sha256Hex" to "")
        }
        raf.seek(offset)
        while (readTotal < safeLen) {
          val n = raf.read(out, readTotal, safeLen - readTotal)
          if (n <= 0) break
          readTotal += n
        }
      }
    } else {
      context.contentResolver.openFileDescriptor(parsed, "r")?.use { pfd ->
        ParcelFileDescriptor.AutoCloseInputStream(pfd).use { fis ->
          if (offset > 0L) {
            try {
              fis.channel.position(offset)
            } catch (_: Exception) {
              var skipped = 0L
              val skipBuf = ByteArray(BUFFER_BYTES)
              while (skipped < offset) {
                val r = fis.read(skipBuf, 0, minOf(skipBuf.size.toLong(), offset - skipped).toInt())
                if (r <= 0) break
                skipped += r
              }
            }
          }
          while (readTotal < safeLen) {
            val n = fis.read(out, readTotal, safeLen - readTotal)
            if (n <= 0) break
            readTotal += n
          }
        }
      } ?: throw IllegalStateException("Unable to open media URI for reading.")
    }

    val slice = if (readTotal == out.size) out else out.copyOf(readTotal)
    val shaHex = MessageDigest.getInstance("SHA-256").digest(slice).joinToString("") { "%02x".format(it) }
    val b64 = Base64.encodeToString(slice, Base64.NO_WRAP)
    return mapOf(
      "bytesRead" to readTotal,
      "base64" to b64,
      "sha256Hex" to shaHex,
    )
  }

  private fun stagingDir(context: Context): File {
    val dir = File(context.cacheDir, STAGING_DIR)
    if (!dir.exists()) dir.mkdirs()
    return dir
  }

  private fun safeStagingFile(context: Context, transferId: String): File {
    val cleanId = transferId.replace(Regex("[^a-zA-Z0-9._-]"), "_")
    if (cleanId.isEmpty() || cleanId.contains("..")) {
      throw IllegalArgumentException("Invalid transfer staging identifier.")
    }
    return File(stagingDir(context), "$cleanId.part")
  }

  fun writeTempChunk(
    context: Context,
    transferId: String,
    offset: Long,
    base64Data: String,
    expectedChunkSha256: String?,
  ): Map<String, Any?> {
    val bytes = Base64.decode(base64Data, Base64.DEFAULT)
    val actualHash = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
    if (!expectedChunkSha256.isNullOrBlank() && !actualHash.equals(expectedChunkSha256, ignoreCase = true)) {
      return mapOf("ok" to false, "error" to "Chunk integrity check failed.", "actualSha256" to actualHash)
    }
    val partFile = safeStagingFile(context, transferId)
    RandomAccessFile(partFile, "rw").use { raf ->
      raf.seek(offset)
      raf.write(bytes)
    }
    return mapOf(
      "ok" to true,
      "bytesWritten" to bytes.size,
      "sha256Hex" to actualHash,
      "tempUri" to Uri.fromFile(partFile).toString(),
    )
  }

  private fun findTreeChildren(context: Context, treeUri: Uri): Map<String, Uri> {
    val children = mutableMapOf<String, Uri>()
    val treeDocId = DocumentsContract.getTreeDocumentId(treeUri)
    val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, treeDocId)
    context.contentResolver.query(
      childrenUri,
      arrayOf(
        DocumentsContract.Document.COLUMN_DOCUMENT_ID,
        DocumentsContract.Document.COLUMN_DISPLAY_NAME,
      ),
      null,
      null,
      null,
    )?.use { c ->
      val idIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
      val nameIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
      while (c.moveToNext()) {
        if (idIdx >= 0 && nameIdx >= 0) {
          val docId = c.getString(idIdx)
          val name = c.getString(nameIdx)
          if (docId != null && name != null) {
            children[name] = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
          }
        }
      }
    }
    return children
  }

  fun finalizeTempToDestination(
    context: Context,
    transferId: String,
    targetTreeUri: String?,
    privateSubfolder: String?,
    fileName: String,
    mimeType: String,
    expectedSha256: String,
    expectedSize: Long,
    collisionMode: String,
  ): Map<String, Any?> {
    val partFile = safeStagingFile(context, transferId)
    if (!partFile.exists()) {
      return mapOf("ok" to false, "error" to "Staging file not found.")
    }
    if (expectedSize > 0L && partFile.length() != expectedSize) {
      return mapOf("ok" to false, "error" to "Incomplete file size (${partFile.length()} of $expectedSize bytes).")
    }
    val verified = hashUriSha256Streaming(context, Uri.fromFile(partFile).toString())
    val actualHash = verified["sha256Hex"] as String
    if (!actualHash.equals(expectedSha256, ignoreCase = true)) {
      return mapOf("ok" to false, "error" to "Final SHA-256 verification failed.")
    }

    val safeName = sanitizeFilename(fileName)
    var finalUriStr: String
    if (!targetTreeUri.isNullOrBlank()) {
      val treeUri = Uri.parse(targetTreeUri)
      val treeParentUri = DocumentsContract.buildDocumentUriUsingTree(
        treeUri,
        DocumentsContract.getTreeDocumentId(treeUri),
      )
      val existingChildren = findTreeChildren(context, treeUri)
      var targetName = safeName
      val existingUri = existingChildren[targetName]
      if (existingUri != null) {
        when (collisionMode) {
          "skip" -> {
            partFile.delete()
            return mapOf(
              "ok" to true,
              "skipped" to true,
              "destinationUri" to existingUri.toString(),
              "sha256Hex" to actualHash,
              "byteSize" to expectedSize.toDouble(),
            )
          }
          "overwrite" -> {
            try {
              DocumentsContract.deleteDocument(context.contentResolver, existingUri)
            } catch (_: Exception) {
            }
          }
          else -> {
            val dot = safeName.lastIndexOf('.')
            val stem = if (dot > 0) safeName.substring(0, dot) else safeName
            val ext = if (dot > 0) safeName.substring(dot) else ""
            var n = 1
            while (existingChildren.containsKey("$stem ($n)$ext") && n < 200) n++
            targetName = "$stem ($n)$ext"
          }
        }
      }
      val docUri = DocumentsContract.createDocument(
        context.contentResolver,
        treeParentUri,
        mimeType.ifBlank { "application/octet-stream" },
        targetName,
      ) ?: return mapOf("ok" to false, "error" to "Android denied creating file in selected folder.")
      context.contentResolver.openOutputStream(docUri, "wt")?.use { outStream ->
        FileInputStream(partFile).use { inStream ->
          copyStream(inStream, outStream)
        }
      } ?: return mapOf("ok" to false, "error" to "Could not open destination stream.")
      finalUriStr = docUri.toString()
      partFile.delete()
    } else {
      val folder = File(context.filesDir, (privateSubfolder ?: "arya_media_vault").replace(Regex("[^a-zA-Z0-9_-]"), "_"))
      if (!folder.exists()) folder.mkdirs()
      var dest = File(folder, safeName)
      if (dest.exists()) {
        when (collisionMode) {
          "skip" -> {
            partFile.delete()
            return mapOf("ok" to true, "skipped" to true, "destinationUri" to Uri.fromFile(dest).toString(), "sha256Hex" to actualHash)
          }
          "overwrite" -> dest.delete()
          else -> {
            val dot = safeName.lastIndexOf('.')
            val stem = if (dot > 0) safeName.substring(0, dot) else safeName
            val ext = if (dot > 0) safeName.substring(dot) else ""
            var n = 1
            while (dest.exists() && n < 200) {
              dest = File(folder, "$stem ($n)$ext")
              n++
            }
          }
        }
      }
      if (!partFile.renameTo(dest)) {
        FileInputStream(partFile).use { input ->
          dest.outputStream().use { output ->
            copyStream(input, output)
          }
        }
        partFile.delete()
      }
      finalUriStr = Uri.fromFile(dest).toString()
    }

    return mapOf(
      "ok" to true,
      "skipped" to false,
      "destinationUri" to finalUriStr,
      "sha256Hex" to actualHash,
      "byteSize" to expectedSize.toDouble(),
    )
  }

  fun cleanupStaging(context: Context, transferId: String?): Map<String, Any> {
    val dir = stagingDir(context)
    var removedCount = 0
    var freedBytes = 0L
    if (!transferId.isNullOrBlank()) {
      val f = safeStagingFile(context, transferId)
      if (f.exists()) {
        freedBytes += f.length()
        if (f.delete()) removedCount++
      }
    } else {
      dir.listFiles()?.forEach { f ->
        freedBytes += f.length()
        if (f.delete()) removedCount++
      }
    }
    return mapOf("removedCount" to removedCount, "freedBytes" to freedBytes.toDouble())
  }

  fun getStorageOverview(context: Context, treeUriStr: String?): Map<String, Any?> {
    val stat = StatFs(context.filesDir.absolutePath)
    val internalFreeBytes = stat.availableBytes
    val internalTotalBytes = stat.totalBytes

    fun dirSize(dir: File): Long {
      if (!dir.exists()) return 0L
      var sum = 0L
      dir.walkTopDown().forEach { if (it.isFile) sum += it.length() }
      return sum
    }

    val cacheBytes = dirSize(context.cacheDir)
    val stagingTempBytes = dirSize(stagingDir(context))
    val appMediaVaultBytes = dirSize(File(context.filesDir, "arya_media_vault"))

    var safAccessible = false
    var safFileCount = 0
    if (!treeUriStr.isNullOrBlank()) {
      try {
        val children = findTreeChildren(context, Uri.parse(treeUriStr))
        safAccessible = true
        safFileCount = children.size
      } catch (_: Exception) {
        safAccessible = false
      }
    }

    return mapOf(
      "internalFreeBytes" to internalFreeBytes.toDouble(),
      "internalTotalBytes" to internalTotalBytes.toDouble(),
      "cacheBytes" to cacheBytes.toDouble(),
      "stagingTempBytes" to stagingTempBytes.toDouble(),
      "appMediaVaultBytes" to appMediaVaultBytes.toDouble(),
      "safAccessible" to safAccessible,
      "safFileCount" to safFileCount,
    )
  }

  fun getLocalWifiIpAddress(context: Context): String? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return null
    val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return null
    val activeNet = cm.activeNetwork ?: return null
    val caps = cm.getNetworkCapabilities(activeNet) ?: return null
    if (!caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) return null
    val links = cm.getLinkProperties(activeNet) ?: return null
    for (linkAddr in links.linkAddresses) {
      val addr = linkAddr.address
      if (addr is Inet4Address && !addr.isLoopbackAddress && addr.isSiteLocalAddress) {
        return addr.hostAddress
      }
    }
    return null
  }

  fun startLanServer(context: Context, keyBase64: String, transferId: String): Map<String, Any?> {
    stopLanServer()
    val key = Base64.decode(keyBase64, Base64.DEFAULT)
    if (key.size != 32) throw IllegalArgumentException("LAN transfer key must be 32 bytes.")
    val ss = ServerSocket()
    ss.reuseAddress = true
    ss.bind(InetSocketAddress("0.0.0.0", 0))
    lanServerSocket = ss
    lanSessionKey = key
    lanServerRunning = true

    lanExecutor.execute {
      while (lanServerRunning) {
        try {
          val sock = ss.accept()
          lanExecutor.execute { handleLanClient(sock, context, key, transferId) }
        } catch (_: Exception) {
          if (!lanServerRunning) break
        }
      }
    }
    return mapOf("port" to ss.localPort, "host" to getLocalWifiIpAddress(context))
  }

  fun stopLanServer(): Boolean {
    lanServerRunning = false
    try {
      lanServerSocket?.close()
    } catch (_: Exception) {
    }
    lanServerSocket = null
    lanSessionKey?.fill(0)
    lanSessionKey = null
    return true
  }

  private fun handleLanClient(sock: Socket, context: Context, key: ByteArray, expectedTransferId: String) {
    sock.soTimeout = 15_000
    sock.use { s ->
      val din = DataInputStream(BufferedInputStream(s.getInputStream()))
      val dout = DataOutputStream(BufferedOutputStream(s.getOutputStream()))
      val cmd = din.readUTF()
      if (cmd == "PING") {
        val nonce = din.readUTF()
        val mac = hmacSha256Hex(key, "$expectedTransferId:$nonce")
        dout.writeUTF(mac)
        dout.flush()
        return
      }
      if (cmd == "CHUNK") {
        val tId = din.readUTF()
        if (tId != expectedTransferId) {
          dout.writeUTF("ERR:mismatch")
          dout.flush()
          return
        }
        val offset = din.readLong()
        val chunkIdx = din.readInt()
        val iv = ByteArray(12)
        din.readFully(iv)
        val encLen = din.readInt()
        if (encLen <= 16 || encLen > MAX_CHUNK_BYTES + 64) {
          dout.writeUTF("ERR:size")
          dout.flush()
          return
        }
        val encBytes = ByteArray(encLen)
        din.readFully(encBytes)

        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv))
        cipher.updateAAD("$tId:$chunkIdx:$offset".toByteArray(Charsets.UTF_8))
        val plain = cipher.doFinal(encBytes)
        val partFile = safeStagingFile(context, tId)
        RandomAccessFile(partFile, "rw").use { raf ->
          raf.seek(offset)
          raf.write(plain)
        }
        val hashHex = MessageDigest.getInstance("SHA-256").digest(plain).joinToString("") { "%02x".format(it) }
        dout.writeUTF("OK:$hashHex")
        dout.flush()
        return
      }
      if (cmd == "STREAM_PULL") {
        val streamId = din.readUTF()
        val streamUri = hostStreamUris[streamId]
        if (streamUri == null) {
          dout.writeUTF("ERR:stream_not_registered")
          dout.flush()
          return
        }
        val offset = din.readLong().coerceAtLeast(0L)
        val reqLen = din.readInt().coerceIn(1, MAX_CHUNK_BYTES)
        val readRes = readUriChunkBase64(context, streamUri, offset, reqLen)
        val b64 = readRes["base64"] as? String ?: ""
        val plain = if (b64.isEmpty()) ByteArray(0) else Base64.decode(b64, Base64.DEFAULT)
        val iv = ByteArray(12).also { SecureRandom().nextBytes(it) }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv))
        cipher.updateAAD("$streamId:$offset:${plain.size}".toByteArray(Charsets.UTF_8))
        val enc = cipher.doFinal(plain)
        dout.writeUTF("OK")
        dout.write(iv)
        dout.writeInt(enc.size)
        dout.write(enc)
        dout.flush()
      }
    }
  }

  fun registerHostStreamSource(streamId: String, uriStr: String): Boolean {
    hostStreamUris[streamId] = uriStr
    return true
  }

  fun unregisterHostStreamSource(streamId: String): Boolean {
    hostStreamUris.remove(streamId)
    return true
  }

  fun pullRemoteStreamChunkOverLan(
    host: String,
    port: Int,
    keyBase64: String,
    streamId: String,
    offset: Long,
    length: Int,
  ): ByteArray? {
    return try {
      val key = Base64.decode(keyBase64, Base64.DEFAULT)
      val safeLen = length.coerceIn(1, 256 * 1024)
      Socket().use { s ->
        s.connect(InetSocketAddress(host, port), 900)
        s.soTimeout = 8_000
        val dout = DataOutputStream(BufferedOutputStream(s.getOutputStream()))
        val din = DataInputStream(BufferedInputStream(s.getInputStream()))
        dout.writeUTF("STREAM_PULL")
        dout.writeUTF(streamId)
        dout.writeLong(offset)
        dout.writeInt(safeLen)
        dout.flush()
        val status = din.readUTF()
        if (status != "OK") return null
        val iv = ByteArray(12)
        din.readFully(iv)
        val encLen = din.readInt()
        if (encLen < 16 || encLen > MAX_CHUNK_BYTES + 64) return null
        val enc = ByteArray(encLen)
        din.readFully(enc)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv))
        val approxPlainLen = encLen - 16
        cipher.updateAAD("$streamId:$offset:$approxPlainLen".toByteArray(Charsets.UTF_8))
        cipher.doFinal(enc)
      }
    } catch (_: Exception) {
      null
    }
  }

  fun fulfillRemoteRangeRequest(requestId: String, base64Data: String): Boolean {
    val pending = pendingRemoteRanges.remove(requestId) ?: return false
    pending.bytes = if (base64Data.isEmpty()) ByteArray(0) else Base64.decode(base64Data, Base64.DEFAULT)
    pending.latch.countDown()
    return true
  }

  fun failRemoteRangeRequest(requestId: String, errorMsg: String): Boolean {
    val pending = pendingRemoteRanges.remove(requestId) ?: return false
    pending.error = errorMsg
    pending.latch.countDown()
    return true
  }

  fun startRemoteStreamProxy(
    proxyId: String,
    mimeType: String,
    totalBytes: Long,
    token: String,
    streamId: String,
    lanHost: String?,
    lanPort: Int,
    lanKeyBase64: String?,
    onRequestChunk: (requestId: String, offset: Long, length: Int) -> Unit,
  ): String {
    stopLoopbackMediaProxy(proxyId)
    val ss = ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"))
    val active = java.util.concurrent.atomic.AtomicBoolean(true)
    loopbackServers[proxyId] = ss to { active.set(false) }

    proxyExecutor.execute {
      while (active.get()) {
        try {
          val sock = ss.accept()
          proxyExecutor.execute {
            serveRemoteHttpRange(
              sock = sock,
              mimeType = mimeType,
              fileLen = totalBytes,
              expectedToken = token,
              streamId = streamId,
              lanHost = lanHost,
              lanPort = lanPort,
              lanKeyBase64 = lanKeyBase64,
              onRequestChunk = onRequestChunk,
            )
          }
        } catch (_: Exception) {
          if (!active.get()) break
        }
      }
    }
    return "http://127.0.0.1:${ss.localPort}/stream?token=$token"
  }

  private fun serveRemoteHttpRange(
    sock: Socket,
    mimeType: String,
    fileLen: Long,
    expectedToken: String,
    streamId: String,
    lanHost: String?,
    lanPort: Int,
    lanKeyBase64: String?,
    onRequestChunk: (requestId: String, offset: Long, length: Int) -> Unit,
  ) {
    sock.use { s ->
      val reader = s.getInputStream().bufferedReader()
      val reqLine = reader.readLine() ?: return
      if (!reqLine.contains("token=$expectedToken")) {
        s.getOutputStream().write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n".toByteArray())
        return
      }
      var rangeHeader: String? = null
      while (true) {
        val line = reader.readLine() ?: break
        if (line.isEmpty()) break
        if (line.startsWith("Range:", ignoreCase = true)) {
          rangeHeader = line.substringAfter(":").trim()
        }
      }
      var start = 0L
      var end = maxOf(0L, fileLen - 1)
      var partial = false
      if (rangeHeader != null && rangeHeader.startsWith("bytes=")) {
        val spec = rangeHeader.removePrefix("bytes=").split("-")
        start = spec[0].toLongOrNull()?.coerceAtLeast(0L) ?: 0L
        end = spec.getOrNull(1)?.toLongOrNull()?.coerceAtMost(maxOf(0L, fileLen - 1)) ?: maxOf(0L, fileLen - 1)
        partial = true
      }
      val contentLen = if (fileLen <= 0L) 0L else maxOf(0L, end - start + 1)
      val status = if (partial) "206 Partial Content" else "200 OK"
      val headers = buildString {
        append("HTTP/1.1 $status\r\n")
        append("Content-Type: ${mimeType.ifBlank { "video/mp4" }}\r\n")
        append("Accept-Ranges: bytes\r\n")
        append("Content-Length: $contentLen\r\n")
        if (partial && fileLen > 0L) {
          append("Content-Range: bytes $start-$end/$fileLen\r\n")
        }
        append("Connection: close\r\n\r\n")
      }
      val out = BufferedOutputStream(s.getOutputStream())
      out.write(headers.toByteArray(Charsets.US_ASCII))
      val chunkSize = 112 * 1024
      var lanReachable = !lanHost.isNullOrBlank() && lanPort > 0 && !lanKeyBase64.isNullOrBlank()
      var cursor = start
      while (cursor <= end && fileLen > 0L) {
        val toRead = minOf(chunkSize.toLong(), end - cursor + 1).toInt()
        var chunkBytes: ByteArray? = null
        if (lanReachable && !lanHost.isNullOrBlank() && lanPort > 0 && !lanKeyBase64.isNullOrBlank()) {
          chunkBytes = pullRemoteStreamChunkOverLan(lanHost, lanPort, lanKeyBase64, streamId, cursor, toRead)
          if (chunkBytes == null) {
            // Over long distance / cellular, avoid retrying unreachable private LAN IP on every chunk.
            lanReachable = false
          }
        }
        if (chunkBytes == null) {
          val reqId = java.util.UUID.randomUUID().toString()
          val pending = PendingRemoteRange()
          pendingRemoteRanges[reqId] = pending
          onRequestChunk(reqId, cursor, toRead)
          val ok = pending.latch.await(15, TimeUnit.SECONDS)
          pendingRemoteRanges.remove(reqId)
          if (!ok || pending.error != null) break
          chunkBytes = pending.bytes
        }
        if (chunkBytes == null || chunkBytes.isEmpty()) break
        out.write(chunkBytes)
        cursor += chunkBytes.size
      }
      out.flush()
    }
  }

  fun probeLanEndpoint(host: String, port: Int, keyBase64: String, transferId: String): Boolean {
    return try {
      val key = Base64.decode(keyBase64, Base64.DEFAULT)
      val nonce = java.util.UUID.randomUUID().toString()
      val expectedMac = hmacSha256Hex(key, "$transferId:$nonce")
      Socket().use { s ->
        s.connect(InetSocketAddress(host, port), 1800)
        s.soTimeout = 2000
        val dout = DataOutputStream(BufferedOutputStream(s.getOutputStream()))
        val din = DataInputStream(BufferedInputStream(s.getInputStream()))
        dout.writeUTF("PING")
        dout.writeUTF(nonce)
        dout.flush()
        val actualMac = din.readUTF()
        actualMac.equals(expectedMac, ignoreCase = true)
      }
    } catch (_: Exception) {
      false
    }
  }

  fun sendUriChunkOverLan(
    context: Context,
    host: String,
    port: Int,
    keyBase64: String,
    transferId: String,
    uriStr: String,
    chunkIndex: Int,
    offset: Long,
    length: Int,
  ): Map<String, Any?> {
    val key = Base64.decode(keyBase64, Base64.DEFAULT)
    val readRes = readUriChunkBase64(context, uriStr, offset, length)
    val plain = Base64.decode(readRes["base64"] as String, Base64.DEFAULT)
    val iv = ByteArray(12).also { SecureRandom().nextBytes(it) }
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv))
    cipher.updateAAD("$transferId:$chunkIndex:$offset".toByteArray(Charsets.UTF_8))
    val enc = cipher.doFinal(plain)

    Socket().use { s ->
      s.connect(InetSocketAddress(host, port), 3000)
      s.soTimeout = 10_000
      val dout = DataOutputStream(BufferedOutputStream(s.getOutputStream()))
      val din = DataInputStream(BufferedInputStream(s.getInputStream()))
      dout.writeUTF("CHUNK")
      dout.writeUTF(transferId)
      dout.writeLong(offset)
      dout.writeInt(chunkIndex)
      dout.write(iv)
      dout.writeInt(enc.size)
      dout.write(enc)
      dout.flush()
      val ack = din.readUTF()
      if (!ack.startsWith("OK:")) {
        return mapOf("ok" to false, "error" to ack)
      }
      return mapOf(
        "ok" to true,
        "bytesSent" to plain.size,
        "sha256Hex" to ack.removePrefix("OK:"),
      )
    }
  }

  fun startLoopbackMediaProxy(
    context: Context,
    proxyId: String,
    uriStr: String,
    mimeType: String,
    totalBytes: Long,
    token: String,
  ): String {
    stopLoopbackMediaProxy(proxyId)
    val ss = ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"))
    val active = java.util.concurrent.atomic.AtomicBoolean(true)
    loopbackServers[proxyId] = ss to { active.set(false) }

    proxyExecutor.execute {
      while (active.get()) {
        try {
          val sock = ss.accept()
          proxyExecutor.execute {
            serveLoopbackRange(sock, context, uriStr, mimeType, totalBytes, token)
          }
        } catch (_: Exception) {
          if (!active.get()) break
        }
      }
    }
    return "http://127.0.0.1:${ss.localPort}/media?token=$token"
  }

  fun stopLoopbackMediaProxy(proxyId: String): Boolean {
    val pair = loopbackServers.remove(proxyId) ?: return false
    pair.second()
    try {
      pair.first.close()
    } catch (_: Exception) {
    }
    return true
  }

  private fun serveLoopbackRange(
    sock: Socket,
    context: Context,
    uriStr: String,
    mimeType: String,
    declaredTotal: Long,
    expectedToken: String,
  ) {
    sock.use { s ->
      val reader = s.getInputStream().bufferedReader()
      val reqLine = reader.readLine() ?: return
      if (!reqLine.contains("token=$expectedToken")) {
        s.getOutputStream().write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n".toByteArray())
        return
      }
      var rangeHeader: String? = null
      while (true) {
        val line = reader.readLine() ?: break
        if (line.isEmpty()) break
        if (line.startsWith("Range:", ignoreCase = true)) {
          rangeHeader = line.substringAfter(":").trim()
        }
      }
      val inspect = inspectMediaUri(context, uriStr)
      val fileLen = maxOf((inspect["byteSize"] as? Double)?.toLong() ?: 0L, declaredTotal)
      var start = 0L
      var end = maxOf(0L, fileLen - 1)
      var partial = false
      if (rangeHeader != null && rangeHeader.startsWith("bytes=")) {
        val spec = rangeHeader.removePrefix("bytes=").split("-")
        start = spec[0].toLongOrNull()?.coerceAtLeast(0L) ?: 0L
        end = spec.getOrNull(1)?.toLongOrNull()?.coerceAtMost(maxOf(0L, fileLen - 1)) ?: maxOf(0L, fileLen - 1)
        partial = true
      }
      val contentLen = if (fileLen <= 0L) 0L else maxOf(0L, end - start + 1)
      val status = if (partial) "206 Partial Content" else "200 OK"
      val headers = buildString {
        append("HTTP/1.1 $status\r\n")
        append("Content-Type: ${mimeType.ifBlank { "video/mp4" }}\r\n")
        append("Accept-Ranges: bytes\r\n")
        append("Content-Length: $contentLen\r\n")
        if (partial && fileLen > 0L) {
          append("Content-Range: bytes $start-$end/$fileLen\r\n")
        }
        append("Connection: close\r\n\r\n")
      }
      val out = BufferedOutputStream(s.getOutputStream())
      out.write(headers.toByteArray(Charsets.US_ASCII))
      val chunkSize = 256 * 1024
      var cursor = start
      while (cursor <= end && fileLen > 0L) {
        val toRead = minOf(chunkSize.toLong(), end - cursor + 1).toInt()
        val chunk = readUriChunkBase64(context, uriStr, cursor, toRead)
        val b64 = chunk["base64"] as? String ?: break
        if (b64.isEmpty()) break
        val bytes = Base64.decode(b64, Base64.DEFAULT)
        if (bytes.isEmpty()) break
        out.write(bytes)
        cursor += bytes.size
      }
      out.flush()
    }
  }

  private fun openReadableStream(context: Context, uriStr: String): InputStream {
    val parsed = Uri.parse(uriStr)
    return if (parsed.scheme == "file" || parsed.scheme == null) {
      FileInputStream(File(parsed.path ?: uriStr))
    } else {
      context.contentResolver.openInputStream(parsed)
        ?: throw IllegalStateException("Cannot open media stream.")
    }
  }

  private fun hmacSha256Hex(key: ByteArray, msg: String): String {
    val mac = Mac.getInstance("HmacSHA256")
    mac.init(SecretKeySpec(key, "HmacSHA256"))
    return mac.doFinal(msg.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
  }

  private fun copyStream(input: InputStream, output: OutputStream) {
    val buf = ByteArray(BUFFER_BYTES)
    while (true) {
      val n = input.read(buf)
      if (n <= 0) break
      output.write(buf, 0, n)
    }
    output.flush()
  }

  private fun sanitizeFilename(raw: String): String {
    val base = raw.substringAfterLast('/').substringAfterLast('\\')
    val clean = base.replace(Regex("[^a-zA-Z0-9._ -]"), "_").trim()
    return clean.ifBlank { "arya_media_${System.currentTimeMillis()}" }.take(120)
  }

  /**
   * Composes a non-destructive Couple Photo Studio collage / filtered portrait using bounded
   * inSampleSize decoding so large smartphone images never exhaust memory on 3-4 GB RAM devices.
   * Never overwrites any input URI.
   */
  fun composePhotoStudioImage(
    context: Context,
    slots: List<Map<String, Any?>>,
    layoutId: String,
    backgroundHex: String,
    frameColorHex: String,
    frameWidthDp: Double,
    cornerRadiusDp: Double,
    colorMatrixFloats: List<Double>,
    captionText: String,
    captionColorHex: String,
    outputFileName: String,
    targetTreeUri: String?,
  ): Map<String, Any?> {
    val outW = 1080
    val outH = if (layoutId == "quad-memories" || layoutId == "duo-side") 1080 else 1350
    val bitmap = Bitmap.createBitmap(outW, outH, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)

    val bgColor = parseSafeColor(backgroundHex, Color.parseColor("#140524"))
    canvas.drawColor(bgColor)

    val padding = 44f
    val gap = 26f
    val footerReserve = if (captionText.isNotBlank()) 110f else 0f
    val innerW = outW - padding * 2f
    val innerH = outH - padding * 2f - footerReserve

    val rects: List<RectF> = when (layoutId) {
      "duo-side" -> {
        val w = (innerW - gap) / 2f
        listOf(RectF(padding, padding, padding + w, padding + innerH), RectF(padding + w + gap, padding, padding + innerW, padding + innerH))
      }
      "duo-stack" -> {
        val h = (innerH - gap) / 2f
        listOf(RectF(padding, padding, padding + innerW, padding + h), RectF(padding, padding + h + gap, padding + innerW, padding + innerH))
      }
      "trio-editorial" -> {
        val topH = (innerH - gap) * 0.56f
        val botW = (innerW - gap) / 2f
        listOf(
          RectF(padding, padding, padding + innerW, padding + topH),
          RectF(padding, padding + topH + gap, padding + botW, padding + innerH),
          RectF(padding + botW + gap, padding + topH + gap, padding + innerW, padding + innerH),
        )
      }
      "quad-memories" -> {
        val w = (innerW - gap) / 2f
        val h = (innerH - gap) / 2f
        listOf(
          RectF(padding, padding, padding + w, padding + h),
          RectF(padding + w + gap, padding, padding + innerW, padding + h),
          RectF(padding, padding + h + gap, padding + w, padding + innerH),
          RectF(padding + w + gap, padding + h + gap, padding + innerW, padding + innerH),
        )
      }
      else -> listOf(RectF(padding, padding, padding + innerW, padding + innerH))
    }

    val cmArray = FloatArray(20) { idx ->
      colorMatrixFloats.getOrNull(idx)?.toFloat()
        ?: if (idx % 6 == 0) 1f else 0f
    }
    val imgPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
      colorFilter = ColorMatrixColorFilter(ColorMatrix(cmArray))
    }
    val frameStrokePx = (frameWidthDp.toFloat().coerceIn(0f, 16f)) * 2.5f
    val cornerPx = (cornerRadiusDp.toFloat().coerceIn(0f, 36f)) * 2.5f
    val framePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = frameStrokePx
      color = parseSafeColor(frameColorHex, Color.parseColor("#F5D28A"))
    }
    val slotFillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.argb(38, 255, 255, 255)
    }

    for (i in rects.indices) {
      val rect = rects[i]
      val slot = slots.getOrNull(i)
      val uriStr = slot?.get("uri") as? String
      if (uriStr.isNullOrBlank()) {
        canvas.drawRoundRect(rect, cornerPx, cornerPx, slotFillPaint)
        continue
      }
      val rotDeg = (slot["rotationDeg"] as? Number)?.toFloat() ?: 0f
      val zoom = ((slot["zoom"] as? Number)?.toFloat() ?: 1f).coerceIn(1f, 2.4f)
      val decoded = decodeSampledAndRotatedBitmap(context, uriStr, rect.width().toInt().coerceAtLeast(360), rect.height().toInt().coerceAtLeast(360), rotDeg)
      if (decoded != null) {
        try {
          val saveCount = canvas.save()
          val clipPath = android.graphics.Path().apply { addRoundRect(rect, cornerPx, cornerPx, android.graphics.Path.Direction.CW) }
          canvas.clipPath(clipPath)

          val srcW = decoded.width.toFloat()
          val srcH = decoded.height.toFloat()
          val baseScale = maxOf(rect.width() / srcW, rect.height() / srcH) * zoom
          val drawnW = srcW * baseScale
          val drawnH = srcH * baseScale
          val left = rect.centerX() - drawnW / 2f
          val top = rect.centerY() - drawnH / 2f
          val dest = RectF(left, top, left + drawnW, top + drawnH)
          canvas.drawBitmap(decoded, null, dest, imgPaint)
          canvas.restoreToCount(saveCount)
        } finally {
          decoded.recycle()
        }
      } else {
        canvas.drawRoundRect(rect, cornerPx, cornerPx, slotFillPaint)
      }
      if (frameStrokePx > 0.5f) {
        canvas.drawRoundRect(rect, cornerPx, cornerPx, framePaint)
      }
    }

    if (captionText.isNotBlank()) {
      val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = parseSafeColor(captionColorHex, Color.WHITE)
        textSize = 40f
        textAlign = Paint.Align.CENTER
        typeface = android.graphics.Typeface.SERIF
      }
      canvas.drawText(captionText.take(72), outW / 2f, outH - padding - 18f, textPaint)
    }

    val safeName = sanitizeFilename(outputFileName).let { if (it.endsWith(".jpg", true)) it else "$it.jpg" }
    val exportDir = File(context.filesDir, "photo_studio_exports").apply { mkdirs() }
    val outFile = File(exportDir, safeName)
    FileOutputStream(outFile).use { fos ->
      bitmap.compress(Bitmap.CompressFormat.JPEG, 92, fos)
      fos.flush()
    }
    bitmap.recycle()

    var finalUri = Uri.fromFile(outFile).toString()
    var savedLocation = "App Private Studio Folder"
    if (!targetTreeUri.isNullOrBlank()) {
      val safUri = saveFileCopyToSafFolder(context, outFile, targetTreeUri, safeName, "image/jpeg")
      if (!safUri.isNullOrBlank()) {
        finalUri = safUri
        savedLocation = "Selected Phone Folder"
      }
    }
    return mapOf(
      "ok" to true,
      "uri" to finalUri,
      "localCacheUri" to Uri.fromFile(outFile).toString(),
      "fileName" to safeName,
      "byteSize" to outFile.length(),
      "savedLocation" to savedLocation,
    )
  }

  private fun saveFileCopyToSafFolder(
    context: Context,
    sourceFile: File,
    targetTreeUri: String,
    fileName: String,
    mimeType: String,
  ): String? {
    return try {
      val treeUri = Uri.parse(targetTreeUri)
      val treeParentUri = DocumentsContract.buildDocumentUriUsingTree(
        treeUri,
        DocumentsContract.getTreeDocumentId(treeUri),
      )
      val existingChildren = findTreeChildren(context, treeUri)
      var targetName = fileName
      if (existingChildren.containsKey(targetName)) {
        val dot = fileName.lastIndexOf('.')
        val stem = if (dot > 0) fileName.substring(0, dot) else fileName
        val ext = if (dot > 0) fileName.substring(dot) else ""
        var n = 1
        while (existingChildren.containsKey("$stem ($n)$ext") && n < 200) n++
        targetName = "$stem ($n)$ext"
      }
      val docUri = DocumentsContract.createDocument(
        context.contentResolver,
        treeParentUri,
        mimeType.ifBlank { "image/jpeg" },
        targetName,
      ) ?: return null
      context.contentResolver.openOutputStream(docUri, "wt")?.use { outStream ->
        FileInputStream(sourceFile).use { inStream ->
          copyStream(inStream, outStream)
        }
      } ?: return null
      docUri.toString()
    } catch (_: Exception) {
      null
    }
  }

  private fun parseSafeColor(hex: String, fallback: Int): Int {
    return try {
      Color.parseColor(hex)
    } catch (_: Throwable) {
      fallback
    }
  }

  private fun decodeSampledAndRotatedBitmap(
    context: Context,
    uriStr: String,
    reqWidth: Int,
    reqHeight: Int,
    extraRotationDeg: Float,
  ): Bitmap? {
    val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    openReadableStream(context, uriStr).use { BitmapFactory.decodeStream(it, null, opts) }
    if (opts.outWidth <= 0 || opts.outHeight <= 0) return null

    var sample = 1
    while (opts.outHeight / (sample * 2) >= reqHeight && opts.outWidth / (sample * 2) >= reqWidth) {
      sample *= 2
    }
    val decodeOpts = BitmapFactory.Options().apply {
      inSampleSize = sample
      inPreferredConfig = Bitmap.Config.ARGB_8888
    }
    val raw = openReadableStream(context, uriStr).use { BitmapFactory.decodeStream(it, null, decodeOpts) }
      ?: return null

    var exifRot = 0f
    try {
      openReadableStream(context, uriStr).use { ins ->
        val exif = ExifInterface(ins)
        exifRot = when (exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
          ExifInterface.ORIENTATION_ROTATE_90 -> 90f
          ExifInterface.ORIENTATION_ROTATE_180 -> 180f
          ExifInterface.ORIENTATION_ROTATE_270 -> 270f
          else -> 0f
        }
      }
    } catch (_: Throwable) {}

    val totalRot = (exifRot + extraRotationDeg) % 360f
    if (totalRot == 0f) return raw
    val m = Matrix().apply { postRotate(totalRot) }
    val rotated = Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, m, true)
    if (rotated !== raw) raw.recycle()
    return rotated
  }
}
