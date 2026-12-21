package expo.modules.aaruaudiosystem

import android.content.Context

/**
 * App-private storage for the short-lived auth values the native Decline
 * action needs to reject a call without opening the app.
 *
 * Only the current Supabase access token (not the refresh token, vault keys
 * or E2EE keys) is kept here. JS refreshes it on app start and on foreground.
 */
object CallActionStore {
  private const val PREFS_NAME = "arya_call_actions"

  data class Auth(
    val supabaseUrl: String,
    val anonKey: String,
    val accessToken: String,
    val expiresAtMs: Long,
    val vaultId: String,
    val deviceId: String,
  )

  private fun prefs(context: Context) =
    context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  fun saveAuth(
    context: Context,
    supabaseUrl: String,
    anonKey: String,
    accessToken: String,
    expiresAtMs: Long,
    vaultId: String,
    deviceId: String,
  ) {
    prefs(context).edit()
      .putString("supabaseUrl", supabaseUrl.trimEnd('/'))
      .putString("anonKey", anonKey)
      .putString("accessToken", accessToken)
      .putLong("expiresAtMs", expiresAtMs)
      .putString("vaultId", vaultId)
      .putString("deviceId", deviceId)
      .apply()
  }

  fun clearAuth(context: Context) {
    prefs(context).edit().clear().apply()
  }

  fun readAuth(context: Context): Auth? {
    val p = prefs(context)
    val url = p.getString("supabaseUrl", null)?.trim().orEmpty()
    val anonKey = p.getString("anonKey", null)?.trim().orEmpty()
    val accessToken = p.getString("accessToken", null)?.trim().orEmpty()
    val vaultId = p.getString("vaultId", null)?.trim().orEmpty()
    val deviceId = p.getString("deviceId", null)?.trim().orEmpty()
    if (url.isEmpty() || anonKey.isEmpty() || accessToken.isEmpty() || vaultId.isEmpty() || deviceId.isEmpty()) {
      return null
    }
    return Auth(
      supabaseUrl = url,
      anonKey = anonKey,
      accessToken = accessToken,
      expiresAtMs = p.getLong("expiresAtMs", 0L),
      vaultId = vaultId,
      deviceId = deviceId,
    )
  }
}
