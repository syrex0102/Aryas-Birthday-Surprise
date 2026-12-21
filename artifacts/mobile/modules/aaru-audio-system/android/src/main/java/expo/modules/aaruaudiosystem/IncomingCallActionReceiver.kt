package expo.modules.aaruaudiosystem

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Handles the Decline and dismiss actions on the incoming-call notification.
 *
 * It stops the ring, closes the native call screen and the notification right
 * away, then tells the backend (call-answer, decision reject) so the caller
 * stops ringing. The app UI does not open.
 */
class IncomingCallActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    val action = intent?.action
    if (action != ACTION_DECLINE && action != ACTION_DISMISS) return
    val appContext = context.applicationContext
    val callId = intent?.getStringExtra(EXTRA_CALL_ID).orEmpty()
    IncomingCallNotifier.stop(appContext)
    if (action == ACTION_DECLINE && callId.isNotBlank()) {
      val pendingResult = goAsync()
      CallDeclineSender.send(appContext, callId) { pendingResult.finish() }
    }
  }

  companion object {
    const val ACTION_DECLINE = "expo.modules.aaruaudiosystem.action.DECLINE_CALL"
    const val ACTION_DISMISS = "expo.modules.aaruaudiosystem.action.DISMISS_CALL"
    const val EXTRA_CALL_ID = "callId"
  }
}
