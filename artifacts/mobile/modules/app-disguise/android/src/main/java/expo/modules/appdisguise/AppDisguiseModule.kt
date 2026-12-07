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
    id = "weather",
    aliasSuffix = ".MainActivityWeather",
    fallbackLabel = "Weather",
    mipmapName = "ic_disguise_weather",
    defaultEnabled = false,
  ),
  DisguiseAliasSpec(
    id = "clock",
    aliasSuffix = ".MainActivityClock",
    fallbackLabel = "Clock",
    mipmapName = "ic_disguise_clock",
    defaultEnabled = false,
  ),
)

class AppDisguiseModule : Module() {
  private val mainHandler = Handler(Looper.getMainLooper())

  override fun definition() = ModuleDefinition {
    Name("AppDisguise")

    OnActivityEntersForeground {
      val context = appContext.reactContext ?: return@OnActivityEntersForeground
      val activity = appContext.currentActivity ?: return@OnActivityEntersForeground
      val activeId = resolveActivePresetId(context)
      if (areAliasesRegistered(context)) {
        syncPersistedAliasIfNeeded(context, activeId)
      }
      syncTaskDescription(activity, context, activeId)
    }

    AsyncFunction("getDisguiseState") {
      val context = requireContext()
      val supported = areAliasesRegistered(context)
      val activeId = if (supported) resolveActivePresetId(context) else "default"
      mapOf(
        "supported" to supported,
        "activeId" to activeId,
      )
    }

    AsyncFunction("applyDisguise") { presetId: String ->
      val context = requireContext()
      val target = DISGUISE_SPECS.firstOrNull { it.id == presetId }
        ?: throw IllegalArgumentException("Unknown app disguise preset: $presetId")

      if (!areAliasesRegistered(context)) {
        return@AsyncFunction mapOf(
          "success" to false,
          "activeId" to "default",
          "changed" to false,
          "message" to "Launcher disguise aliases are only active inside compiled Android APK builds.",
        )
      }

      val previousId = resolveActivePresetId(context)
      val changed = previousId != target.id
      val pm = context.packageManager
      val pkg = context.packageName

      context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        .edit()
        .putString(PREF_ACTIVE_ID, target.id)
        .apply()

      if (changed) {
        // Enable the newly chosen launcher alias FIRST so the launcher never sees zero entrypoints.
        val targetComponent = ComponentName(pkg, "$pkg${target.aliasSuffix}")
        pm.setComponentEnabledSetting(
          targetComponent,
          PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
          PackageManager.DONT_KILL_APP,
        )

        for (spec in DISGUISE_SPECS) {
          if (spec.id == target.id) continue
          val otherComponent = ComponentName(pkg, "$pkg${spec.aliasSuffix}")
          pm.setComponentEnabledSetting(
            otherComponent,
            PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
            PackageManager.DONT_KILL_APP,
          )
        }
      }

      appContext.currentActivity?.let { activity ->
        syncTaskDescription(activity, context, target.id)
      }

      val displayLabel = resolvePresetLabel(context, target)
      mapOf(
        "success" to true,
        "activeId" to target.id,
        "changed" to changed,
        "message" to if (changed) {
          "App logo & name switched to \"$displayLabel\". Your launcher may take 1-2 seconds to refresh."
        } else {
          "\"$displayLabel\" is already active."
        },
      )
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
