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

export interface NetworkRouteChangeEvent {
  transport: string;
  validated: boolean;
  changed: boolean;
  timestampMs: number;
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
  probeNativeEqualizerSupport?: () => Promise<{ supported: boolean; bandCount: number; reason: string }>;
  setCallAudioRoute?: (route: 'earpiece' | 'speaker' | 'bluetooth') => Promise<{ applied: boolean; route: string; error?: string }>;
  clearCallAudioRoute?: () => Promise<boolean>;
  startIncomingCallRing?: (
    callerName: string,
    callType: 'voice' | 'video',
    callId: string,
    ringtoneRef: string | null,
    vibrate: boolean,
  ) => Promise<boolean>;
  stopIncomingCallRing?: () => Promise<boolean>;
  startNetworkMonitoring?: () => Promise<boolean>;
  stopNetworkMonitoring?: () => Promise<boolean>;
  isPipSupported?: () => Promise<boolean>;
  setAutoEnterCallPip?: (enabled: boolean, isVideo: boolean) => Promise<boolean>;
  enterCallPipMode?: (aspectW: number, aspectH: number) => Promise<{ supported: boolean; entered: boolean }>;
  getSpeechRecognitionCapabilities?: () => Promise<{
    liveAvailable: boolean;
    onDeviceAvailable: boolean;
    fileTranscriptionSupported: boolean;
  }>;
  startVoiceDictation?: (localeTag: string) => Promise<{ started: boolean; error?: string }>;
  stopVoiceDictation?: () => Promise<boolean>;
  transcribeAudioFileOnDevice?: (
    fileUri: string,
    localeTag: string,
  ) => Promise<{ ok: boolean; supported: boolean; transcript?: string; reason?: string }>;
  prepareOfflineTranslationPair?: (
    sourceLang: 'en' | 'hi' | 'mr',
    targetLang: 'en' | 'hi' | 'mr',
  ) => Promise<{ ready: boolean; message: string }>;
  translateOnDevice?: (
    text: string,
    sourceLang: 'en' | 'hi' | 'mr',
    targetLang: 'en' | 'hi' | 'mr',
    autoDownload: boolean,
  ) => Promise<{
    ok: boolean;
    translatedText?: string;
    error?: string;
    needsModelDownload?: boolean;
    offlineOnly?: boolean;
  }>;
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

  /** True when this Android build has the native incoming-call ring bridge. */
  hasNativeIncomingCallRing(): boolean {
    const mod = getNativeModule();
    return Boolean(mod && typeof mod.startIncomingCallRing === 'function');
  },

  /**
   * Native Android incoming-call ring: looping original chime, looping
   * vibration and a full-screen incoming-call notification that can appear
   * over the lock screen. Returns false when native ringing is unavailable.
   */
  async startIncomingCallRing(
    callerName: string,
    callType: 'voice' | 'video',
    callId: string,
    ringtoneRef: string | null = null,
    vibrate = true,
  ): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.startIncomingCallRing !== 'function') return false;
    try {
      return Boolean(
        await mod.startIncomingCallRing(callerName, callType, callId, ringtoneRef, vibrate),
      );
    } catch {
      return false;
    }
  },

  async stopIncomingCallRing(): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.stopIncomingCallRing !== 'function') return false;
    try {
      return Boolean(await mod.stopIncomingCallRing());
    } catch {
      return false;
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

  async probeNativeEqualizerSupport(): Promise<{
    supported: boolean;
    bandCount: number;
    reason: string;
  }> {
    const mod = getNativeModule();
    if (!mod || typeof mod.probeNativeEqualizerSupport !== 'function') {
      return {
        supported: false,
        bandCount: 0,
        reason: 'Android native equalizer bridge unavailable in current runtime.',
      };
    }
    try {
      return await mod.probeNativeEqualizerSupport();
    } catch {
      return {
        supported: false,
        bandCount: 0,
        reason: 'Android equalizer probe unavailable on this device.',
      };
    }
  },

  async setCallAudioRoute(route: 'earpiece' | 'speaker' | 'bluetooth'): Promise<{
    applied: boolean;
    route: string;
    error?: string;
  }> {
    const mod = getNativeModule();
    if (!mod || typeof mod.setCallAudioRoute !== 'function') {
      return { applied: false, route, error: 'Native call audio routing unavailable.' };
    }
    try {
      return await mod.setCallAudioRoute(route);
    } catch {
      return { applied: false, route, error: 'Call audio routing threw a native error.' };
    }
  },

  async clearCallAudioRoute(): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.clearCallAudioRoute !== 'function') return false;
    try {
      return await mod.clearCallAudioRoute();
    } catch {
      return false;
    }
  },

  async isPipSupported(): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.isPipSupported !== 'function') return false;
    try {
      return await mod.isPipSupported();
    } catch {
      return false;
    }
  },

  async setAutoEnterCallPip(enabled: boolean, isVideo: boolean): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.setAutoEnterCallPip !== 'function') return false;
    try {
      return await mod.setAutoEnterCallPip(enabled, isVideo);
    } catch {
      return false;
    }
  },

  async enterCallPipMode(isVideo: boolean): Promise<{ supported: boolean; entered: boolean }> {
    const mod = getNativeModule();
    if (!mod || typeof mod.enterCallPipMode !== 'function') {
      return { supported: false, entered: false };
    }
    try {
      return await mod.enterCallPipMode(isVideo ? 9 : 3, isVideo ? 16 : 4);
    } catch {
      return { supported: false, entered: false };
    }
  },

  subscribePipMode(listener: (isInPip: boolean) => void): () => void {
    const mod = getNativeModule();
    if (!mod || typeof mod.addListener !== 'function') return () => {};
    const sub = mod.addListener('onPipModeChanged', (event) => {
      listener(Boolean(event?.isInPip));
    });
    return () => {
      try {
        sub.remove();
      } catch {
      }
    };
  },

  subscribeNetworkRouteChanges(listener: (event: NetworkRouteChangeEvent) => void): () => void {
    const mod = getNativeModule();
    if (!mod || typeof mod.addListener !== 'function') return () => {};
    const sub = mod.addListener('onNetworkRouteChanged', (event) => {
      listener({
        transport: typeof event?.transport === 'string' ? event.transport : 'unknown',
        validated: Boolean(event?.validated),
        changed: Boolean(event?.changed),
        timestampMs: typeof event?.timestampMs === 'number' ? event.timestampMs : Date.now(),
      });
    });
    if (typeof mod.startNetworkMonitoring === 'function') {
      void mod.startNetworkMonitoring().catch(() => undefined);
    }
    return () => {
      try {
        sub.remove();
      } catch {
      }
      if (typeof mod.stopNetworkMonitoring === 'function') {
        void mod.stopNetworkMonitoring().catch(() => undefined);
      }
    };
  },

  async getSpeechRecognitionCapabilities(): Promise<{
    liveAvailable: boolean;
    onDeviceAvailable: boolean;
    fileTranscriptionSupported: boolean;
  }> {
    const mod = getNativeModule();
    if (!mod || typeof mod.getSpeechRecognitionCapabilities !== 'function') {
      return { liveAvailable: false, onDeviceAvailable: false, fileTranscriptionSupported: false };
    }
    try {
      return await mod.getSpeechRecognitionCapabilities();
    } catch {
      return { liveAvailable: false, onDeviceAvailable: false, fileTranscriptionSupported: false };
    }
  },

  subscribeSpeechDictation(handlers: {
    onResult: (text: string, isFinal: boolean) => void;
    onError: (message: string) => void;
    onEnd: () => void;
  }): () => void {
    const mod = getNativeModule();
    if (!mod || typeof mod.addListener !== 'function') return () => {};
    const subs = [
      mod.addListener('onSpeechDictationResult', (e) => {
        handlers.onResult(String(e?.text ?? ''), Boolean(e?.isFinal));
      }),
      mod.addListener('onSpeechDictationError', (e) => {
        handlers.onError(String(e?.message ?? 'Speech dictation error.'));
      }),
      mod.addListener('onSpeechDictationEnd', () => {
        handlers.onEnd();
      }),
    ];
    return () => {
      for (const s of subs) {
        try {
          s.remove();
        } catch {
        }
      }
    };
  },

  async startVoiceDictation(localeTag = 'en-IN'): Promise<{ started: boolean; error?: string }> {
    const mod = getNativeModule();
    if (!mod || typeof mod.startVoiceDictation !== 'function') {
      return { started: false, error: 'Android speech bridge is unavailable in this runtime.' };
    }
    try {
      return await mod.startVoiceDictation(localeTag);
    } catch (err) {
      return { started: false, error: err instanceof Error ? err.message : 'Could not start speech dictation.' };
    }
  },

  async stopVoiceDictation(): Promise<void> {
    const mod = getNativeModule();
    if (!mod || typeof mod.stopVoiceDictation !== 'function') return;
    await mod.stopVoiceDictation().catch(() => undefined);
  },

  async transcribeAudioFileOnDevice(
    fileUri: string,
    localeTag = 'en-IN',
  ): Promise<{ ok: boolean; supported: boolean; transcript?: string; reason?: string }> {
    const mod = getNativeModule();
    if (!mod || typeof mod.transcribeAudioFileOnDevice !== 'function') {
      return {
        ok: false,
        supported: false,
        reason: 'Offline voice transcription requires an installed Android APK build (Android 13+).',
      };
    }
    try {
      return await mod.transcribeAudioFileOnDevice(fileUri, localeTag);
    } catch (err) {
      return {
        ok: false,
        supported: false,
        reason: err instanceof Error ? err.message : 'On-device audio transcription failed.',
      };
    }
  },

  async prepareOfflineTranslationPair(
    sourceLang: 'en' | 'hi' | 'mr',
    targetLang: 'en' | 'hi' | 'mr',
  ): Promise<{ ready: boolean; message: string }> {
    const mod = getNativeModule();
    if (!mod || typeof mod.prepareOfflineTranslationPair !== 'function') {
      return { ready: false, message: 'Offline ML Kit translation requires the Android native build.' };
    }
    try {
      return await mod.prepareOfflineTranslationPair(sourceLang, targetLang);
    } catch (err) {
      return { ready: false, message: err instanceof Error ? err.message : 'Model download failed.' };
    }
  },

  async translateOnDevice(
    text: string,
    sourceLang: 'en' | 'hi' | 'mr',
    targetLang: 'en' | 'hi' | 'mr',
    autoDownload = true,
  ): Promise<{
    ok: boolean;
    translatedText?: string;
    error?: string;
    needsModelDownload?: boolean;
    offlineOnly?: boolean;
  }> {
    const mod = getNativeModule();
    if (!mod || typeof mod.translateOnDevice !== 'function') {
      return {
        ok: false,
        error: 'Offline ML Kit translation requires an installed Android APK build.',
      };
    }
    try {
      return await mod.translateOnDevice(text, sourceLang, targetLang, autoDownload);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'On-device translation failed.',
      };
    }
  },
};
