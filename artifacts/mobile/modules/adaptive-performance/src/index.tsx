import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import {
  AdaptivePerformanceController,
  DEFAULT_SAMPLE,
  normalizeSample,
  fallbackMonitoringStatus,
  TARGET_FPS,
  type AdaptiveAnimationProfile,
  type AdaptivePerformanceSample,
  type AnimationPerformanceTier,
  type MonitoringStatus,
  type TargetFps,
  type AdaptivePerformanceThresholds,
} from './controller';
import { isForegroundAppState, NativeMonitoringSession, type NativeMonitoringBridge } from './monitoringSession';

export { AdaptivePerformanceController, DEFAULT_PERFORMANCE_THRESHOLDS } from './controller';
export type {
  AdaptiveAnimationProfile,
  AdaptivePerformanceSample,
  AdaptivePerformanceThresholds,
  AnimationPerformanceTier,
  MonitoringStatus,
  TargetFps,
  ThermalStatus,
} from './controller';

function loadNativeModule(): NativeMonitoringBridge | null {
  if (Platform.OS !== 'android') return null;
  try {
    return requireOptionalNativeModule<NativeMonitoringBridge>('AdaptivePerformance');
  } catch {
    return null;
  }
}

const nativeModule = loadNativeModule();
const DEFAULT_PROFILE: AdaptiveAnimationProfile = {
  tier: 'high',
  targetFps: 120,
  animationDurationScale: 1,
  confettiStaggerScale: 1,
  heartDelayScale: 1,
  effectMultiplier: 1,
  telemetryAvailable: false,
  appForeground: true,
  sample: { ...DEFAULT_SAMPLE, monitoringStatus: fallbackMonitoringStatus(Platform.OS) },
};

const AdaptivePerformanceContext = createContext<AdaptiveAnimationProfile>(DEFAULT_PROFILE);
const HighRefreshBoostContext = createContext<(active: boolean) => void>(() => undefined);

const SEVERE_THERMAL = new Set<string>(['severe', 'critical', 'emergency', 'shutdown']);

function pickHighestTarget(supported: TargetFps[]): TargetFps {
  if (supported.includes(120)) return 120;
  if (supported.includes(90)) return 90;
  return 60;
}

export interface AdaptivePerformanceProviderProps {
  children: React.ReactNode;
  thresholds?: Partial<AdaptivePerformanceThresholds>;
}

export function AdaptivePerformanceProvider({
  children,
  thresholds,
}: AdaptivePerformanceProviderProps) {
  const sampleRef = useRef<AdaptivePerformanceSample>({
    ...DEFAULT_SAMPLE,
    monitoringStatus: fallbackMonitoringStatus(Platform.OS),
  });
  const [tier, setTier] = useState<AnimationPerformanceTier>('high');
  const [gameBoostCount, setGameBoostCount] = useState(0);
  const gameBoostCountRef = useRef(0);
  const [monitoringStatus, setMonitoringStatus] = useState<MonitoringStatus>(
    fallbackMonitoringStatus(Platform.OS),
  );
  const [appForeground, setAppForeground] = useState(
    () => isForegroundAppState(AppState.currentState),
  );
  const controller = useRef<AdaptivePerformanceController | null>(null);
  if (!controller.current) {
    controller.current = new AdaptivePerformanceController(thresholds);
  }
  const mounted = useRef(false);
  const lastRequestedTarget = useRef<TargetFps | null>(null);

  const setGameBoost = useCallback((active: boolean) => {
    setGameBoostCount((prev) => {
      const next = Math.max(0, prev + (active ? 1 : -1));
      gameBoostCountRef.current = next;
      return next;
    });
  }, []);

  const requestTargetSafe = useCallback((targetFps: TargetFps, supported: TargetFps[]) => {
    if (!nativeModule || !supported.includes(targetFps)) return;
    if (lastRequestedTarget.current === targetFps) return;
    lastRequestedTarget.current = targetFps;
    void nativeModule.setTargetFps(targetFps).then((result) => {
      if (mounted.current && !result.accepted) {
        lastRequestedTarget.current = result.targetFps;
        setMonitoringStatus((current) =>
          current === 'supported' ? 'partial' : current,
        );
      }
    }).catch(() => {
      if (mounted.current) setMonitoringStatus('partial');
    });
  }, []);

  // Immediately push display to 120 Hz (or highest supported 90/60 Hz) across the WHOLE app
  useEffect(() => {
    if (!appForeground || !nativeModule) return;
    const sample = sampleRef.current;
    if (SEVERE_THERMAL.has(sample.thermalStatus)) return;
    const supported = sample.supportedTargets;
    if (supported.length > 0) {
      requestTargetSafe(pickHighestTarget(supported), supported);
    } else if (typeof nativeModule.getSnapshot === 'function') {
      void nativeModule.getSnapshot().then((raw) => {
        if (!mounted.current) return;
        const norm = normalizeSample((raw ?? {}) as Partial<AdaptivePerformanceSample>);
        sampleRef.current = norm;
        if (!SEVERE_THERMAL.has(norm.thermalStatus) && norm.supportedTargets.length > 0) {
          requestTargetSafe(pickHighestTarget(norm.supportedTargets), norm.supportedTargets);
        }
      }).catch(() => undefined);
    }
  }, [appForeground, gameBoostCount, requestTargetSafe]);

  const applySample = useCallback((rawSample: Partial<AdaptivePerformanceSample>) => {
    if (!mounted.current) return;
    const nextSample = normalizeSample(rawSample);
    const nextTier = controller.current!.update(nextSample);
    sampleRef.current = nextSample;
    const thermalSafe = !SEVERE_THERMAL.has(nextSample.thermalStatus);
    const effectiveTier: AnimationPerformanceTier = thermalSafe ? 'high' : nextTier;
    setTier((prevTier) => (prevTier !== effectiveTier ? effectiveTier : prevTier));
    setMonitoringStatus((prevStatus) =>
      prevStatus !== nextSample.monitoringStatus ? nextSample.monitoringStatus : prevStatus,
    );

    const targetFps: TargetFps = thermalSafe && nextSample.supportedTargets.length > 0
      ? pickHighestTarget(nextSample.supportedTargets)
      : TARGET_FPS[['low', 'medium', 'high'].indexOf(nextTier)];
    requestTargetSafe(targetFps, nextSample.supportedTargets);
  }, [requestTargetSafe]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAppForeground(isForegroundAppState(state));
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!nativeModule) {
      setMonitoringStatus(fallbackMonitoringStatus(Platform.OS));
      return;
    }

    mounted.current = true;
    const session = new NativeMonitoringSession(nativeModule);
    void session.start(applySample, () => {
      if (!mounted.current) return;
      sampleRef.current = { ...DEFAULT_SAMPLE, monitoringStatus: 'error' };
      setMonitoringStatus('error');
      controller.current?.reset();
      setTier('low');
    });

    return () => {
      mounted.current = false;
      void session.stop();
    };
  }, [applySample]);

  const profile = useMemo<AdaptiveAnimationProfile>(() => {
    const isBoosted = !SEVERE_THERMAL.has(sampleRef.current.thermalStatus);
    const effectiveTier: AnimationPerformanceTier = isBoosted ? 'high' : tier;
    const tierIndex = ['low', 'medium', 'high'].indexOf(effectiveTier);
    const profileValues = [
      { animationDurationScale: 1.2, confettiStaggerScale: 1.7, heartDelayScale: 1.5, effectMultiplier: 0.5 },
      { animationDurationScale: 1.1, confettiStaggerScale: 1.3, heartDelayScale: 1.2, effectMultiplier: 0.75 },
      { animationDurationScale: 1, confettiStaggerScale: 1, heartDelayScale: 1, effectMultiplier: 1 },
    ][tierIndex] ?? { animationDurationScale: 1, confettiStaggerScale: 1, heartDelayScale: 1, effectMultiplier: 1 };

    const boostedTarget = isBoosted && sampleRef.current.supportedTargets.length > 0
      ? pickHighestTarget(sampleRef.current.supportedTargets)
      : isBoosted
        ? 120
        : TARGET_FPS[Math.max(0, tierIndex)];

    return {
      ...profileValues,
      tier: effectiveTier,
      targetFps: boostedTarget,
      telemetryAvailable: (sampleRef.current.frameMetricsSupported ?? false) && monitoringStatus !== 'error',
      appForeground,
      get sample() {
        return sampleRef.current;
      },
    };
  }, [appForeground, gameBoostCount, monitoringStatus, tier]);

  return (
    <HighRefreshBoostContext.Provider value={setGameBoost}>
      <AdaptivePerformanceContext.Provider value={profile}>
        {children}
      </AdaptivePerformanceContext.Provider>
    </HighRefreshBoostContext.Provider>
  );
}

export function useAdaptivePerformance(): AdaptiveAnimationProfile {
  return useContext(AdaptivePerformanceContext);
}

/**
 * Call inside any interactive game screen to immediately unlock the device's
 * highest supported refresh rate (120 Hz → 90 Hz → 60 Hz) while foregrounded.
 */
export function useHighRefreshRateForGame(): void {
  const setGameBoost = useContext(HighRefreshBoostContext);
  useEffect(() => {
    setGameBoost(true);
    return () => setGameBoost(false);
  }, [setGameBoost]);
}

export async function getDeviceMemoryInfo(): Promise<{
  deviceMemoryMb: number | null;
  thermalStatus: string | null;
}> {
  if (!nativeModule || typeof nativeModule.getSnapshot !== 'function') {
    return { deviceMemoryMb: null, thermalStatus: null };
  }
  try {
    const raw = (await nativeModule.getSnapshot()) as Partial<AdaptivePerformanceSample> | null;
    const mem = typeof raw?.deviceMemoryMb === 'number' && Number.isFinite(raw.deviceMemoryMb)
      ? raw.deviceMemoryMb
      : null;
    const thermal = typeof raw?.thermalStatus === 'string' ? raw.thermalStatus : null;
    return { deviceMemoryMb: mem, thermalStatus: thermal };
  } catch {
    return { deviceMemoryMb: null, thermalStatus: null };
  }
}
