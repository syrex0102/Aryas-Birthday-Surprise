# Adaptive Android performance

This local Expo module provides Android display capabilities, native frame telemetry, thermal status, and a conservative 60/90/120 FPS target policy. The requested target is a preference/profile, not a promise about the display or the app's rendered frame rate.

## Runtime behavior

- The Android module reads `Display.supportedModes` for modes at the active display resolution and reports their real refresh rates. The TypeScript layer recognizes 60/90/120 targets only when a supported mode is within 2 Hz of that value; a 59.94 Hz mode is therefore treated as the 60 Hz target.
- The current rate is reported from the active `Display`, separately from `targetFps` and `actualFps`. Modes are observed while monitoring is active, so mode changes update the sample.
- On API 24+, `Window.OnFrameMetricsAvailableListener` gathers rendered-frame reports off the UI thread. Native code aggregates reports over 1.5-second windows and emits at most one summary per window. `actualFps` is the number of delivered frame-metrics reports divided by the sample duration. Frame intervals use each frame's `FrameMetrics.VSYNC_TIMESTAMP`; if Android does not provide it, the module falls back to native callback timestamps and reports it as `frameTimestampSource: "callback"` (otherwise `"vsync"`; `"mixed"` indicates both occurred in one sample). `FrameMetrics.TOTAL_DURATION` is reported separately as average/p95 render duration. Jank is estimated when either a frame interval or render duration exceeds the selected target's frame budget. `droppedMetricReports` counts listener reports dropped by Android, not GPU frames missed by the display.
- Although `VSYNC_TIMESTAMP` provides the frame's actual vsync time, `FrameMetrics` does not expose a universally available exact count of every missed presented frame. Treat FPS and jank values as measured native telemetry, not a complete frame-timeline guarantee. On API 24-28, frame telemetry is available but native thermal status is not; thermal readings are available starting with API 29.
- Android API 29+ uses `PowerManager.currentThermalStatus` and a registered thermal-status listener. Older APIs report `unsupported`; they are never interpreted as a cool device.
- `setTargetFps` only accepts a target that exists at the current resolution. It applies `WindowManager.LayoutParams.preferredDisplayModeId` as a best-effort request. Android, OEM policies, battery saver, user display settings, and variable refresh-rate policies can ignore or alter that request. The app's measured FPS remains independent.
- The controller starts at 60 FPS when supported; otherwise it selects the lowest supported tier and skips unavailable steps. It promotes one available tier after four consecutive stable measured windows and reduces to the next lower supported tier after two poor windows. Moderate-or-higher thermal pressure caps the target at 90 FPS where that profile exists; severe-or-higher pressure immediately selects the lowest supported profile. Recovery requires fresh stable measurements. Unsupported targets are never requested. Defaults are exported as `DEFAULT_PERFORMANCE_THRESHOLDS` and can be overridden through the provider's `thresholds` prop; frame-time budgets are computed from each target rather than treated as a fixed hardware guarantee.
- Profiles adjust animation timing and effect counts, including the cake celebration and floating hearts. `CakeAnimation` stops tracked one-shot and looping animations, scheduled callbacks, and its audio when it becomes inactive or the app backgrounds; it resets safely before resuming. Slideshow transitions and music visualizers also stop while inactive/backgrounded.

## Support and fallback

`monitoringStatus` is one of `supported`, `partial`, `unsupported`, `fallback`, or `error`. The snapshot separately indicates frame-metrics, thermal, and preferred-display-mode support. Native values that cannot be measured are `null`; the fallback does not synthesize FPS, frame-time, or thermal readings.

- Android with the custom module: real display and frame telemetry; thermal data on API 29+.
- Android API 24-28: display and frame telemetry, with thermal status `unsupported`.
- iOS and web: safe 60 FPS / reduced-effect profile, with native monitoring `unsupported`.
- Expo Go: local custom native modules are not bundled, so the app uses the explicit fallback. Use a development build or an EAS Android build to exercise native behavior.
- Android API below 24 cannot use this module because its Android library sets `minSdkVersion 24`.

## Building the native module

The module is discovered from `modules/adaptive-performance/expo-module.config.json` during Expo autolinking. A native rebuild is required after Kotlin or Gradle changes; JavaScript reloads alone do not include the new module. Build an Android development client or EAS preview/production binary. Expo Go cannot load this local native module.

The app uses Expo SDK 54, React Native 0.81, and the Expo Modules API. A generated `android/` app project is not committed in this managed Expo repository; the local module's Android library is included by prebuild/EAS autolinking.

## Testing

Run the local policy and lifecycle unit tests with `pnpm --filter @workspace/mobile exec node --experimental-strip-types --test modules/adaptive-performance/tests/*.test.mjs` or `pnpm --filter @workspace/mobile run test:adaptive`.

Unit tests cover supported-rate normalization, 60/90/120 selection, stability hysteresis, frame-drop downshifts, thermal caps/recovery, fallback/error states, foreground state changes, repeated monitor start/stop, stale initialization callbacks, and tracked one-shot animation cleanup. They use fakes and do not establish Android hardware behavior.

For hardware validation, build and install a custom Android binary on physical 60 Hz, 90 Hz, and 120 Hz devices. Check `getSnapshot()` and `onPerformanceSample` for supported modes, current display rate, requested target, actual FPS, frame-time percentiles, thermal status, and monitoring state. Change the device's display refresh setting while the app is foregrounded, exercise a sustained animation workload, apply thermal load through normal device use, then background and foreground the app. Confirm that the target changes only after the configured hysteresis, that display-mode requests are treated as best-effort, and that no sample claims a rate unsupported at the current resolution.
