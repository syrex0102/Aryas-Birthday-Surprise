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
  tier: 'low',
  targetFps: 60,
  animationDurationScale: 1.2,
  confettiStaggerScale: 1.7,
  heartDelayScale: 1.5,
  effectMultiplier: 0.6,
  telemetryAvailable: false,
  appForeground: true,
  sample: { ...DEFAULT_SAMPLE, monitoringStatus: fallbackMonitoringStatus(Platform.OS) },
};

const AdaptivePerformanceContext = createContext<AdaptiveAnimationProfile>(DEFAULT_PROFILE);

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
  const [tier, setTier] = useState<AnimationPerformanceTier>('low');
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

  const applySample = useCallback((rawSample: Partial<AdaptivePerformanceSample>) => {
    if (!mounted.current) return;
    const nextSample = normalizeSample(rawSample);
    const nextTier = controller.current!.update(nextSample);
    sampleRef.current = nextSample;
    setTier((prevTier) => (prevTier !== nextTier ? nextTier : prevTier));
    setMonitoringStatus((prevStatus) =>
      prevStatus !== nextSample.monitoringStatus ? nextSample.monitoringStatus : prevStatus,
    );

    const targetFps = TARGET_FPS[['low', 'medium', 'high'].indexOf(nextTier)];
    if (
      lastRequestedTarget.current !== targetFps &&
      nativeModule &&
      nextSample.supportedTargets.includes(targetFps)
    ) {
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
    }
  }, []);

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
    const tierIndex = ['low', 'medium', 'high'].indexOf(tier);
    const profileValues = [
      { animationDurationScale: 1.2, confettiStaggerScale: 1.7, heartDelayScale: 1.5, effectMultiplier: 0.5 },
      { animationDurationScale: 1.1, confettiStaggerScale: 1.3, heartDelayScale: 1.2, effectMultiplier: 0.75 },
      { animationDurationScale: 1, confettiStaggerScale: 1, heartDelayScale: 1, effectMultiplier: 1 },
    ][tierIndex] ?? { animationDurationScale: 1.2, confettiStaggerScale: 1.7, heartDelayScale: 1.5, effectMultiplier: 0.5 };

    return {
      ...profileValues,
      tier,
      targetFps: TARGET_FPS[Math.max(0, tierIndex)],
      telemetryAvailable: (sampleRef.current.frameMetricsSupported ?? false) && monitoringStatus !== 'error',
      appForeground,
      get sample() {
        return sampleRef.current;
      },
    };
  }, [appForeground, monitoringStatus, tier]);

  return (
    <AdaptivePerformanceContext.Provider value={profile}>
      {children}
    </AdaptivePerformanceContext.Provider>
  );
}

export function useAdaptivePerformance(): AdaptiveAnimationProfile {
  return useContext(AdaptivePerformanceContext);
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
