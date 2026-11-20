export const TARGET_FPS = [60, 90, 120] as const;

export type TargetFps = (typeof TARGET_FPS)[number];
export type AnimationPerformanceTier = "low" | "medium" | "high";
export type ThermalStatus =
  | "none"
  | "light"
  | "moderate"
  | "severe"
  | "critical"
  | "emergency"
  | "shutdown"
  | "unknown"
  | "unsupported";
export type MonitoringStatus =
  | "supported"
  | "partial"
  | "unsupported"
  | "fallback"
  | "error";

export interface AdaptivePerformanceSample {
  supportedRefreshRates: number[];
  supportedTargets: TargetFps[];
  activeRefreshRate: number | null;
  targetFps: TargetFps;
  thermalStatus: ThermalStatus;
  thermalStatusCode: number | null;
  deviceMemoryMb: number | null;
  cpuCores: number | null;
  actualFps: number | null;
  framesInWindow: number;
  jankyFrames: number;
  jankPercent: number;
  droppedMetricReports: number;
  averageFrameIntervalMs: number | null;
  p95FrameIntervalMs: number | null;
  averageRenderDurationMs: number | null;
  p95RenderDurationMs: number | null;
  frameTimestampSource: "vsync" | "callback" | "mixed" | "unavailable";
  sampleDurationMs: number;
  frameMetricsSupported: boolean;
  thermalStatusSupported: boolean;
  displayModeRequestSupported: boolean;
  monitoringActive: boolean;
  monitoringStatus: MonitoringStatus;
}

export interface AdaptiveAnimationProfile {
  tier: AnimationPerformanceTier;
  targetFps: TargetFps;
  animationDurationScale: number;
  confettiStaggerScale: number;
  heartDelayScale: number;
  effectMultiplier: number;
  telemetryAvailable: boolean;
  appForeground: boolean;
  sample: AdaptivePerformanceSample;
}

export const DEFAULT_SAMPLE: AdaptivePerformanceSample = {
  supportedRefreshRates: [],
  supportedTargets: [],
  activeRefreshRate: null,
  targetFps: 60,
  thermalStatus: "unsupported",
  thermalStatusCode: null,
  deviceMemoryMb: null,
  cpuCores: null,
  actualFps: null,
  framesInWindow: 0,
  jankyFrames: 0,
  jankPercent: 0,
  droppedMetricReports: 0,
  averageFrameIntervalMs: null,
  p95FrameIntervalMs: null,
  averageRenderDurationMs: null,
  p95RenderDurationMs: null,
  frameTimestampSource: "unavailable",
  sampleDurationMs: 0,
  frameMetricsSupported: false,
  thermalStatusSupported: false,
  displayModeRequestSupported: false,
  monitoringActive: false,
  monitoringStatus: "fallback",
};

const TIER_NAMES: AnimationPerformanceTier[] = ["low", "medium", "high"];

export interface AdaptivePerformanceThresholds {
  poorWindowsToDownshift: number;
  healthyWindowsToUpshift: number;
  minimumSampleFrames: number;
  poorFpsRatio: number;
  poorJankPercent: number;
  poorP95BudgetRatio: number;
  healthyFpsRatio: number;
  healthyJankPercent: number;
  healthyP95BudgetRatio: number;
  moderateThermalMaxFps: TargetFps;
}

export const DEFAULT_PERFORMANCE_THRESHOLDS: Readonly<AdaptivePerformanceThresholds> =
  {
    poorWindowsToDownshift: 2,
    healthyWindowsToUpshift: 4,
    minimumSampleFrames: 20,
    poorFpsRatio: 0.8,
    poorJankPercent: 12,
    poorP95BudgetRatio: 1.3,
    healthyFpsRatio: 0.9,
    healthyJankPercent: 3,
    healthyP95BudgetRatio: 1.15,
    moderateThermalMaxFps: 90,
  };

export function deriveSupportedTargets(refreshRates: number[]): TargetFps[] {
  return TARGET_FPS.filter((target) =>
    refreshRates.some((rate) => Math.abs(rate - target) <= 2),
  );
}

export function fallbackMonitoringStatus(platform: string): MonitoringStatus {
  return platform === "android" ? "fallback" : "unsupported";
}

export function normalizeSample(
  raw: Partial<AdaptivePerformanceSample>,
): AdaptivePerformanceSample {
  const supportedRefreshRates = Array.isArray(raw.supportedRefreshRates)
    ? raw.supportedRefreshRates.filter(
        (rate) => Number.isFinite(rate) && rate > 0,
      )
    : [];
  const declaredTargets = Array.isArray(raw.supportedTargets)
    ? raw.supportedTargets.filter((rate): rate is TargetFps =>
        TARGET_FPS.includes(rate),
      )
    : deriveSupportedTargets(supportedRefreshRates);

  return {
    ...DEFAULT_SAMPLE,
    ...raw,
    supportedRefreshRates,
    supportedTargets: declaredTargets,
    activeRefreshRate:
      Number.isFinite(raw.activeRefreshRate) && (raw.activeRefreshRate ?? 0) > 0
        ? raw.activeRefreshRate!
        : null,
    targetFps: TARGET_FPS.includes(raw.targetFps as TargetFps)
      ? (raw.targetFps as TargetFps)
      : 60,
    actualFps:
      Number.isFinite(raw.actualFps) && (raw.actualFps ?? 0) >= 0
        ? raw.actualFps!
        : null,
    framesInWindow: nonNegativeInteger(raw.framesInWindow),
    jankyFrames: nonNegativeInteger(raw.jankyFrames),
    jankPercent: nonNegativeNumber(raw.jankPercent),
    droppedMetricReports: nonNegativeInteger(raw.droppedMetricReports),
    averageFrameIntervalMs: nullablePositiveNumber(raw.averageFrameIntervalMs),
    p95FrameIntervalMs: nullablePositiveNumber(raw.p95FrameIntervalMs),
    averageRenderDurationMs: nullablePositiveNumber(
      raw.averageRenderDurationMs,
    ),
    p95RenderDurationMs: nullablePositiveNumber(raw.p95RenderDurationMs),
    frameTimestampSource:
      raw.frameTimestampSource === "vsync" ||
      raw.frameTimestampSource === "callback" ||
      raw.frameTimestampSource === "mixed"
        ? raw.frameTimestampSource
        : "unavailable",
    sampleDurationMs: nonNegativeNumber(raw.sampleDurationMs),
  };
}

function nonNegativeNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, value)
    : 0;
}

function nonNegativeInteger(value: unknown): number {
  return Math.floor(nonNegativeNumber(value));
}

function nullablePositiveNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

export class AdaptivePerformanceController {
  private tierIndex = 0;
  private poorWindows = 0;
  private healthyWindows = 0;
  private readonly thresholds: AdaptivePerformanceThresholds;

  constructor(thresholds: Partial<AdaptivePerformanceThresholds> = {}) {
    this.thresholds = { ...DEFAULT_PERFORMANCE_THRESHOLDS, ...thresholds };
  }

  get tier(): AnimationPerformanceTier {
    return TIER_NAMES[this.tierIndex];
  }

  get targetFps(): TargetFps {
    return TARGET_FPS[this.tierIndex];
  }

  reset(): void {
    this.tierIndex = 0;
    this.poorWindows = 0;
    this.healthyWindows = 0;
  }

  update(sample: AdaptivePerformanceSample): AdaptiveAnimationProfile["tier"] {
    const supportedTargets = sample.supportedTargets;
    const supportedTiers = supportedTargets
      .map((target) => TARGET_FPS.indexOf(target))
      .sort((left, right) => left - right);
    const lowestSupportedTier = supportedTiers[0] ?? 0;
    const maxTier = supportedTiers[supportedTiers.length - 1] ?? 0;
    const thermalRank = thermalSeverity(sample.thermalStatus);
    const currentTier =
      supportedTargets.length === 0
        ? Math.min(this.tierIndex, maxTier)
        : supportedTiers.includes(this.tierIndex)
          ? this.tierIndex
          : lowestSupportedTier;
    if (currentTier !== this.tierIndex) {
      this.poorWindows = 0;
      this.healthyWindows = 0;
    }
    let nextTier = currentTier;

    if (thermalRank >= 3) {
      nextTier = lowestSupportedTier;
      this.poorWindows = 0;
      this.healthyWindows = 0;
    } else {
      if (thermalRank >= 2) {
        const cappedTier = highestTierAtOrBelow(
          this.thresholds.moderateThermalMaxFps,
          supportedTargets,
        );
        nextTier = Math.min(nextTier, cappedTier);
        this.poorWindows = 0;
        this.healthyWindows = 0;
      }

      const hasUsableMeasurement =
        sample.frameMetricsSupported &&
        sample.framesInWindow >= this.thresholds.minimumSampleFrames &&
        sample.actualFps !== null;

      if (thermalRank < 2 && hasUsableMeasurement) {
        const currentTarget = TARGET_FPS[currentTier];
        const frameBudgetMs = 1_000 / currentTarget;
        const poorWindow =
          sample.actualFps! < currentTarget * this.thresholds.poorFpsRatio ||
          sample.jankPercent >= this.thresholds.poorJankPercent ||
          (sample.p95FrameIntervalMs !== null &&
            sample.p95FrameIntervalMs >
              frameBudgetMs * this.thresholds.poorP95BudgetRatio);
        const healthyWindow =
          sample.actualFps! >=
            currentTarget * this.thresholds.healthyFpsRatio &&
          sample.jankPercent <= this.thresholds.healthyJankPercent &&
          (sample.p95FrameIntervalMs === null ||
            sample.p95FrameIntervalMs <=
              frameBudgetMs * this.thresholds.healthyP95BudgetRatio);

        this.poorWindows = poorWindow ? this.poorWindows + 1 : 0;
        this.healthyWindows = healthyWindow ? this.healthyWindows + 1 : 0;

        if (this.poorWindows >= this.thresholds.poorWindowsToDownshift) {
          nextTier =
            supportedTiers.filter((tier) => tier < currentTier).at(-1) ??
            currentTier;
          this.poorWindows = 0;
          this.healthyWindows = 0;
        } else if (
          currentTier < maxTier &&
          this.healthyWindows >= this.thresholds.healthyWindowsToUpshift
        ) {
          const nextSupportedTier = supportedTargets
            .map((target) => TARGET_FPS.indexOf(target))
            .filter((tier) => tier > currentTier)
            .sort((a, b) => a - b)[0];
          if (nextSupportedTier !== undefined) nextTier = nextSupportedTier;
          this.healthyWindows = 0;
        }
      } else if (!hasUsableMeasurement) {
        this.healthyWindows = 0;
      }
    }

    this.tierIndex = Math.max(0, Math.min(nextTier, 2));
    return this.tier;
  }
}

function thermalSeverity(status: ThermalStatus): number {
  switch (status) {
    case "moderate":
      return 2;
    case "severe":
      return 3;
    case "critical":
    case "emergency":
    case "shutdown":
      return 4;
    default:
      return 0;
  }
}

function highestTierAtOrBelow(
  maximum: TargetFps,
  supportedTargets: TargetFps[],
): number {
  const allowed = supportedTargets.filter((target) => target <= maximum);
  if (allowed.length > 0) {
    return Math.max(...allowed.map((target) => TARGET_FPS.indexOf(target)));
  }
  return supportedTargets.length === 0
    ? 0
    : Math.min(...supportedTargets.map((target) => TARGET_FPS.indexOf(target)));
}
