package expo.modules.aaruaudiosystem

import android.content.Context
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Sends a background call reject with the short-lived access token kept by
 * CallActionStore. Shared by the Decline notification action and the native
 * full-screen call screen, so Decline never needs to open the app.
 */
object CallDeclineSender {
  fun send(context: Context, callId: String, onDone: () -> Unit = {}) {
    if (callId.isBlank()) {
      onDone()
      return
    }
    val appContext = context.applicationContext
    val auth = CallActionStore.readAuth(appContext)
    if (auth == null) {
      onDone()
      return
    }
    val now = System.currentTimeMillis()
    if (auth.expiresAtMs > 0 && auth.expiresAtMs <= now) {
      onDone()
      return
    }
    Thread {
      try {
        val conn = URL("${auth.supabaseUrl}/functions/v1/private-vault")
          .openConnection() as HttpURLConnection
        try {
          conn.requestMethod = "POST"
          conn.connectTimeout = 8000
          conn.readTimeout = 8000
          conn.doOutput = true
          conn.setRequestProperty("Content-Type", "application/json")
          conn.setRequestProperty("apikey", auth.anonKey)
          conn.setRequestProperty("Authorization", "Bearer ${auth.accessToken}")
          val body = JSONObject()
            .put("action", "call-answer")
            .put("vaultId", auth.vaultId)
            .put("deviceId", auth.deviceId)
            .put("callId", callId)
            .put("decision", "reject")
            .toString()
          conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
          conn.responseCode
        } finally {
          conn.disconnect()
        }
      } catch (_: Exception) {
        // An offline decline still stops the local ring; the caller times out.
      } finally {
        onDone()
      }
    }.start()
  }
}
