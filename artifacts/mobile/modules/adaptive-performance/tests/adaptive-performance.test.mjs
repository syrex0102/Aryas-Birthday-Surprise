import assert from "node:assert/strict";
import test from "node:test";
import {
  AdaptivePerformanceController,
  DEFAULT_SAMPLE,
  deriveSupportedTargets,
  fallbackMonitoringStatus,
  normalizeSample,
} from "../src/controller.ts";
import { stopTrackedAnimations } from "../src/animationRegistry.ts";
import {
  isForegroundAppState,
  NativeMonitoringSession,
} from "../src/monitoringSession.ts";

function measuredSample(overrides = {}) {
  return normalizeSample({
    ...DEFAULT_SAMPLE,
    monitoringStatus: "supported",
    frameMetricsSupported: true,
    thermalStatus: "none",
    supportedTargets: [60, 90, 120],
    framesInWindow: 30,
    actualFps: 60,
    averageFrameIntervalMs: 10,
    p95FrameIntervalMs: 12,
    jankPercent: 0,
    ...overrides,
  });
}

function warmTo(controller, target, supportedTargets = [60, 90, 120]) {
  const stableFps = target === 120 ? 118 : target;
  for (let index = 0; index < 4; index += 1) {
    controller.update(
      measuredSample({
        supportedTargets,
        actualFps: stableFps,
        p95FrameIntervalMs: 1_000 / target,
      }),
    );
  }
}

test("the policy accepts caller-configured stability thresholds", () => {
  const controller = new AdaptivePerformanceController({
    healthyWindowsToUpshift: 1,
  });
  controller.update(measuredSample());
  assert.equal(controller.targetFps, 90);
});

test("60 Hz-only devices remain on the safe 60 FPS profile", () => {
  const controller = new AdaptivePerformanceController();
  const sample = measuredSample({ supportedTargets: [60] });
  for (let index = 0; index < 12; index += 1) controller.update(sample);
  assert.equal(controller.targetFps, 60);
});

test("devices without a supported 60 Hz mode select their lowest supported target", () => {
  const controller = new AdaptivePerformanceController();
  const sample = measuredSample({
    supportedTargets: [90, 120],
    actualFps: 90,
    p95FrameIntervalMs: 11,
  });
  controller.update(sample);
  assert.equal(controller.targetFps, 90);

  const poor = measuredSample({
    supportedTargets: [90, 120],
    actualFps: 72,
    p95FrameIntervalMs: 22,
    jankPercent: 25,
  });
  controller.update(poor);
  controller.update(poor);
  assert.equal(controller.targetFps, 90);

  controller.update(
    measuredSample({
      supportedTargets: [90, 120],
      thermalStatus: "severe",
    }),
  );
  assert.equal(controller.targetFps, 90);
});

test("a missing 90 Hz mode does not prevent promotion to supported 120 Hz", () => {
  const controller = new AdaptivePerformanceController();
  for (let index = 0; index < 4; index += 1) {
    controller.update(
      measuredSample({
        supportedTargets: [60, 120],
        actualFps: 60,
        p95FrameIntervalMs: 16,
      }),
    );
  }
  assert.equal(controller.targetFps, 120);
});

test("60/90 Hz devices can promote to 90 but never request 120", () => {
  const controller = new AdaptivePerformanceController();
  warmTo(controller, 60, [60, 90]);
  assert.equal(controller.targetFps, 90);
  for (let index = 0; index < 8; index += 1) {
    controller.update(
      measuredSample({
        supportedTargets: [60, 90],
        actualFps: 90,
        p95FrameIntervalMs: 10,
      }),
    );
  }
  assert.equal(controller.targetFps, 90);
});

test("60/90/120 Hz devices promote one stable step at a time", () => {
  const controller = new AdaptivePerformanceController();
  warmTo(controller, 60);
  assert.equal(controller.targetFps, 90);
  warmTo(controller, 90);
  assert.equal(controller.targetFps, 120);
});

test("frame timestamp source is explicit and rejects unknown values", () => {
  assert.equal(
    normalizeSample({ frameTimestampSource: "vsync" }).frameTimestampSource,
    "vsync",
  );
  assert.equal(
    normalizeSample({ frameTimestampSource: "callback" }).frameTimestampSource,
    "callback",
  );
  assert.equal(
    normalizeSample({ frameTimestampSource: "mixed" }).frameTimestampSource,
    "mixed",
  );
  assert.equal(
    normalizeSample({ frameTimestampSource: "synthetic" }).frameTimestampSource,
    "unavailable",
  );
});

test("unsupported refresh-rate APIs expose no invented high-rate capabilities", () => {
  assert.deepEqual(deriveSupportedTargets([]), []);
  assert.deepEqual(deriveSupportedTargets([59.94, 120]), [60, 120]);
  assert.deepEqual(deriveSupportedTargets([60, 87]), [60]);
  const controller = new AdaptivePerformanceController();
  controller.update(
    measuredSample({ supportedTargets: [], monitoringStatus: "partial" }),
  );
  assert.equal(controller.targetFps, 60);
});

test("missing native module fallback makes no synthetic measurement claims", () => {
  assert.equal(DEFAULT_SAMPLE.monitoringStatus, "fallback");
  assert.equal(DEFAULT_SAMPLE.actualFps, null);
  assert.equal(DEFAULT_SAMPLE.thermalStatus, "unsupported");
});

test("native initialization failures retain an explicit error state", () => {
  const sample = normalizeSample({ monitoringStatus: "error" });
  assert.equal(sample.monitoringStatus, "error");
  assert.equal(sample.actualFps, null);
});

test("iOS and web remain unsupported while Android uses the safe fallback", () => {
  assert.equal(fallbackMonitoringStatus("android"), "fallback");
  assert.equal(fallbackMonitoringStatus("ios"), "unsupported");
  assert.equal(fallbackMonitoringStatus("web"), "unsupported");
});

test("two sustained poor frame windows reduce the target by one profile", () => {
  const controller = new AdaptivePerformanceController();
  warmTo(controller, 60);
  warmTo(controller, 90);
  assert.equal(controller.targetFps, 120);
  const poor = measuredSample({
    actualFps: 72,
    jankPercent: 25,
    p95FrameIntervalMs: 22,
  });
  controller.update(poor);
  assert.equal(controller.targetFps, 120);
  controller.update(poor);
  assert.equal(controller.targetFps, 90);
});

test("severe thermal pressure immediately caps performance at 60 FPS", () => {
  const controller = new AdaptivePerformanceController();
  warmTo(controller, 60);
  warmTo(controller, 90);
  controller.update(measuredSample({ thermalStatus: "severe" }));
  assert.equal(controller.targetFps, 60);
});

test("thermal recovery is gradual and requires renewed stable measurements", () => {
  const controller = new AdaptivePerformanceController();
  warmTo(controller, 60);
  warmTo(controller, 90);
  controller.update(measuredSample({ thermalStatus: "moderate" }));
  assert.equal(controller.targetFps, 90);
  controller.update(
    measuredSample({
      thermalStatus: "none",
      actualFps: 90,
      p95FrameIntervalMs: 10,
    }),
  );
  assert.equal(controller.targetFps, 90);
  for (let index = 0; index < 3; index += 1) {
    controller.update(
      measuredSample({
        thermalStatus: "none",
        actualFps: 90,
        p95FrameIntervalMs: 10,
      }),
    );
  }
  assert.equal(controller.targetFps, 120);
});

test("foreground state accepts rapid transitions without treating inactive as active", () => {
  const states = [
    "active",
    "background",
    "active",
    "inactive",
    "background",
    "active",
  ];
  assert.deepEqual(states.map(isForegroundAppState), [
    true,
    false,
    true,
    false,
    false,
    true,
  ]);
  assert.equal(isForegroundAppState(null), true);
});

test("repeated start and stop calls keep one native listener and clean it once", async () => {
  const native = fakeNative();
  const session = new NativeMonitoringSession(native);
  const samples = [];
  await session.start(
    (sample) => samples.push(sample),
    () => assert.fail("unexpected init error"),
  );
  await session.start(
    () => assert.fail("duplicate listener callback"),
    () => assert.fail("unexpected init error"),
  );
  assert.equal(native.startCalls, 1);
  assert.equal(native.listeners.size, 1);
  assert.equal(samples.length, 1);
  await session.stop();
  await session.stop();
  assert.equal(native.stopCalls, 1);
  assert.equal(native.listeners.size, 0);
});

test("a stale initialization cannot call back after a rapid stop and restart", async () => {
  let resolveStart;
  let isFirstStart = true;
  const native = fakeNative({
    startMonitoring: () => {
      if (isFirstStart) {
        isFirstStart = false;
        return new Promise((resolve) => {
          resolveStart = resolve;
        });
      }
      return Promise.resolve();
    },
  });
  const session = new NativeMonitoringSession(native);
  let staleSamples = 0;
  const firstStart = session.start(
    () => {
      staleSamples += 1;
    },
    () => assert.fail("unexpected init error"),
  );
  await session.stop();
  resolveStart();
  await firstStart;
  assert.equal(staleSamples, 0);
  await session.start(
    () => {
      staleSamples += 1;
    },
    () => assert.fail("unexpected init error"),
  );
  assert.equal(staleSamples, 1);
  assert.equal(native.startCalls, 2);
});

test("initialization errors remove listeners and stop partially-started native monitoring", async () => {
  const native = fakeNative({
    startMonitoring: async () => {
      throw new Error("native unavailable");
    },
  });
  const session = new NativeMonitoringSession(native);
  let errorCount = 0;
  await session.start(
    () => assert.fail("no sample should be produced"),
    () => {
      errorCount += 1;
    },
  );
  assert.equal(errorCount, 1);
  assert.equal(native.listeners.size, 0);
  assert.equal(native.stopCalls, 1);
});

test("tracked one-shot animations stop during cleanup and cleanup is idempotent", () => {
  let stopCount = 0;
  const tracked = new Set([
    {
      stop() {
        stopCount += 1;
      },
    },
  ]);
  stopTrackedAnimations(tracked);
  stopTrackedAnimations(tracked);
  assert.equal(stopCount, 1);
  assert.equal(tracked.size, 0);
});

function fakeNative(overrides = {}) {
  const customStart = overrides.startMonitoring;
  const customStop = overrides.stopMonitoring;
  const native = {
    listeners: new Set(),
    startCalls: 0,
    stopCalls: 0,
    getSnapshot: async () => measuredSample(),
    setTargetFps: async (targetFps) => ({
      accepted: true,
      targetFps,
      displayModeApplied: true,
    }),
    addListener: (_eventName, listener) => {
      native.listeners.add(listener);
      return { remove: () => native.listeners.delete(listener) };
    },
    ...overrides,
  };
  native.startMonitoring = async () => {
    native.startCalls += 1;
    return customStart?.();
  };
  native.stopMonitoring = async () => {
    native.stopCalls += 1;
    return customStop?.();
  };
  return native;
}
