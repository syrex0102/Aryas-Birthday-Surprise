package expo.modules.adaptiveperformance

import android.app.Activity
import android.app.ActivityManager
import android.content.Context
import android.hardware.display.DisplayManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.view.Display
import android.view.FrameMetrics
import android.view.Window
import android.view.WindowManager
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.Executor
import kotlin.math.ceil
import kotlin.math.max

class AdaptivePerformanceModule : Module() {
  private val stateLock = Any()
  private val mainHandler = Handler(Looper.getMainLooper())
  private var metricsThread: HandlerThread? = null
  @Volatile private var metricsHandler: Handler? = null
  @Volatile private var monitoringRequested = false
  private var activityForeground = true
  private var attachedActivity: Activity? = null
  private var monitoringGeneration = 0L
  private var displayManager: DisplayManager? = null
  private var powerManager: PowerManager? = null
  private var displayListenerRegistered = false
  private var thermalListenerRegistered = false
  private var frameMetricsListenerRegistered = false
  private var thermalStatusCode: Int? = null
  @Volatile private var thermalStatusSupported = false
  @Volatile private var frameMetricsSupported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N
  @Volatile private var requestedTargetFps = DEFAULT_TARGET_FPS
  private var originalPreferredModeActivity: Activity? = null
  private var originalPreferredDisplayModeId: Int? = null
  private var sampleStartedAtMs = 0L
  private var frameCount = 0
  private var frameIntervalCount = 0
  private var jankyFrameCount = 0
  private var droppedMetricReportCount = 0
  private var lastFrameTimestampNs = 0L
  private var lastFrameTimestampWasVsync = false
  private var frameTimestampSource = "unavailable"
  private var totalFrameIntervalNs = 0L
  private var totalFrameDurationNs = 0L
  private val frameIntervalHistogram = IntArray(HISTOGRAM_BUCKETS)
  private val frameDurationHistogram = IntArray(HISTOGRAM_BUCKETS)
  private var lastSample: FrameSample = FrameSample.EMPTY

  private val mainExecutor = Executor { command -> mainHandler.post(command) }

  private val displayListener = object : DisplayManager.DisplayListener {
    override fun onDisplayAdded(displayId: Int) = emitEnvironmentChange()
    override fun onDisplayRemoved(displayId: Int) = emitEnvironmentChange()
    override fun onDisplayChanged(displayId: Int) = emitEnvironmentChange()
  }

  private val thermalListener = PowerManager.OnThermalStatusChangedListener { status ->
    synchronized(stateLock) {
      thermalStatusCode = status
    }
    emitEnvironmentChange()
  }

  private val frameMetricsListener = object : Window.OnFrameMetricsAvailableListener {
    override fun onFrameMetricsAvailable(window: Window, metrics: FrameMetrics, droppedSinceLastCallback: Int) {
      val frameDurationNs = metrics.getMetric(FrameMetrics.TOTAL_DURATION)
      if (frameDurationNs <= 0L) return
      val callbackTimestampNs = SystemClock.elapsedRealtimeNanos()
      val vsyncTimestampNs = metrics.getMetric(FrameMetrics.VSYNC_TIMESTAMP)
      val usesVsyncTimestamp = vsyncTimestampNs > 0L
      val frameTimestampNs = if (usesVsyncTimestamp) vsyncTimestampNs else callbackTimestampNs

      synchronized(stateLock) {
        if (attachedActivity == null || attachedActivity?.window !== window || !monitoringRequested) return
        frameCount += 1
        totalFrameDurationNs += frameDurationNs
        droppedMetricReportCount += max(0, droppedSinceLastCallback)
        val frameIntervalNs = if (lastFrameTimestampNs == 0L || lastFrameTimestampWasVsync != usesVsyncTimestamp) {
          0L
        } else {
          frameTimestampNs - lastFrameTimestampNs
        }
        lastFrameTimestampNs = frameTimestampNs
        lastFrameTimestampWasVsync = usesVsyncTimestamp
        val currentTimestampSource = if (usesVsyncTimestamp) "vsync" else "callback"
        frameTimestampSource = when {
          frameTimestampSource == "unavailable" -> currentTimestampSource
          frameTimestampSource == currentTimestampSource -> currentTimestampSource
          else -> "mixed"
        }
        val frameBudgetNs = (1_000_000_000.0 / requestedTargetFps.coerceAtLeast(1)).toLong()
        if (frameIntervalNs > 0L) {
          frameIntervalCount += 1
          totalFrameIntervalNs += frameIntervalNs
          val intervalBucket = (frameIntervalNs / HISTOGRAM_BUCKET_NS).toInt().coerceIn(0, HISTOGRAM_BUCKETS - 1)
          frameIntervalHistogram[intervalBucket] += 1
        }
        val durationBucket = (frameDurationNs / HISTOGRAM_BUCKET_NS).toInt().coerceIn(0, HISTOGRAM_BUCKETS - 1)
        frameDurationHistogram[durationBucket] += 1
        if (frameDurationNs > frameBudgetNs * JANK_THRESHOLD_MULTIPLIER ||
          frameIntervalNs > frameBudgetNs * JANK_THRESHOLD_MULTIPLIER
        ) jankyFrameCount += 1
      }
    }
  }

  private val sampleRunnable = object : Runnable {
    override fun run() {
      val event = synchronized(stateLock) {
        val activity = attachedActivity
        if (!monitoringRequested || activity == null) {
          null
        } else {
          val now = SystemClock.elapsedRealtime()
          val elapsedMs = (now - sampleStartedAtMs).coerceAtLeast(1L)
          val count = frameCount
          val p95FrameIntervalMs = percentile95FrameTimeMsLocked(frameIntervalHistogram, frameIntervalCount)
          val p95RenderDurationMs = percentile95FrameTimeMsLocked(frameDurationHistogram, count)
          val averageFrameIntervalMs = if (frameIntervalCount == 0) null else totalFrameIntervalNs / frameIntervalCount / 1_000_000.0
          val averageRenderDurationMs = if (count == 0) null else totalFrameDurationNs / count / 1_000_000.0
          val snapshot = createSnapshotLocked(activity).toMutableMap()
          snapshot["actualFps"] = if (count == 0) null else count * 1_000.0 / elapsedMs
          snapshot["framesInWindow"] = count
          snapshot["jankyFrames"] = jankyFrameCount
          snapshot["jankPercent"] = if (count == 0) 0.0 else jankyFrameCount * 100.0 / count
          snapshot["droppedMetricReports"] = droppedMetricReportCount
          snapshot["averageFrameIntervalMs"] = averageFrameIntervalMs
          snapshot["p95FrameIntervalMs"] = p95FrameIntervalMs
          snapshot["averageRenderDurationMs"] = averageRenderDurationMs
          snapshot["p95RenderDurationMs"] = p95RenderDurationMs
          snapshot["frameTimestampSource"] = if (count == 0) "unavailable" else frameTimestampSource
          snapshot["sampleDurationMs"] = elapsedMs
          lastSample = FrameSample(
            actualFps = snapshot["actualFps"] as? Double,
            framesInWindow = count,
            jankyFrames = jankyFrameCount,
            jankPercent = snapshot["jankPercent"] as Double,
            droppedMetricReports = droppedMetricReportCount,
            averageFrameIntervalMs = averageFrameIntervalMs,
            p95FrameIntervalMs = p95FrameIntervalMs,
            averageRenderDurationMs = averageRenderDurationMs,
            p95RenderDurationMs = p95RenderDurationMs,
            frameTimestampSource = if (count == 0) "unavailable" else frameTimestampSource,
            sampleDurationMs = elapsedMs,
          )
          sampleStartedAtMs = now
          resetFrameWindowLocked()
          snapshot to monitoringGeneration
        }
      }

      if (event != null) {
        mainHandler.post {
          val stillActive = synchronized(stateLock) {
            monitoringRequested && attachedActivity != null && monitoringGeneration == event.second
          }
          if (stillActive) sendEvent("onPerformanceSample", event.first)
        }
      }
      synchronized(stateLock) {
        metricsHandler?.takeIf { monitoringRequested && attachedActivity != null }
          ?.postDelayed(this, SAMPLE_INTERVAL_MS)
      }
    }
  }

  override fun definition() = ModuleDefinition {
    Name("AdaptivePerformance")
    Events("onPerformanceSample")

    AsyncFunction("getSnapshot") {
      synchronized(stateLock) { createSnapshotLocked(appContext.currentActivity) }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("startMonitoring") {
      monitoringRequested = true
      if (activityForeground) appContext.currentActivity?.let(::attachMonitoring)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stopMonitoring") {
      monitoringRequested = false
      detachMonitoring(restorePreferredMode = true)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setTargetFps") { targetFps: Int ->
      requestTargetFps(targetFps)
    }.runOnQueue(Queues.MAIN)

    OnActivityEntersForeground {
      activityForeground = true
      if (monitoringRequested) appContext.currentActivity?.let(::attachMonitoring)
    }

    OnActivityEntersBackground {
      activityForeground = false
      detachMonitoring(restorePreferredMode = true)
    }

    OnDestroy {
      monitoringRequested = false
      detachMonitoring(restorePreferredMode = true)
      metricsThread?.quitSafely()
      metricsThread = null
      metricsHandler = null
    }
  }

  private fun attachMonitoring(activity: Activity) {
    if (activity.isFinishing || activity.isDestroyed) return
    if (attachedActivity === activity) return
    detachMonitoring(restorePreferredMode = true)

    synchronized(stateLock) {
      attachedActivity = activity
      monitoringGeneration += 1
      sampleStartedAtMs = SystemClock.elapsedRealtime()
      lastSample = FrameSample.EMPTY
      resetFrameWindowLocked()
    }

    try {
      displayManager = activity.getSystemService(Context.DISPLAY_SERVICE) as? DisplayManager
      displayManager?.registerDisplayListener(displayListener, mainHandler)
      displayListenerRegistered = displayManager != null
    } catch (_: RuntimeException) {
      displayListenerRegistered = false
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      thermalStatusSupported = false
      try {
        powerManager = activity.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val manager = powerManager
        if (manager != null) {
          synchronized(stateLock) { thermalStatusCode = manager.currentThermalStatus }
          manager.addThermalStatusListener(mainExecutor, thermalListener)
          thermalListenerRegistered = true
          thermalStatusSupported = true
        }
      } catch (_: RuntimeException) {
        synchronized(stateLock) { thermalStatusCode = null }
        thermalListenerRegistered = false
        thermalStatusSupported = false
      }
    } else {
      synchronized(stateLock) { thermalStatusCode = null }
      thermalStatusSupported = false
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      try {
        activity.window.addOnFrameMetricsAvailableListener(frameMetricsListener, ensureMetricsHandler())
        frameMetricsListenerRegistered = true
        frameMetricsSupported = true
      } catch (_: RuntimeException) {
        frameMetricsListenerRegistered = false
        frameMetricsSupported = false
      }
    } else {
      frameMetricsSupported = false
    }
    ensureSamplingStarted()
    applyRequestedDisplayMode(activity)
    emitEnvironmentChange()
  }

  private fun detachMonitoring(restorePreferredMode: Boolean) {
    val activity = attachedActivity
    if (activity != null && frameMetricsListenerRegistered && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      try {
        activity.window.removeOnFrameMetricsAvailableListener(frameMetricsListener)
      } catch (_: RuntimeException) {
        // The activity window may already be detached during destruction.
      }
    }
    frameMetricsListenerRegistered = false

    if (displayListenerRegistered) {
      try {
        displayManager?.unregisterDisplayListener(displayListener)
      } catch (_: RuntimeException) {
        // Listener teardown is best-effort after system-service shutdown.
      }
    }
    displayListenerRegistered = false

    if (thermalListenerRegistered && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      try {
        powerManager?.removeThermalStatusListener(thermalListener)
      } catch (_: RuntimeException) {
        // Listener teardown is best-effort after system-service shutdown.
      }
    }
    thermalListenerRegistered = false

    if (restorePreferredMode) restorePreferredDisplayMode(activity)

    synchronized(stateLock) {
      attachedActivity = null
      monitoringGeneration += 1
      displayManager = null
      powerManager = null
      lastSample = FrameSample.EMPTY
      resetFrameWindowLocked()
    }
    metricsHandler?.removeCallbacks(sampleRunnable)
    metricsThread?.quitSafely()
    metricsThread = null
    metricsHandler = null
  }

  private fun requestTargetFps(targetFps: Int): Map<String, Any> {
    if (targetFps !in TARGET_FPS) {
      return mapOf("accepted" to false, "targetFps" to requestedTargetFps, "displayModeApplied" to false)
    }

    val activity = attachedActivity ?: appContext.currentActivity
    if (activity != null) {
      val matchingMode = findTargetMode(activity, targetFps)
      if (matchingMode == null) {
        return mapOf("accepted" to false, "targetFps" to requestedTargetFps, "displayModeApplied" to false)
      }
    } else if (targetFps != DEFAULT_TARGET_FPS) {
      return mapOf("accepted" to false, "targetFps" to requestedTargetFps, "displayModeApplied" to false)
    }

    requestedTargetFps = targetFps
    val applied = activity?.let { applyRequestedDisplayMode(it) } ?: false
    emitEnvironmentChange()
    return mapOf("accepted" to true, "targetFps" to requestedTargetFps, "displayModeApplied" to applied)
  }

  private fun applyRequestedDisplayMode(activity: Activity): Boolean {
    if (activity.isFinishing || activity.isDestroyed) return false
    val mode = findTargetMode(activity, requestedTargetFps) ?: findHighestNativeMode(activity) ?: return false
    return try {
      val attributes = activity.window.attributes
      if (originalPreferredModeActivity !== activity) {
        originalPreferredModeActivity = activity
        originalPreferredDisplayModeId = attributes.preferredDisplayModeId
      }
      var changed = false
      if (attributes.preferredDisplayModeId != mode.modeId) {
        attributes.preferredDisplayModeId = mode.modeId
        changed = true
      }
      if (kotlin.math.abs(attributes.preferredRefreshRate - mode.refreshRate) > 0.5f) {
        attributes.preferredRefreshRate = mode.refreshRate
        changed = true
      }
      if (changed) {
        activity.window.attributes = attributes
      }
      true
    } catch (_: RuntimeException) {
      false
    }
  }

  private fun findHighestNativeMode(activity: Activity): Display.Mode? {
    val display = activeDisplay(activity) ?: return null
    val currentMode = display.mode
    return display.supportedModes
      .asSequence()
      .filter { it.physicalWidth == currentMode.physicalWidth && it.physicalHeight == currentMode.physicalHeight }
      .maxByOrNull { it.refreshRate }
  }

  private fun restorePreferredDisplayMode(activity: Activity?) {
    val savedActivity = originalPreferredModeActivity
    val savedModeId = originalPreferredDisplayModeId
    if (savedActivity != null && savedActivity === activity && savedModeId != null) {
      try {
        val attributes = savedActivity.window.attributes
        attributes.preferredDisplayModeId = savedModeId
        savedActivity.window.attributes = attributes
      } catch (_: RuntimeException) {
        // The saved activity may have been recreated or destroyed.
      }
    }
    originalPreferredModeActivity = null
    originalPreferredDisplayModeId = null
  }

  private fun findTargetMode(activity: Activity, targetFps: Int): Display.Mode? {
    val display = activeDisplay(activity) ?: return null
    val currentMode = display.mode
    return display.supportedModes
      .asSequence()
      .filter { it.physicalWidth == currentMode.physicalWidth && it.physicalHeight == currentMode.physicalHeight }
      .filter { kotlin.math.abs(it.refreshRate - targetFps) <= REFRESH_RATE_TOLERANCE_HZ }
      .minByOrNull { kotlin.math.abs(it.refreshRate - targetFps) }
  }

  private fun ensureMetricsHandler(): Handler {
    synchronized(stateLock) {
      metricsHandler?.let { return it }
      val thread = HandlerThread(METRICS_THREAD_NAME).apply { start() }
      metricsThread = thread
      return Handler(thread.looper).also { metricsHandler = it }
    }
  }

  private fun ensureSamplingStarted() {
    synchronized(stateLock) {
      val handler = metricsHandler ?: return
      handler.removeCallbacks(sampleRunnable)
      handler.postDelayed(sampleRunnable, SAMPLE_INTERVAL_MS)
    }
  }

  private fun emitEnvironmentChange() {
    val event = synchronized(stateLock) {
      val activity = attachedActivity ?: return
      createSnapshotLocked(activity).toMutableMap().apply {
        this["actualFps"] = null
        this["framesInWindow"] = 0
        this["jankyFrames"] = 0
        this["jankPercent"] = 0.0
        this["droppedMetricReports"] = 0
        this["averageFrameIntervalMs"] = null
        this["p95FrameIntervalMs"] = null
        this["averageRenderDurationMs"] = null
        this["p95RenderDurationMs"] = null
        this["frameTimestampSource"] = "unavailable"
        this["sampleDurationMs"] = 0L
      }
    }
    sendEvent("onPerformanceSample", event)
  }

  private fun createSnapshotLocked(activity: Activity?): Map<String, Any?> {
    val display = activity?.let(::activeDisplay)
    val currentMode = display?.mode
    val compatibleModes = if (display == null || currentMode == null) {
      emptyList()
    } else {
      display.supportedModes.filter { it.physicalWidth == currentMode.physicalWidth && it.physicalHeight == currentMode.physicalHeight }
    }
    val supportedRates = compatibleModes.map { it.refreshRate.toDouble() }.distinct().sorted()
    val supportedTargets = TARGET_FPS.filter { target -> supportedRates.any { kotlin.math.abs(it - target) <= REFRESH_RATE_TOLERANCE_HZ } }
    val activityManager = activity?.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
    val memory = ActivityManager.MemoryInfo()
    if (activityManager != null) activityManager.getMemoryInfo(memory)
    val currentThermalCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      try {
        (activity?.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.currentThermalStatus ?: thermalStatusCode
      } catch (_: RuntimeException) {
        thermalStatusCode
      }
    } else {
      null
    }
    thermalStatusCode = currentThermalCode
    val hasDisplayApi = display != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
    val monitoringStatus = when {
      frameMetricsSupported && thermalStatusSupported && hasDisplayApi -> "supported"
      frameMetricsSupported || thermalStatusSupported || hasDisplayApi -> "partial"
      else -> "unsupported"
    }

    return mapOf(
      "supportedRefreshRates" to supportedRates,
      "supportedTargets" to supportedTargets,
      "activeRefreshRate" to display?.refreshRate?.toDouble()?.takeIf { it > 0.0 },
      "targetFps" to requestedTargetFps,
      "thermalStatus" to thermalStatusName(currentThermalCode),
      "thermalStatusCode" to currentThermalCode,
      "deviceMemoryMb" to if (activityManager == null) null else memory.totalMem / (1024L * 1024L),
      "cpuCores" to Runtime.getRuntime().availableProcessors(),
      "actualFps" to lastSample.actualFps,
      "framesInWindow" to lastSample.framesInWindow,
      "jankyFrames" to lastSample.jankyFrames,
      "jankPercent" to lastSample.jankPercent,
      "droppedMetricReports" to lastSample.droppedMetricReports,
      "averageFrameIntervalMs" to lastSample.averageFrameIntervalMs,
      "p95FrameIntervalMs" to lastSample.p95FrameIntervalMs,
      "averageRenderDurationMs" to lastSample.averageRenderDurationMs,
      "p95RenderDurationMs" to lastSample.p95RenderDurationMs,
      "frameTimestampSource" to lastSample.frameTimestampSource,
      "sampleDurationMs" to lastSample.sampleDurationMs,
      "frameMetricsSupported" to frameMetricsSupported,
      "thermalStatusSupported" to thermalStatusSupported,
      "displayModeRequestSupported" to (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && display != null),
      "monitoringActive" to (monitoringRequested && attachedActivity != null),
      "monitoringStatus" to monitoringStatus,
    )
  }

  private fun activeDisplay(activity: Activity): Display? {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      activity.display
    } else {
      @Suppress("DEPRECATION")
      activity.windowManager.defaultDisplay
    }
  }

  private fun thermalStatusName(status: Int?): String {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return "unsupported"
    return when (status) {
      PowerManager.THERMAL_STATUS_NONE -> "none"
      PowerManager.THERMAL_STATUS_LIGHT -> "light"
      PowerManager.THERMAL_STATUS_MODERATE -> "moderate"
      PowerManager.THERMAL_STATUS_SEVERE -> "severe"
      PowerManager.THERMAL_STATUS_CRITICAL -> "critical"
      PowerManager.THERMAL_STATUS_EMERGENCY -> "emergency"
      PowerManager.THERMAL_STATUS_SHUTDOWN -> "shutdown"
      else -> "unknown"
    }
  }

  private fun percentile95FrameTimeMsLocked(histogram: IntArray, count: Int): Double? {
    if (count == 0) return null
    val percentilePosition = ceil(count * 0.95).toInt()
    var accumulated = 0
    for (bucket in histogram.indices) {
      accumulated += histogram[bucket]
      if (accumulated >= percentilePosition) return (bucket + 1) * HISTOGRAM_BUCKET_NS / 1_000_000.0
    }
    return HISTOGRAM_BUCKETS * HISTOGRAM_BUCKET_NS / 1_000_000.0
  }

  private fun resetFrameWindowLocked() {
    frameCount = 0
    frameIntervalCount = 0
    jankyFrameCount = 0
    droppedMetricReportCount = 0
    lastFrameTimestampNs = 0L
    lastFrameTimestampWasVsync = false
    frameTimestampSource = "unavailable"
    totalFrameIntervalNs = 0L
    totalFrameDurationNs = 0L
    frameIntervalHistogram.fill(0)
    frameDurationHistogram.fill(0)
  }

  private data class FrameSample(
    val actualFps: Double?,
    val framesInWindow: Int,
    val jankyFrames: Int,
    val jankPercent: Double,
    val droppedMetricReports: Int,
    val averageFrameIntervalMs: Double?,
    val p95FrameIntervalMs: Double?,
    val averageRenderDurationMs: Double?,
    val p95RenderDurationMs: Double?,
    val frameTimestampSource: String,
    val sampleDurationMs: Long,
  ) {
    companion object {
      val EMPTY = FrameSample(null, 0, 0, 0.0, 0, null, null, null, null, "unavailable", 0L)
    }
  }

  private companion object {
    const val DEFAULT_TARGET_FPS = 120
    const val SAMPLE_INTERVAL_MS = 1_500L
    const val REFRESH_RATE_TOLERANCE_HZ = 2.0
    const val JANK_THRESHOLD_MULTIPLIER = 1.2
    const val HISTOGRAM_BUCKET_NS = 2_500_000L
    const val HISTOGRAM_BUCKETS = 40
    const val METRICS_THREAD_NAME = "AdaptivePerformanceFrameMetrics"
    val TARGET_FPS = listOf(60, 90, 120)
  }
}
