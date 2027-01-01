package expo.modules.googlestreetview

import android.annotation.SuppressLint
import android.content.Context
import android.os.Looper
import android.os.Handler
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.LifecycleOwner
import com.google.android.gms.maps.StreetViewPanorama
import com.google.android.gms.maps.StreetViewPanoramaView
import com.google.android.gms.maps.model.LatLng
import com.google.android.gms.maps.model.StreetViewSource
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

@SuppressLint("ViewConstructor")
class GoogleStreetViewExpoView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onPanoramaChange by EventDispatcher<Map<String, Any?>>()
  private val onPanoramaCameraChange by EventDispatcher<Map<String, Any?>>()
  private val onPanoramaError by EventDispatcher<Map<String, Any?>>()

  private val mainHandler = Handler(Looper.getMainLooper())
  private val panoramaView = StreetViewPanoramaView(context).also {
    it.layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)
    addView(it)
  }

  private var panorama: StreetViewPanorama? = null
  private var created = false
  private var started = false
  private var resumed = false
  private var destroyed = false
  private var pendingLat: Double? = null
  private var pendingLng: Double? = null
  private var pendingPanoId: String? = null
  private var pendingRadius: Int = 50
  private var streetNamesEnabled = true
  private var userNavigationEnabled = true
  private var zoomGesturesEnabled = true
  private var panningGesturesEnabled = true

  private val lifecycleObserver = LifecycleEventObserver { _, event ->
    when (event) {
      Lifecycle.Event.ON_START -> ensureStarted()
      Lifecycle.Event.ON_RESUME -> ensureResumed()
      Lifecycle.Event.ON_PAUSE -> ensurePaused()
      Lifecycle.Event.ON_STOP -> ensureStopped()
      Lifecycle.Event.ON_DESTROY -> ensureDestroyed()
      else -> Unit
    }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    destroyed = false
    ensureCreated()
    ensureStarted()
    ensureResumed()
    (appContext.currentActivity as? LifecycleOwner)?.lifecycle?.addObserver(lifecycleObserver)
  }

  override fun onDetachedFromWindow() {
    (appContext.currentActivity as? LifecycleOwner)?.lifecycle?.removeObserver(lifecycleObserver)
    ensurePaused()
    ensureStopped()
    ensureDestroyed()
    super.onDetachedFromWindow()
  }

  private fun ensureCreated() {
    if (created || destroyed) return
    try {
      panoramaView.onCreate(null)
      created = true
      panoramaView.getStreetViewPanoramaAsync { pano ->
        if (destroyed) return@getStreetViewPanoramaAsync
        panorama = pano
        applyInteractiveOptions(pano)
        pano.setOnStreetViewPanoramaChangeListener { location ->
          val panoId = location?.panoId
          if (panoId == null) {
            onPanoramaChange(
              mapOf(
                "available" to false,
                "panoId" to null,
                "latitude" to null,
                "longitude" to null,
                "linksCount" to 0,
              )
            )
          } else {
            onPanoramaChange(
              mapOf(
                "available" to true,
                "panoId" to panoId,
                "latitude" to location.position.latitude,
                "longitude" to location.position.longitude,
                "linksCount" to (location.links?.size ?: 0),
              )
            )
          }
        }
        pano.setOnStreetViewPanoramaCameraChangeListener { camera ->
          onPanoramaCameraChange(
            mapOf(
              "bearing" to camera.bearing.toDouble(),
              "tilt" to camera.tilt.toDouble(),
              "zoom" to camera.zoom.toDouble(),
            )
          )
        }
        applyPendingPosition()
      }
    } catch (t: Throwable) {
      onPanoramaError(
        mapOf(
          "message" to (t.message ?: "Failed to initialize Google StreetViewPanoramaView")
        )
      )
    }
  }

  private fun ensureStarted() {
    if (!created || started || destroyed) return
    try {
      panoramaView.onStart()
      started = true
    } catch (_: Throwable) {}
  }

  private fun ensureResumed() {
    if (!started || resumed || destroyed) return
    try {
      panoramaView.onResume()
      resumed = true
    } catch (_: Throwable) {}
  }

  private fun ensurePaused() {
    if (!resumed || destroyed) return
    try {
      panoramaView.onPause()
    } catch (_: Throwable) {}
    resumed = false
  }

  private fun ensureStopped() {
    if (!started || destroyed) return
    try {
      panoramaView.onStop()
    } catch (_: Throwable) {}
    started = false
  }

  private fun ensureDestroyed() {
    if (destroyed) return
    destroyed = true
    panorama = null
    if (created) {
      try {
        panoramaView.onDestroy()
      } catch (_: Throwable) {}
    }
    created = false
  }

  private fun applyInteractiveOptions(pano: StreetViewPanorama) {
    pano.isStreetNamesEnabled = streetNamesEnabled
    pano.isUserNavigationEnabled = userNavigationEnabled
    pano.isZoomGesturesEnabled = zoomGesturesEnabled
    pano.isPanningGesturesEnabled = panningGesturesEnabled
  }

  private fun applyPendingPosition() {
    val pano = panorama ?: return
    val panoId = pendingPanoId
    val lat = pendingLat
    val lng = pendingLng
    mainHandler.post {
      if (destroyed) return@post
      try {
        if (!panoId.isNullOrBlank()) {
          pano.setPosition(panoId)
        } else if (lat != null && lng != null) {
          pano.setPosition(LatLng(lat, lng), pendingRadius, StreetViewSource.OUTDOOR)
        }
      } catch (t: Throwable) {
        onPanoramaError(
          mapOf("message" to (t.message ?: "Failed to set Street View coordinates"))
        )
      }
    }
  }

  fun setCoordinate(lat: Double?, lng: Double?) {
    if (lat != null && lng != null && (pendingLat != lat || pendingLng != lng)) {
      pendingLat = lat
      pendingLng = lng
      applyPendingPosition()
    }
  }

  fun setPanoId(panoId: String?) {
    val normalized = panoId?.trim()?.ifEmpty { null }
    if (pendingPanoId != normalized) {
      pendingPanoId = normalized
      applyPendingPosition()
    }
  }

  fun setRadiusMeters(radius: Int) {
    val clamped = radius.coerceIn(10, 5000)
    if (pendingRadius != clamped) {
      pendingRadius = clamped
      applyPendingPosition()
    }
  }

  fun setStreetNamesEnabled(enabled: Boolean) {
    streetNamesEnabled = enabled
    panorama?.isStreetNamesEnabled = enabled
  }

  fun setUserNavigationEnabled(enabled: Boolean) {
    userNavigationEnabled = enabled
    panorama?.isUserNavigationEnabled = enabled
  }

  fun setZoomGesturesEnabled(enabled: Boolean) {
    zoomGesturesEnabled = enabled
    panorama?.isZoomGesturesEnabled = enabled
  }

  fun setPanningGesturesEnabled(enabled: Boolean) {
    panningGesturesEnabled = enabled
    panorama?.isPanningGesturesEnabled = enabled
  }
}
