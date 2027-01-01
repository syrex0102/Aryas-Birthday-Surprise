package expo.modules.googlestreetview

import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.MessageDigest

class GoogleStreetViewModule : Module() {
  @Suppress("DEPRECATION")
  private fun readSigningSha1Hex(packageName: String): String? {
    val ctx = appContext.reactContext ?: return null
    return try {
      val pm = ctx.packageManager
      val pkgInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        pm.getPackageInfo(packageName, PackageManager.GET_SIGNING_CERTIFICATES)
      } else {
        pm.getPackageInfo(packageName, PackageManager.GET_SIGNATURES)
      }
      val certBytes = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        pkgInfo.signingInfo?.apkContentsSigners?.firstOrNull()?.toByteArray()
      } else {
        pkgInfo.signatures?.firstOrNull()?.toByteArray()
      } ?: return null
      val digest = MessageDigest.getInstance("SHA-1").digest(certBytes)
      digest.joinToString("") { "%02X".format(it) }
    } catch (_: Throwable) {
      null
    }
  }

  @Suppress("DEPRECATION")
  private fun hasManifestMapsApiKey(): Boolean {
    val ctx = appContext.reactContext ?: return false
    return try {
      val appInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        ctx.packageManager.getApplicationInfo(
          ctx.packageName,
          PackageManager.ApplicationInfoFlags.of(PackageManager.GET_META_DATA.toLong())
        )
      } else {
        ctx.packageManager.getApplicationInfo(ctx.packageName, PackageManager.GET_META_DATA)
      }
      val raw = appInfo.metaData?.getString("com.google.android.geo.API_KEY")
      !raw.isNullOrBlank()
    } catch (_: Throwable) {
      false
    }
  }

  override fun definition() = ModuleDefinition {
    Name("GoogleStreetView")

    AsyncFunction("getGoogleMapsConfigDiagnostics") {
      val ctx = appContext.reactContext
      val packageName = ctx?.packageName ?: "com.anupmandlik2.aryasbirthday"
      val gmsStatus = if (ctx != null) {
        GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(ctx)
      } else {
        ConnectionResult.SERVICE_MISSING
      }
      mapOf(
        "hasManifestApiKey" to hasManifestMapsApiKey(),
        "packageName" to packageName,
        "signingSha1Hex" to readSigningSha1Hex(packageName),
        "googlePlayServicesAvailable" to (gmsStatus == ConnectionResult.SUCCESS),
        "googlePlayServicesCode" to gmsStatus,
      )
    }

    AsyncFunction("openAndroidLocationSettings") {
      val activity = appContext.currentActivity
      val ctx = activity ?: appContext.reactContext ?: return@AsyncFunction false
      val intent = Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS).apply {
        if (activity == null) addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      ctx.startActivity(intent)
      true
    }

    AsyncFunction("openAppDetailsSettings") {
      val activity = appContext.currentActivity
      val ctx = activity ?: appContext.reactContext ?: return@AsyncFunction false
      val intent = Intent(
        Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
        Uri.fromParts("package", ctx.packageName, null)
      ).apply {
        if (activity == null) addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      ctx.startActivity(intent)
      true
    }

    View(GoogleStreetViewExpoView::class) {
      Name("GoogleStreetViewExpoView")
      Events("onPanoramaChange", "onPanoramaCameraChange", "onPanoramaError")

      Prop("coordinate") { view: GoogleStreetViewExpoView, coord: Map<String, Double>? ->
        val lat = coord?.get("latitude")
        val lng = coord?.get("longitude")
        view.setCoordinate(lat, lng)
      }

      Prop("panoId") { view: GoogleStreetViewExpoView, panoId: String? ->
        view.setPanoId(panoId)
      }

      Prop("radiusMeters") { view: GoogleStreetViewExpoView, radius: Int? ->
        view.setRadiusMeters(radius ?: 50)
      }

      Prop("streetNamesEnabled") { view: GoogleStreetViewExpoView, enabled: Boolean? ->
        view.setStreetNamesEnabled(enabled ?: true)
      }

      Prop("userNavigationEnabled") { view: GoogleStreetViewExpoView, enabled: Boolean? ->
        view.setUserNavigationEnabled(enabled ?: true)
      }

      Prop("zoomGesturesEnabled") { view: GoogleStreetViewExpoView, enabled: Boolean? ->
        view.setZoomGesturesEnabled(enabled ?: true)
      }

      Prop("panningGesturesEnabled") { view: GoogleStreetViewExpoView, enabled: Boolean? ->
        view.setPanningGesturesEnabled(enabled ?: true)
      }
    }
  }
}
