import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

export type AnimationPerformanceTier = 'low' | 'medium' | 'high';

export interface AdaptivePerformanceSample {
  supportedRefreshRates: number[];
  activeRefreshRate: number;
  thermalStatus: number;
  thermalStatusName: string;
  deviceMemoryMb: number;
  cpuCores: number;
  frameRate: number;
  framesInWindow: number;
  jankyFrames: number;
  jankPercent: number;
  droppedMetricReports: number;
  averageFrameMs: number;
  sampleDurationMs: number;
}

export interface AdaptiveAnimationProfile {
  tier: AnimationPerformanceTier;
  targetFps: 60 | 90 | 120;
  animationDurationScale: number;
  confettiStaggerScale: number;
  heartDelayScale: number;
  telemetryAvailable: boolean;
  appForeground: boolean;
  sample: AdaptivePerformanceSample;
}

type NativeAdaptivePerformance = {
  getSnapshot: () => Promise<AdaptivePerformanceSample>;
  startMonitoring: () => Promise<void>;
  stopMonitoring: () => Promise<void>;
  addListener: (eventName: string, listener: (sample: AdaptivePerformanceSample) => void) => { remove: () => void };
};

const nativeModule = Platform.OS === 'android'
  ? requireOptionalNativeModule<NativeAdaptivePerformance>('AdaptivePerformance')
  : null;

const TARGET_FPS = [60, 90, 120] as const;
const TIER_NAMES: AnimationPerformanceTier[] = ['low', 'medium', 'high'];
const DEFAULT_SAMPLE: AdaptivePerformanceSample = {
  supportedRefreshRates: [],
  activeRefreshRate: 60,
  thermalStatus: 0,
  thermalStatusName: 'unknown',
  deviceMemoryMb: 0,
  cpuCores: 0,
  frameRate: 0,
  framesInWindow: 0,
  jankyFrames: 0,
  jankPercent: 0,
  droppedMetricReports: 0,
  averageFrameMs: 0,
  sampleDurationMs: 0,
};
const MIN_SAMPLE_FRAMES = 20;
const POOR_WINDOWS_TO_DOWNSHIFT = 2;
const HEALTHY_WINDOWS_TO_UPSHIFT = 8;

function supportsTarget(sample: AdaptivePerformanceSample, targetFps: number): boolean {
  const tolerance = 3;
  const selectedModeAvailable = sample.activeRefreshRate >= targetFps - tolerance;
  const reportedModes = sample.supportedRefreshRates;
  const supportedModeAvailable = reportedModes.length === 0
    ? selectedModeAvailable
    : reportedModes.some((rate) => rate >= targetFps - tolerance);
  return selectedModeAvailable && supportedModeAvailable;
}

function capabilityTier(sample: AdaptivePerformanceSample): number {
  if (supportsTarget(sample, 120) && sample.deviceMemoryMb >= 7_000 && sample.cpuCores >= 8) return 2;
  if (supportsTarget(sample, 90) && sample.deviceMemoryMb >= 5_500 && sample.cpuCores >= 6) return 1;
  return 0;
}

function normalizeSample(sample: AdaptivePerformanceSample): AdaptivePerformanceSample {
  return { ...DEFAULT_SAMPLE, ...sample };
}

const DEFAULT_PROFILE: AdaptiveAnimationProfile = {
  tier: 'low',
  targetFps: 60,
  animationDurationScale: 1,
  confettiStaggerScale: 1,
  heartDelayScale: 1,
  telemetryAvailable: false,
  appForeground: true,
  sample: DEFAULT_SAMPLE,
};

const AdaptivePerformanceContext = createContext<AdaptiveAnimationProfile>(DEFAULT_PROFILE);

export function AdaptivePerformanceProvider({ children }: { children: React.ReactNode }) {
  const [sample, setSample] = useState(DEFAULT_SAMPLE);
  const [tierIndex, setTierIndex] = useState(0);
  const [telemetryAvailable, setTelemetryAvailable] = useState(false);
  const [appForeground, setAppForeground] = useState(() => AppState.currentState == null || AppState.currentState === 'active');
  const currentTier = useRef(0);
  const poorWindows = useRef(0);
  const healthyWindows = useRef(0);

  const applySample = useCallback((rawSample: AdaptivePerformanceSample) => {
    const nextSample = normalizeSample(rawSample);
    setSample(nextSample);
    setTelemetryAvailable(true);

    const maximumTier = capabilityTier(nextSample);
    const thermal = nextSample.thermalStatus;
    const current = currentTier.current;
    let nextTier = Math.min(current, maximumTier);

    if (thermal >= 3) {
      nextTier = 0;
      poorWindows.current = 0;
      healthyWindows.current = 0;
    } else if (thermal >= 2) {
      nextTier = Math.max(0, current - 1);
      poorWindows.current = 0;
      healthyWindows.current = 0;
    } else if (nextSample.framesInWindow >= MIN_SAMPLE_FRAMES) {
      const currentTarget = TARGET_FPS[current];
      const poorFrameWindow = nextSample.jankPercent >= 18 || nextSample.frameRate < currentTarget * 0.7;
      const healthyFrameWindow = nextSample.jankPercent <= 3;

      poorWindows.current = poorFrameWindow ? poorWindows.current + 1 : 0;
      healthyWindows.current = healthyFrameWindow ? healthyWindows.current + 1 : 0;

      if (poorWindows.current >= POOR_WINDOWS_TO_DOWNSHIFT) {
        nextTier = Math.max(0, current - 1);
        poorWindows.current = 0;
        healthyWindows.current = 0;
      } else if (current < maximumTier && healthyWindows.current >= HEALTHY_WINDOWS_TO_UPSHIFT) {
        const candidateTier = Array.from({ length: maximumTier - current }, (_, index) => current + index + 1)
          .find((tier) => supportsTarget(nextSample, TARGET_FPS[tier]));
        if (candidateTier !== undefined) {
          const candidateTarget = TARGET_FPS[candidateTier];
          const canSustainCandidate = nextSample.frameRate >= candidateTarget * 0.8;
          if (canSustainCandidate) nextTier = candidateTier;
        }
        healthyWindows.current = 0;
      }
    } else {
      healthyWindows.current = 0;
    }

    currentTier.current = nextTier;
    setTierIndex(nextTier);
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAppForeground(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!nativeModule) return;

    let mounted = true;
    const subscription = nativeModule.addListener('onPerformanceSample', applySample);
    void nativeModule.getSnapshot().then((initialSample) => {
      if (!mounted) return;
      const normalized = normalizeSample(initialSample);
      setSample(normalized);
      setTelemetryAvailable(true);
      const initialTier = normalized.thermalStatus >= 2 ? 0 : capabilityTier(normalized);
      currentTier.current = initialTier;
      setTierIndex(initialTier);
    }).catch(() => undefined);
    void nativeModule.startMonitoring().catch(() => undefined);

    return () => {
      mounted = false;
      subscription.remove();
      void nativeModule.stopMonitoring().catch(() => undefined);
    };
  }, [applySample]);

  const profile = useMemo<AdaptiveAnimationProfile>(() => ({
    tier: TIER_NAMES[tierIndex],
    targetFps: TARGET_FPS[tierIndex],
    animationDurationScale: telemetryAvailable ? [1.2, 1.1, 1][tierIndex] : 1,
    confettiStaggerScale: telemetryAvailable ? [2, 1.4, 1][tierIndex] : 1,
    heartDelayScale: telemetryAvailable ? [1.5, 1.2, 1][tierIndex] : 1,
    telemetryAvailable,
    appForeground,
    sample,
  }), [appForeground, sample, telemetryAvailable, tierIndex]);

  return (
    <AdaptivePerformanceContext.Provider value={profile}>
      {children}
    </AdaptivePerformanceContext.Provider>
  );
}

export function useAdaptivePerformance(): AdaptiveAnimationProfile {
  return useContext(AdaptivePerformanceContext);
}
