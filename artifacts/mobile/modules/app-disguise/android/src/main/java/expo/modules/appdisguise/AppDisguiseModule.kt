package expo.modules.appdisguise

import android.app.Activity
import android.app.ActivityManager
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.core.content.ContextCompat
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private data class DisguiseAliasSpec(
  val id: String,
  val aliasSuffix: String,
  val fallbackLabel: String,
  val mipmapName: String,
  val defaultEnabled: Boolean,
)

private val DISGUISE_SPECS = listOf(
  DisguiseAliasSpec(
    id = "default",
    aliasSuffix = ".MainActivityDefault",
    fallbackLabel = "Arya's Birthday \uD83D\uDC95",
    mipmapName = "ic_launcher",
    defaultEnabled = true,
  ),
  DisguiseAliasSpec(
    id = "simtool",
    aliasSuffix = ".MainActivitySimTool",
    fallbackLabel = "SimTool",
    mipmapName = "ic_disguise_simtool",
    defaultEnabled = false,
  ),
  DisguiseAliasSpec(
    id = "weather",
    aliasSuffix = ".MainActivityWeather",
    fallbackLabel = "Weather",
    mipmapName = "ic_disguise_weather",
    defaultEnabled = false,
  ),
  DisguiseAliasSpec(
    id = "calculator",
    aliasSuffix = ".MainActivityCalculator",
    fallbackLabel = "Calculator",
    mipmapName = "ic_disguise_calculator",
    defaultEnabled = false,
  ),
  DisguiseAliasSpec(
    id = "notes",
    aliasSuffix = ".MainActivityNotes",
    fallbackLabel = "Notes",
    mipmapName = "ic_disguise_notes",
    defaultEnabled = false,
  ),
  DisguiseAliasSpec(
    id = "calendar",
    aliasSuffix = ".MainActivityCalendar",
    fallbackLabel = "Calendar",
    mipmapName = "ic_disguise_calendar",
    defaultEnabled = false,
  ),
  DisguiseAliasSpec(
    id = "clock",
    aliasSuffix = ".MainActivityClock",
    fallbackLabel = "Clock",
    mipmapName = "ic_disguise_clock",
    defaultEnabled = false,
  ),
  DisguiseAliasSpec(
    id = "files",
    aliasSuffix = ".MainActivityFiles",
    fallbackLabel = "Files",
    mipmapName = "ic_disguise_files",
    defaultEnabled = false,
  ),
  DisguiseAliasSpec(
    id = "settings",
    aliasSuffix = ".MainActivitySettings",
    fallbackLabel = "Settings",
    mipmapName = "ic_disguise_settings",
    defaultEnabled = false,
  ),
  DisguiseAliasSpec(
    id = "compass",
    aliasSuffix = ".MainActivityCompass",
    fallbackLabel = "Compass",
    mipmapName = "ic_disguise_compass",
    defaultEnabled = false,
  ),
  DisguiseAliasSpec(
    id = "recorder",
    aliasSuffix = ".MainActivityRecorder",
    fallbackLabel = "Recorder",
    mipmapName = "ic_disguise_recorder",
    defaultEnabled = false,
  ),
  DisguiseAliasSpec(
    id = "scanner",
    aliasSuffix = ".MainActivityScanner",
    fallbackLabel = "Scanner",
    mipmapName = "ic_disguise_scanner",
    defaultEnabled = false,
  ),
  DisguiseAliasSpec(
    id = "updater",
    aliasSuffix = ".MainActivityUpdater",
    fallbackLabel = "System Update",
    mipmapName = "ic_disguise_updater",
    defaultEnabled = false,
  ),
)

class AppDisguiseModule : Module() {
  private val mainHandler = Handler(Looper.getMainLooper())
  private val operationLock = Any()

  override fun definition() = ModuleDefinition {
    Name("AppDisguise")

    OnActivityEntersForeground {
      runCatching {
        val context = appContext.reactContext?.applicationContext ?: return@runCatching
        val activity = appContext.currentActivity
        val activeId = resolveReconciledActiveId(context)
        if (activity != null) {
          syncTaskDescription(activity, context, activeId)
        }
        // PackageManager checks run off the UI thread so returning to the app
        // (for example after the fingerprint prompt) never janks the UI.
        Thread {
          runCatching {
            synchronized(operationLock) {
              if (areAliasesRegistered(context)) {
                syncPersistedAliasIfNeeded(context, activeId)
              }
            }
          }.onFailure { err ->
            Log.w(TAG, "Non-fatal foreground disguise reconciliation error", err)
          }
        }.start()
      }.onFailure { err ->
        Log.w(TAG, "Foreground disguise update error", err)
      }
    }

    AsyncFunction("getDisguiseState") {
      synchronized(operationLock) {
        val context = requireContext()
        val supported = areAliasesRegistered(context)
        val activeId = if (supported) {
          val resolved = resolveReconciledActiveId(context)
          syncPersistedAliasIfNeeded(context, resolved)
          resolveActivePresetId(context)
        } else {
          "default"
        }
        mapOf(
          "supported" to supported,
          "activeId" to activeId,
        )
      }
    }

    AsyncFunction("applyDisguise") { presetId: String ->
      synchronized(operationLock) {
        val context = requireContext()
        val target = DISGUISE_SPECS.firstOrNull { it.id == presetId }
          ?: return@AsyncFunction mapOf(
            "success" to false,
            "activeId" to resolveActivePresetId(context),
            "changed" to false,
            "message" to "Selected app icon is invalid.",
          )

        if (!areAliasesRegistered(context)) {
          return@AsyncFunction mapOf(
            "success" to false,
            "activeId" to "default",
            "changed" to false,
            "message" to "Launcher icon switching requires an installed Android APK build.",
          )
        }

        if (target.id != "default") {
          val iconResId = context.resources.getIdentifier(target.mipmapName, "mipmap", context.packageName)
          if (iconResId == 0) {
            val activeId = resolveActivePresetId(context)
            return@AsyncFunction mapOf(
              "success" to false,
              "activeId" to activeId,
              "changed" to false,
              "message" to "The icon resource for \"${target.fallbackLabel}\" is missing in this build.",
            )
          }
        }

        val previousId = resolveActivePresetId(context)
        val changed = previousId != target.id
        val pm = context.packageManager
        val pkg = context.packageName
        val targetComponent = ComponentName(pkg, "$pkg${target.aliasSuffix}")

        // Capture exact pre-change PM states for rollback if PackageManager rejects the swap
        val previousStates = DISGUISE_SPECS.associate { spec ->
          val component = ComponentName(pkg, "$pkg${spec.aliasSuffix}")
          val state = runCatching { pm.getComponentEnabledSetting(component) }
            .getOrDefault(PackageManager.COMPONENT_ENABLED_STATE_DEFAULT)
          component to state
        }

        // Persist the choice BEFORE the PackageManager swap so a crash cannot
        // leave the stored preset out of sync with the enabled launcher alias.
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putString(PREF_ACTIVE_ID, target.id).commit()

        val switchOutcome = runCatching {
          applyAliasSetAtomically(pm, pkg, target)
          check(verifyOnlyTargetAliasActive(pm, pkg, target)) {
            "PackageManager did not confirm exclusive activation of ${target.id}."
          }
        }

        if (switchOutcome.isFailure) {
          runCatching {
            prefs.edit().putString(PREF_ACTIVE_ID, previousId).commit()
            val rollbackFlags = packageChangeFlags() or PackageManager.DONT_KILL_APP
            previousStates.forEach { (component, oldState) ->
              // Only restore components whose state actually changed.
              val currentState = pm.getComponentEnabledSetting(component)
              if (currentState != oldState) {
                pm.setComponentEnabledSetting(component, oldState, rollbackFlags)
              }
            }
          }
          val actualActiveAfterRollback = resolveActivePresetId(context)
          Log.w(TAG, "Failed switching launcher alias to $presetId", switchOutcome.exceptionOrNull())
          return@AsyncFunction mapOf(
            "success" to false,
            "activeId" to actualActiveAfterRollback,
            "changed" to false,
            "message" to "Could not switch the phone icon cleanly. Your previous icon was kept.",
          )
        }

        appContext.currentActivity?.let { activity ->
          syncTaskDescription(activity, context, target.id)
        }

        val displayLabel = resolvePresetLabel(context, target)
        mapOf(
          "success" to true,
          "activeId" to target.id,
          "changed" to changed,
          "message" to "\"$displayLabel\" is now active on your home screen.",
        )
      }
    }

    AsyncFunction("syncTaskDescription") {
      val context = requireContext()
      val activity = appContext.currentActivity ?: return@AsyncFunction null
      val activeId = resolveActivePresetId(context)
      syncTaskDescription(activity, context, activeId)
      null
    }.runOnQueue(Queues.MAIN)
  }

  private fun requireContext(): Context =
    appContext.reactContext?.applicationContext
      ?: throw IllegalStateException("Android application context is unavailable.")

  private fun areAliasesRegistered(context: Context): Boolean {
    val pm = context.packageManager
    val pkg = context.packageName
    return DISGUISE_SPECS.all { spec ->
      runCatching {
        val component = ComponentName(pkg, "$pkg${spec.aliasSuffix}")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          pm.getActivityInfo(
            component,
            PackageManager.ComponentInfoFlags.of(PackageManager.MATCH_DISABLED_COMPONENTS.toLong()),
          )
        } else {
          @Suppress("DEPRECATION")
          pm.getActivityInfo(component, PackageManager.MATCH_DISABLED_COMPONENTS)
        }
      }.isSuccess
    }
  }

  // Do not pass SYNCHRONOUS: it blocks the app until every launcher finishes
  // handling the package-changed broadcast, which made icon changes feel stuck.
  private fun packageChangeFlags(): Int = 0

  private fun isAliasActiveInPm(pm: PackageManager, pkg: String, spec: DisguiseAliasSpec): Boolean {
    val state = runCatching {
      pm.getComponentEnabledSetting(ComponentName(pkg, "$pkg${spec.aliasSuffix}"))
    }.getOrNull() ?: return false
    return state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED ||
      (spec.defaultEnabled && state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT)
  }

  private fun verifyOnlyTargetAliasActive(
    pm: PackageManager,
    pkg: String,
    target: DisguiseAliasSpec,
  ): Boolean {
    val targetComponent = ComponentName(pkg, "$pkg${target.aliasSuffix}")
    val targetState = pm.getComponentEnabledSetting(targetComponent)
    val targetEnabled = targetState == PackageManager.COMPONENT_ENABLED_STATE_ENABLED ||
      (target.defaultEnabled && targetState == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT)
    if (!targetEnabled) return false

    return DISGUISE_SPECS.none { spec ->
      spec.id != target.id && isAliasActiveInPm(pm, pkg, spec)
    }
  }

  private fun applyAliasSetAtomically(
    pm: PackageManager,
    pkg: String,
    target: DisguiseAliasSpec,
  ) {
    // DONT_KILL_APP keeps the app alive so the switch is instant and never
    // resets an unlocked session. Enable the new launcher alias first, then
    // disable the old ones. On Android 13+ all changes go in one atomic
    // PackageManager call, so launchers get one package-changed event and
    // refresh the home-screen icon and app-drawer entry in one step.
    val flags = packageChangeFlags() or PackageManager.DONT_KILL_APP
    val targetComponent = ComponentName(pkg, "$pkg${target.aliasSuffix}")
    val changes = mutableListOf<Pair<ComponentName, Int>>()

    val targetState = pm.getComponentEnabledSetting(targetComponent)
    val targetEnabled =
      targetState == PackageManager.COMPONENT_ENABLED_STATE_ENABLED ||
        (target.defaultEnabled && targetState == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT)
    if (!targetEnabled) {
      changes.add(targetComponent to PackageManager.COMPONENT_ENABLED_STATE_ENABLED)
    }

    for (spec in DISGUISE_SPECS) {
      if (spec.id == target.id) continue
      val comp = ComponentName(pkg, "$pkg${spec.aliasSuffix}")
      val state = runCatching { pm.getComponentEnabledSetting(comp) }
        .getOrDefault(PackageManager.COMPONENT_ENABLED_STATE_DEFAULT)
      // Aliases declared android:enabled="false" in the manifest are already
      // off while their state is DEFAULT. Skipping them keeps the PackageManager
      // transaction tiny (enable new + disable old only), so launchers refresh
      // the icon and app-drawer name much faster.
      if (state == PackageManager.COMPONENT_ENABLED_STATE_DISABLED) continue
      if (state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT && !spec.defaultEnabled) continue
      changes.add(comp to PackageManager.COMPONENT_ENABLED_STATE_DISABLED)
    }

    if (changes.isEmpty()) return

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && changes.size > 1) {
      val batchSucceeded = runCatching {
        val settings = changes.map { (component, state) ->
          PackageManager.ComponentEnabledSetting(component, state, flags)
        }
        pm.setComponentEnabledSettings(settings)
      }.onFailure { err ->
        Log.w(TAG, "Atomic setComponentEnabledSettings failed, falling back to sequential updates", err)
      }.isSuccess
      if (batchSucceeded) return
    }

    for ((component, state) in changes) {
      pm.setComponentEnabledSetting(component, state, flags)
    }
  }

  private fun resolveActivePresetId(context: Context): String {
    val pm = context.packageManager
    val pkg = context.packageName
    val stored = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(PREF_ACTIVE_ID, null)

    if (stored != null) {
      val storedSpec = DISGUISE_SPECS.firstOrNull { it.id == stored }
      if (storedSpec != null && isAliasActiveInPm(pm, pkg, storedSpec)) {
        return stored
      }
    }

    for (spec in DISGUISE_SPECS) {
      val state = runCatching {
        pm.getComponentEnabledSetting(ComponentName(pkg, "$pkg${spec.aliasSuffix}"))
      }.getOrNull() ?: continue
      if (state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
        return spec.id
      }
    }

    return DISGUISE_SPECS.first { it.defaultEnabled }.id
  }

  private fun resolveReconciledActiveId(context: Context): String {
    val stored = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(PREF_ACTIVE_ID, null)
    if (stored != null && DISGUISE_SPECS.any { it.id == stored }) {
      return stored
    }
    return resolveActivePresetId(context)
  }

  private fun syncPersistedAliasIfNeeded(context: Context, activeId: String) {
    val target = DISGUISE_SPECS.firstOrNull { it.id == activeId } ?: return
    val pm = context.packageManager
    val pkg = context.packageName
    if (verifyOnlyTargetAliasActive(pm, pkg, target)) {
      return
    }
    runCatching {
      applyAliasSetAtomically(pm, pkg, target)
    }.onFailure { err ->
      Log.w(TAG, "Unable to reconcile launcher alias state for $activeId", err)
    }
  }

  private fun resolvePresetLabel(context: Context, spec: DisguiseAliasSpec): String {
    if (spec.id == "default") {
      val appNameId = context.resources.getIdentifier("app_name", "string", context.packageName)
      if (appNameId != 0) {
        return runCatching { context.getString(appNameId) }.getOrDefault(spec.fallbackLabel)
      }
    }
    return spec.fallbackLabel
  }

  private fun decodeTaskIconBitmap(context: Context, resId: Int): Bitmap? {
    if (resId == 0) return null
    val sizePx = (context.resources.displayMetrics.density * 48f).toInt().coerceIn(48, 192)
    return runCatching {
      val drawable = ContextCompat.getDrawable(context, resId) ?: return@runCatching null
      if (drawable is BitmapDrawable && drawable.bitmap != null && !drawable.bitmap.isRecycled) {
        return@runCatching drawable.bitmap
      }
      val bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(bitmap)
      drawable.setBounds(0, 0, canvas.width, canvas.height)
      drawable.draw(canvas)
      bitmap
    }.getOrElse {
      runCatching { BitmapFactory.decodeResource(context.resources, resId) }.getOrNull()
    }
  }

  private fun syncTaskDescription(activity: Activity, context: Context, activeId: String) {
    val spec = DISGUISE_SPECS.firstOrNull { it.id == activeId } ?: return
    val label = resolvePresetLabel(context, spec)
    val iconResId = context.resources.getIdentifier(spec.mipmapName, "mipmap", context.packageName)

    mainHandler.post {
      runCatching {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          val builder = ActivityManager.TaskDescription.Builder().setLabel(label)
          if (iconResId != 0) {
            builder.setIcon(iconResId)
          }
          activity.setTaskDescription(builder.build())
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
          @Suppress("DEPRECATION")
          val taskDesc = if (iconResId != 0) {
            ActivityManager.TaskDescription(label, iconResId)
          } else {
            ActivityManager.TaskDescription(label)
          }
          activity.setTaskDescription(taskDesc)
        } else {
          val iconBitmap = decodeTaskIconBitmap(context, iconResId)
          @Suppress("DEPRECATION")
          activity.setTaskDescription(ActivityManager.TaskDescription(label, iconBitmap))
        }
      }.onFailure { err ->
        Log.w(TAG, "Unable to update task description for disguise $activeId", err)
      }
    }
  }

  private companion object {
    const val TAG = "AppDisguise"
    const val PREFS_NAME = "arya_app_disguise_v1"
    const val PREF_ACTIVE_ID = "active_preset_id"
  }
}
