package expo.modules.aaruaudiosystem

import com.google.firebase.messaging.RemoteMessage
import expo.modules.notifications.service.ExpoFirebaseMessagingService
import org.json.JSONObject

/**
 * Firebase Cloud Messaging entry point for Android.
 *
 * Incoming-call and call-dismiss pushes are data-only messages, so they reach
 * this service even when the app is in the background, locked or swiped away.
 * That lets the native incoming-call ring and notification (with Answer and
 * Decline buttons) start without the JS process.
 *
 * Every other message is passed to Expo's notifications delegate so normal
 * message pushes keep working as before.
 */
class IncomingCallFcmService : ExpoFirebaseMessagingService() {
  override fun onMessageReceived(remoteMessage: RemoteMessage) {
    val data = extractCustomData(remoteMessage)
    when (data["type"]) {
      "incoming_call" -> {
        val callType = data["callType"] ?: "voice"
        // Never show the caller's name on the closed-app / lock-screen alert.
        // The real name appears inside the app after it is opened.
        IncomingCallNotifier.start(
          context = applicationContext,
          callerName = "Private call",
          callType = callType,
          callId = data["callId"].orEmpty(),
          ringtoneRef = data["ringtoneRef"]?.trim()?.takeIf { it.isNotEmpty() },
          vibrate = data["vibrate"] != "0",
        )
      }
      "call_dismiss" -> {
        IncomingCallNotifier.stop(applicationContext)
      }
      else -> super.onMessageReceived(remoteMessage)
    }
  }

  /**
   * Expo Push Service sends the custom `data` object as a JSON string under
   * the FCM `body` data key. Direct FCM senders use flat keys. Read both so
   * call type, caller name and call id work in all cases.
   */
  private fun extractCustomData(remoteMessage: RemoteMessage): Map<String, String> {
    val raw = remoteMessage.data
    val wrapped = raw["body"]?.trim()
    if (!wrapped.isNullOrEmpty() && wrapped.startsWith("{")) {
      try {
        val json = JSONObject(wrapped)
        val parsed = HashMap<String, String>()
        val keys = json.keys()
        while (keys.hasNext()) {
          val key = keys.next()
          if (!json.isNull(key)) {
            parsed[key] = json.optString(key, "")
          }
        }
        if (parsed.isNotEmpty()) {
          return parsed
        }
      } catch (_: Exception) {
        // Fall through to the flat data map.
      }
    }
    return raw
  }
}
