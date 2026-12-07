package expo.modules.appdisguise

import android.app.Activity
import android.app.ActivityManager
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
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
  private var pendingLauncherCommit: Runnable? = null
  private var requestEpoch: Long = 0L

  override fun definition() = ModuleDefinition {
    Name("AppDisguise")

    OnActivityEntersForeground {
      runCatching {
        val context = appContext.reactContext ?: return@OnActivityEntersForeground
        val activity = appContext.currentActivity ?: return@OnActivityEntersForeground
        val activeId = resolveActivePresetId(context)
        if (areAliasesRegistered(context)) {
          syncPersistedAliasIfNeeded(context, activeId)
        }
        syncTaskDescription(activity, context, activeId)
      }.onFailure { err ->
        Log.w(TAG, "Non-fatal foreground disguise reconciliation error", err)
      }
    }

    AsyncFunction("getDisguiseState") {
      synchronized(operationLock) {
        val context = requireContext()
        val supported = areAliasesRegistered(context)
        val activeId = if (supported) resolveActivePresetId(context) else "default"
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
        val targetOriginalState = runCatching { pm.getComponentEnabledSetting(targetComponent) }
          .getOrDefault(PackageManager.COMPONENT_ENABLED_STATE_DEFAULT)

        pendingLauncherCommit?.let { mainHandler.removeCallbacks(it) }
        pendingLauncherCommit = null
        val epoch = ++requestEpoch

        val componentsToDisable = DISGUISE_SPECS.filter { it.id != target.id }.mapNotNull { spec ->
          val component = ComponentName(pkg, "$pkg${spec.aliasSuffix}")
          val state = runCatching { pm.getComponentEnabledSetting(component) }.getOrNull()
          val currentlyActiveInPm =
            state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED ||
              (spec.defaultEnabled && state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT)
          if (currentlyActiveInPm) {
            component to (spec.id == previousId || spec.defaultEnabled)
          } else {
            null
          }
        }

        val deferredFinalDisable = componentsToDisable.firstOrNull { it.second }?.first
          ?: componentsToDisable.lastOrNull()?.first

        val switchOutcome = runCatching {
          if (targetOriginalState != PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
            pm.setComponentEnabledSetting(
              targetComponent,
              PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
              PackageManager.DONT_KILL_APP,
            )
          }

          for ((component, _) in componentsToDisable) {
            if (component == deferredFinalDisable) continue
            pm.setComponentEnabledSetting(
              component,
              PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
              PackageManager.DONT_KILL_APP,
            )
          }
        }

        if (switchOutcome.isFailure) {
          // Restore previous enabled target state so previous icon remains active on failure
          runCatching {
            if (targetOriginalState != PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
              pm.setComponentEnabledSetting(
                targetComponent,
                targetOriginalState,
                PackageManager.DONT_KILL_APP,
              )
            }
          }
          Log.w(TAG, "Failed switching launcher alias to $presetId", switchOutcome.exceptionOrNull())
          return@AsyncFunction mapOf(
            "success" to false,
            "activeId" to previousId,
            "changed" to false,
            "message" to "Could not switch the phone icon cleanly. Your previous icon was kept.",
          )
        }

        // Persist ONLY after native PackageManager activation succeeded cleanly
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
          .edit()
          .putString(PREF_ACTIVE_ID, target.id)
          .commit()

        appContext.currentActivity?.let { activity ->
          syncTaskDescription(activity, context, target.id)
        }

        if (deferredFinalDisable != null) {
          val commitRunnable = Runnable {
            synchronized(operationLock) {
              if (epoch != requestEpoch) return@synchronized
              pendingLauncherCommit = null
              runCatching {
                appContext.currentActivity?.finishAndRemoveTask()
              }
              runCatching {
                pm.setComponentEnabledSetting(
                  deferredFinalDisable,
                  PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                  0,
                )
              }.onFailure { err ->
                Log.w(TAG, "Deferred launcher disable failed for $deferredFinalDisable", err)
              }
            }
          }
          pendingLauncherCommit = commitRunnable
          mainHandler.postDelayed(commitRunnable, 420L)
        }

        val displayLabel = resolvePresetLabel(context, target)
        mapOf(
          "success" to true,
          "activeId" to target.id,
          "changed" to changed,
          "message" to if (deferredFinalDisable != null) {
            "Switched icon and name to \"$displayLabel\". Reopen from your launcher in a moment."
          } else {
            "\"$displayLabel\" is active."
          },
        )
      }
    }.runOnQueue(Queues.MAIN)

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

  private fun resolveActivePresetId(context: Context): String {
    val pm = context.packageManager
    val pkg = context.packageName

    for (spec in DISGUISE_SPECS) {
      val state = runCatching {
        pm.getComponentEnabledSetting(ComponentName(pkg, "$pkg${spec.aliasSuffix}"))
      }.getOrNull() ?: continue
      if (state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
        return spec.id
      }
    }

    val stored = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(PREF_ACTIVE_ID, null)
    if (stored != null && DISGUISE_SPECS.any { it.id == stored }) {
      val state = runCatching {
        val spec = DISGUISE_SPECS.first { it.id == stored }
        pm.getComponentEnabledSetting(ComponentName(pkg, "$pkg${spec.aliasSuffix}"))
      }.getOrNull()
      if (state != PackageManager.COMPONENT_ENABLED_STATE_DISABLED) {
        return stored
      }
    }

    return DISGUISE_SPECS.first { it.defaultEnabled }.id
  }

  private fun syncPersistedAliasIfNeeded(context: Context, activeId: String) {
    val target = DISGUISE_SPECS.firstOrNull { it.id == activeId } ?: return
    val pm = context.packageManager
    val pkg = context.packageName
    val targetComponent = ComponentName(pkg, "$pkg${target.aliasSuffix}")
    val currentState = runCatching { pm.getComponentEnabledSetting(targetComponent) }.getOrNull()
    val expectedDefaultState =
      target.defaultEnabled && currentState == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT
    if (currentState == PackageManager.COMPONENT_ENABLED_STATE_ENABLED || expectedDefaultState) {
      return
    }

    runCatching {
      pm.setComponentEnabledSetting(
        targetComponent,
        PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
        PackageManager.DONT_KILL_APP,
      )
      for (spec in DISGUISE_SPECS) {
        if (spec.id == target.id) continue
        pm.setComponentEnabledSetting(
          ComponentName(pkg, "$pkg${spec.aliasSuffix}"),
          PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
          PackageManager.DONT_KILL_APP,
        )
      }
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
          val bitmap = if (iconResId != 0) {
            BitmapFactory.decodeResource(context.resources, iconResId)
          } else {
            null
          }
          @Suppress("DEPRECATION")
          activity.setTaskDescription(ActivityManager.TaskDescription(label, bitmap))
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
