import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

export interface SystemAudioCapabilities {
  becomingNoisySupported: boolean;
  callModeSupported: boolean;
}

export interface AudioFileProbeResult {
  valid: boolean;
  durationSec?: number;
  title?: string | null;
  artist?: string | null;
  reason?: string;
}

export interface PickAuthorizedAudioResult {
  canceled: boolean;
  valid: boolean;
  uri?: string;
  fileName?: string;
  sizeBytes?: number;
  durationSec?: number;
  reason?: string;
}

export interface AudioWaveformResult {
  supported: boolean;
  bins: number[];
  durationSec?: number;
}

interface NativeAaruAudioSystem {
  addListener?: (eventName: string, listener: (event: Record<string, unknown>) => void) => { remove: () => void };
  startSystemAudioMonitoring(): Promise<SystemAudioCapabilities>;
  stopSystemAudioMonitoring(): Promise<void>;
  setPlaybackWakeLock(active: boolean): Promise<boolean>;
  ensurePrivateAudioSandbox(): Promise<{ directoryUri: string; noMediaExists: boolean }>;
  probeAudioFile(fileUri: string): Promise<AudioFileProbeResult>;
  extractAudioWaveform?: (fileUri: string, bins: number) => Promise<AudioWaveformResult>;
  pickAndImportAuthorizedAudio(trackId: string): Promise<PickAuthorizedAudioResult>;
}

function getNativeModule(): NativeAaruAudioSystem | null {
  if (Platform.OS !== 'android') return null;
  try {
    return requireOptionalNativeModule<NativeAaruAudioSystem>('AaruAudioSystem');
  } catch {
    return null;
  }
}

export const AaruAudioSystem = {
  isNativeAvailable(): boolean {
    return getNativeModule() !== null;
  },

  async startMonitoring(handlers: {
    onBecomingNoisy: () => void;
    onCallInterruptionChange: (active: boolean) => void;
  }): Promise<() => void> {
    const mod = getNativeModule();
    if (!mod) return () => {};

    const subscriptions: { remove: () => void }[] = [];
    if (typeof mod.addListener === 'function') {
      subscriptions.push(
        mod.addListener('onAudioBecomingNoisy', () => {
          handlers.onBecomingNoisy();
        }),
      );
      subscriptions.push(
        mod.addListener('onAudioInterruption', (event) => {
          handlers.onCallInterruptionChange(Boolean(event?.active));
        }),
      );
    }

    try {
      await mod.startSystemAudioMonitoring();
    } catch {
      // Safe fallback: ExpoAudio audio focus remains active
    }

    return () => {
      for (const sub of subscriptions) {
        try {
          sub.remove();
        } catch {
          // Ignore teardown errors
        }
      }
      void mod.stopSystemAudioMonitoring().catch(() => undefined);
    };
  },

  async ensurePrivateAudioSandbox(): Promise<{ directoryUri: string; noMediaExists: boolean } | null> {
    const mod = getNativeModule();
    if (!mod) return null;
    try {
      return await mod.ensurePrivateAudioSandbox();
    } catch {
      return null;
    }
  },

  async probeAudioFile(fileUri: string): Promise<AudioFileProbeResult | null> {
    const mod = getNativeModule();
    if (!mod) return null;
    try {
      return await mod.probeAudioFile(fileUri);
    } catch {
      return null;
    }
  },

  async pickAndImportAuthorizedAudio(trackId: string): Promise<PickAuthorizedAudioResult | null> {
    const mod = getNativeModule();
    if (!mod) return null;
    try {
      return await mod.pickAndImportAuthorizedAudio(trackId);
    } catch {
      return null;
    }
  },

  async setPlaybackWakeLock(active: boolean): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.setPlaybackWakeLock !== 'function') return false;
    try {
      return await mod.setPlaybackWakeLock(active);
    } catch {
      return false;
    }
  },

  async extractAudioWaveform(fileUri: string, bins = 48): Promise<AudioWaveformResult | null> {
    const mod = getNativeModule();
    if (!mod || typeof mod.extractAudioWaveform !== 'function') return null;
    try {
      return await mod.extractAudioWaveform(fileUri, bins);
    } catch {
      return null;
    }
  },
};
