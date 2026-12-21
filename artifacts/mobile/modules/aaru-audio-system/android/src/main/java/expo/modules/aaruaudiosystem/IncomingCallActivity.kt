package expo.modules.aaruaudiosystem

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Native full-screen incoming-call screen.
 *
 * Shown by the full-screen intent from the incoming-call notification. It works
 * over the lock screen and wakes the display, with the caller name and large
 * Answer / Decline buttons. It does not need the React app or the vault unlock
 * to appear.
 *
 * Answer launches the app with the answer action so JS can start the encrypted
 * call. Decline rejects the call in the background and closes the screen.
 */
class IncomingCallActivity : Activity() {
  private var callId: String = ""
  private var callerName: String = "Your partner"
  private var callType: String = "voice"
  private var answered = false
  private var declined = false

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    readExtras(intent)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(
        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
          WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
          WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD,
      )
    }
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    window.statusBarColor = Color.TRANSPARENT

    setContentView(buildContentView())
    IncomingCallNotifier.attachScreen(this)
  }

  override fun onNewIntent(intent: Intent?) {
    super.onNewIntent(intent)
    setIntent(intent)
    readExtras(intent)
    setContentView(buildContentView())
  }

  override fun onDestroy() {
    IncomingCallNotifier.detachScreen(this)
    super.onDestroy()
  }

  @Deprecated("Deprecated in Java")
  override fun onBackPressed() {
    // Keep the call screen visible. The user must Answer or Decline.
  }

  private fun readExtras(intent: Intent?) {
    callId = intent?.getStringExtra(EXTRA_CALL_ID).orEmpty()
    // Privacy: never show the real caller name on the lock-screen call screen.
    callerName = "Incoming call"
    callType = intent?.getStringExtra(EXTRA_CALL_TYPE) ?: "voice"
  }

  private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

  private fun buildContentView(): View {
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      setPadding(dp(28), dp(52), dp(28), dp(44))
      background = GradientDrawable(
        GradientDrawable.Orientation.TOP_BOTTOM,
        intArrayOf(Color.parseColor("#1E0336"), Color.parseColor("#0D0019"), Color.parseColor("#160429")),
      )
    }

    root.addView(View(this).apply { layoutParams = LinearLayout.LayoutParams(1, 0, 1f) })

    val initial = "\u2665"
    val avatarSize = dp(112)
    val avatar = TextView(this).apply {
      text = initial
      textSize = 44f
      setTextColor(Color.WHITE)
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      gravity = Gravity.CENTER
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        colors = intArrayOf(Color.parseColor("#FF3B9A"), Color.parseColor("#8E19E8"))
      }
      layoutParams = LinearLayout.LayoutParams(avatarSize, avatarSize)
    }
    root.addView(avatar)

    val nameView = TextView(this).apply {
      text = callerName
      textSize = 30f
      setTextColor(Color.parseColor("#FFF6FA"))
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      gravity = Gravity.CENTER
      layoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply { topMargin = dp(22) }
    }
    root.addView(nameView)

    val subtitle = TextView(this).apply {
      text = if (callType == "video") "Tap to open · Incoming video call" else "Tap to open · Incoming voice call"
      textSize = 16f
      setTextColor(Color.parseColor("#E9C6E4"))
      gravity = Gravity.CENTER
      layoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply { topMargin = dp(8) }
    }
    root.addView(subtitle)

    root.addView(View(this).apply { layoutParams = LinearLayout.LayoutParams(1, 0, 1f) })

    val actions = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
      layoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      )
    }

    actions.addView(
      buildActionButton(
        label = "Decline",
        iconRes = android.R.drawable.ic_menu_close_clear_cancel,
        colorHex = "#E11D48",
        onClick = View.OnClickListener { declineCall() },
      ),
    )
    actions.addView(View(this).apply { layoutParams = LinearLayout.LayoutParams(dp(48), 1) })
    actions.addView(
      buildActionButton(
        label = "Answer",
        iconRes = android.R.drawable.ic_menu_call,
        colorHex = "#16A34A",
        onClick = View.OnClickListener { answerCall() },
      ),
    )

    root.addView(actions)
    return root
  }

  private fun buildActionButton(
    label: String,
    iconRes: Int,
    colorHex: String,
    onClick: View.OnClickListener,
  ): View {
    val column = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      layoutParams = LinearLayout.LayoutParams(dp(124), LinearLayout.LayoutParams.WRAP_CONTENT)
    }
    val circleSize = dp(80)
    val circle = FrameLayout(this).apply {
      layoutParams = LinearLayout.LayoutParams(circleSize, circleSize)
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(Color.parseColor(colorHex))
      }
      setOnClickListener(onClick)
      isClickable = true
      isFocusable = true
      contentDescription = label
    }
    val icon = ImageView(this).apply {
      setImageResource(iconRes)
      setColorFilter(Color.WHITE)
      layoutParams = FrameLayout.LayoutParams(dp(34), dp(34), Gravity.CENTER)
    }
    circle.addView(icon)
    column.addView(circle)
    val labelView = TextView(this).apply {
      text = label
      textSize = 15f
      setTextColor(Color.parseColor("#FFF6FA"))
      gravity = Gravity.CENTER
      layoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.WRAP_CONTENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply { topMargin = dp(10) }
    }
    column.addView(labelView)
    return column
  }

  private fun answerCall() {
    if (answered) return
    answered = true
    IncomingCallNotifier.stop(this)
    val launch = packageManager.getLaunchIntentForPackage(packageName)?.apply {
      addFlags(
        Intent.FLAG_ACTIVITY_NEW_TASK or
          Intent.FLAG_ACTIVITY_SINGLE_TOP or
          Intent.FLAG_ACTIVITY_CLEAR_TOP,
      )
      putExtra("incomingCallAction", "answer")
      putExtra("incomingCallId", callId)
    }
    if (launch != null) {
      try {
        startActivity(launch)
      } catch (_: Exception) {
        // If the launcher activity cannot start, the call will time out.
      }
    }
    finish()
  }

  private fun declineCall() {
    if (declined) return
    declined = true
    IncomingCallNotifier.stop(this)
    CallDeclineSender.send(applicationContext, callId)
    finish()
  }

  companion object {
    const val EXTRA_CALLER_NAME = "callerName"
    const val EXTRA_CALL_ID = "callId"
    const val EXTRA_CALL_TYPE = "callType"
  }
}
