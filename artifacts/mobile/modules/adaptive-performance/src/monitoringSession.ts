import type { AdaptivePerformanceSample } from "./controller";

export interface NativeMonitoringBridge {
  getSnapshot: () => Promise<Partial<AdaptivePerformanceSample>>;
  startMonitoring: () => Promise<void>;
  stopMonitoring: () => Promise<void>;
  setTargetFps: (targetFps: 60 | 90 | 120) => Promise<{
    accepted: boolean;
    targetFps: 60 | 90 | 120;
    displayModeApplied: boolean;
  }>;
  addListener: (
    eventName: "onPerformanceSample",
    listener: (sample: Partial<AdaptivePerformanceSample>) => void,
  ) => { remove: () => void };
}

export class NativeMonitoringSession {
  private active = false;
  private generation = 0;
  private subscription: { remove: () => void } | null = null;
  private readonly nativeModule: NativeMonitoringBridge;

  constructor(nativeModule: NativeMonitoringBridge) {
    this.nativeModule = nativeModule;
  }

  async start(
    onSample: (sample: Partial<AdaptivePerformanceSample>) => void,
    onError: (error: unknown) => void,
  ): Promise<void> {
    if (this.active) return;
    this.active = true;
    const generation = ++this.generation;

    try {
      this.subscription = this.nativeModule.addListener(
        "onPerformanceSample",
        (sample) => {
          if (this.isCurrent(generation)) onSample(sample);
        },
      );
      await this.nativeModule.startMonitoring();
      if (!this.isCurrent(generation)) return;
      const snapshot = await this.nativeModule.getSnapshot();
      if (this.isCurrent(generation)) onSample(snapshot);
    } catch (error) {
      if (!this.isCurrent(generation)) return;
      this.active = false;
      this.subscription?.remove();
      this.subscription = null;
      try {
        await this.nativeModule.stopMonitoring();
      } catch {
        // A failed native initialization must not prevent JavaScript cleanup.
      }
      onError(error);
    }
  }

  async stop(): Promise<void> {
    if (!this.active) return;
    this.active = false;
    this.generation += 1;
    this.subscription?.remove();
    this.subscription = null;
    try {
      await this.nativeModule.stopMonitoring();
    } catch {
      // Native cleanup is best-effort when the module is shutting down.
    }
  }

  private isCurrent(generation: number): boolean {
    return this.active && this.generation === generation;
  }
}

export function isForegroundAppState(
  state: string | null | undefined,
): boolean {
  return state == null || state === "active";
}
