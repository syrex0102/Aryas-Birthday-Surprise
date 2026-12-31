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

export interface PendingCallAction {
  action: 'answer' | 'decline' | 'open';
  callId: string;
}

interface NativeAaruAudioSystem {
  addListener?: (eventName: string, listener: (event: Record<string, unknown>) => void) => { remove: () => void };
  setScreenOrientation?: (mode: 'landscape' | 'portrait' | 'unspecified') => Promise<boolean>;
  startSystemAudioMonitoring(): Promise<SystemAudioCapabilities>;
  stopSystemAudioMonitoring(): Promise<void>;
  setPlaybackWakeLock(active: boolean): Promise<boolean>;
  clearLockScreenMusicSession?: () => Promise<boolean>;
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
  startOngoingCallService?: (callType: 'voice' | 'video', callId: string, includeCamera: boolean) => Promise<boolean>;
  stopOngoingCallService?: () => Promise<boolean>;
  consumePendingCallAction?: () => Promise<{ action?: string; callId?: string } | null>;
  canUseFullScreenIntent?: () => Promise<boolean>;
  openFullScreenIntentSettings?: () => Promise<boolean>;
  setCallActionAuth?: (
    supabaseUrl: string,
    anonKey: string,
    accessToken: string,
    expiresAtMs: number,
    vaultId: string,
    deviceId: string,
  ) => Promise<boolean>;
  clearCallActionAuth?: () => Promise<boolean>;
  inspectMediaUri?: (uriStr: string) => Promise<{
    accessible: boolean;
    byteSize: number;
    displayName?: string | null;
    mimeType?: string | null;
    durationMs: number;
    width: number;
    height: number;
  }>;
  takePersistableMediaPermission?: (uriStr: string, writable: boolean) => Promise<boolean>;
  hashMediaUriSha256?: (uriStr: string) => Promise<{ sha256Hex: string; byteSize: number }>;
  readMediaChunkBase64?: (
    uriStr: string,
    offset: number,
    length: number,
  ) => Promise<{ bytesRead: number; base64: string; sha256Hex: string }>;
  writeStagingMediaChunk?: (
    transferId: string,
    offset: number,
    base64Data: string,
    expectedChunkSha256: string | null,
  ) => Promise<{ ok: boolean; error?: string; bytesWritten?: number; sha256Hex?: string; tempUri?: string }>;
  finalizeStagingMedia?: (
    transferId: string,
    targetTreeUri: string | null,
    privateSubfolder: string | null,
    fileName: string,
    mimeType: string,
    expectedSha256: string,
    expectedSize: number,
    collisionMode: 'skip' | 'keep_both' | 'overwrite',
  ) => Promise<{
    ok: boolean;
    skipped?: boolean;
    error?: string;
    destinationUri?: string;
    sha256Hex?: string;
    byteSize?: number;
  }>;
  cleanupMediaStaging?: (transferId: string | null) => Promise<{ removedCount: number; freedBytes: number }>;
  getStorageOverview?: (treeUriStr: string | null) => Promise<{
    internalFreeBytes: number;
    internalTotalBytes: number;
    cacheBytes: number;
    stagingTempBytes: number;
    appMediaVaultBytes: number;
    safAccessible: boolean;
    safFileCount: number;
  }>;
  getLocalWifiIpAddress?: () => Promise<string | null>;
  startLanTransferServer?: (
    keyBase64: string,
    transferId: string,
  ) => Promise<{ port: number; host?: string | null }>;
  stopLanTransferServer?: () => Promise<boolean>;
  probeLanTransferEndpoint?: (
    host: string,
    port: number,
    keyBase64: string,
    transferId: string,
  ) => Promise<boolean>;
  sendMediaChunkOverLan?: (
    host: string,
    port: number,
    keyBase64: string,
    transferId: string,
    uriStr: string,
    chunkIndex: number,
    offset: number,
    length: number,
  ) => Promise<{ ok: boolean; error?: string; bytesSent?: number; sha256Hex?: string }>;
  startLoopbackMediaProxy?: (
    proxyId: string,
    uriStr: string,
    mimeType: string,
    totalBytes: number,
    token: string,
  ) => Promise<string>;
  stopLoopbackMediaProxy?: (proxyId: string) => Promise<boolean>;
  startNetworkMonitoring?: () => Promise<boolean>;
  registerHostStreamSource?: (streamId: string, uriStr: string) => Promise<boolean>;
  unregisterHostStreamSource?: (streamId: string) => Promise<boolean>;
  startRemoteStreamProxy?: (
    proxyId: string,
    mimeType: string,
    totalBytes: number,
    token: string,
    streamId: string,
    lanHost: string | null,
    lanPort: number,
    lanKeyBase64: string | null,
  ) => Promise<string>;
  fulfillRemoteRangeRequest?: (requestId: string, base64Data: string) => Promise<boolean>;
  failRemoteRangeRequest?: (requestId: string, errorMsg: string) => Promise<boolean>;
  composePhotoStudioImage?: (params: {
    slots: Array<{ uri: string; rotationDeg: number; zoom: number }>;
    layoutId: string;
    backgroundHex: string;
    frameColorHex: string;
    frameWidth: number;
    cornerRadius: number;
    colorMatrix: readonly number[];
    captionText: string;
    captionColorHex: string;
    outputFileName: string;
    targetTreeUri: string | null;
  }) => Promise<{
    ok: boolean;
    uri: string;
    localCacheUri: string;
    fileName: string;
    byteSize: number;
    savedLocation: string;
  }>;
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

  async setScreenOrientation(mode: 'landscape' | 'portrait' | 'unspecified'): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.setScreenOrientation !== 'function') return false;
    try {
      return await mod.setScreenOrientation(mode);
    } catch {
      return false;
    }
  },

  async clearLockScreenMusicSession(): Promise<void> {
    const mod = getNativeModule();
    if (!mod || typeof mod.clearLockScreenMusicSession !== 'function') return;
    try {
      await mod.clearLockScreenMusicSession();
    } catch {
      // Safe fallback when native module is unavailable on web
    }
  },

  async startMonitoring(handlers: {
    onBecomingNoisy: () => void;
    onCallInterruptionChange: (active: boolean) => void;
    onLockScreenTrackCommand?: (action: 'next' | 'previous' | 'stop') => void;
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
      if (handlers.onLockScreenTrackCommand) {
        const cb = handlers.onLockScreenTrackCommand;
        subscriptions.push(
          mod.addListener('onLockScreenTrackCommand', (event) => {
            const action = event?.action;
            if (action === 'next' || action === 'previous' || action === 'stop') {
              cb(action);
            }
          }),
        );
      }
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

  async startOngoingCallService(
    callType: 'voice' | 'video',
    callId: string,
    includeCamera = false,
  ): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.startOngoingCallService !== 'function') return false;
    try {
      return Boolean(await mod.startOngoingCallService(callType, callId, includeCamera));
    } catch {
      return false;
    }
  },

  async stopOngoingCallService(): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.stopOngoingCallService !== 'function') return false;
    try {
      return Boolean(await mod.stopOngoingCallService());
    } catch {
      return false;
    }
  },

  /**
   * Store the short-lived auth values the native Decline notification action
   * uses to reject a call without opening the app.
   */
  async setCallActionAuth(params: {
    supabaseUrl: string;
    anonKey: string;
    accessToken: string;
    expiresAtMs: number;
    vaultId: string;
    deviceId: string;
  }): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.setCallActionAuth !== 'function') return false;
    try {
      return Boolean(
        await mod.setCallActionAuth(
          params.supabaseUrl,
          params.anonKey,
          params.accessToken,
          params.expiresAtMs,
          params.vaultId,
          params.deviceId,
        ),
      );
    } catch {
      return false;
    }
  },

  async clearCallActionAuth(): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.clearCallActionAuth !== 'function') return false;
    try {
      return Boolean(await mod.clearCallActionAuth());
    } catch {
      return false;
    }
  },

  /**
   * Read and clear an Answer/Decline action from the native incoming-call
   * notification. Returns null when there is no pending action.
   */
  async consumePendingCallAction(): Promise<PendingCallAction | null> {
    const mod = getNativeModule();
    if (!mod || typeof mod.consumePendingCallAction !== 'function') return null;
    try {
      const result = await mod.consumePendingCallAction();
      if (!result) return null;
      const action =
        result.action === 'answer'
          ? 'answer'
          : result.action === 'decline'
            ? 'decline'
            : result.action === 'open'
              ? 'open'
              : null;
      if (!action) return null;
      return { action, callId: typeof result.callId === 'string' ? result.callId : '' };
    } catch {
      return null;
    }
  },

  /** True when Android allows full-screen call alerts to show over the lock screen. */
  async canUseFullScreenIntent(): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.canUseFullScreenIntent !== 'function') return true;
    try {
      return Boolean(await mod.canUseFullScreenIntent());
    } catch {
      return true;
    }
  },

  /** Opens the Android setting where full-screen alerts are allowed for this app. */
  async openFullScreenIntentSettings(): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.openFullScreenIntentSettings !== 'function') return false;
    try {
      return Boolean(await mod.openFullScreenIntentSettings());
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

  async inspectMediaUri(uriStr: string) {
    const mod = getNativeModule();
    if (!mod || typeof mod.inspectMediaUri !== 'function') return null;
    return mod.inspectMediaUri(uriStr).catch(() => null);
  },

  async takePersistableMediaPermission(uriStr: string, writable = false): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.takePersistableMediaPermission !== 'function') return false;
    return mod.takePersistableMediaPermission(uriStr, writable).catch(() => false);
  },

  async hashMediaUriSha256(uriStr: string) {
    const mod = getNativeModule();
    if (!mod || typeof mod.hashMediaUriSha256 !== 'function') return null;
    return mod.hashMediaUriSha256(uriStr).catch(() => null);
  },

  async readMediaChunkBase64(uriStr: string, offset: number, length: number) {
    const mod = getNativeModule();
    if (!mod || typeof mod.readMediaChunkBase64 !== 'function') return null;
    return mod.readMediaChunkBase64(uriStr, offset, length);
  },

  async writeStagingMediaChunk(
    transferId: string,
    offset: number,
    base64Data: string,
    expectedChunkSha256: string | null,
  ) {
    const mod = getNativeModule();
    if (!mod || typeof mod.writeStagingMediaChunk !== 'function') return null;
    return mod.writeStagingMediaChunk(transferId, offset, base64Data, expectedChunkSha256);
  },

  async finalizeStagingMedia(params: {
    transferId: string;
    targetTreeUri: string | null;
    privateSubfolder?: string | null;
    fileName: string;
    mimeType: string;
    expectedSha256: string;
    expectedSize: number;
    collisionMode: 'skip' | 'keep_both' | 'overwrite';
  }) {
    const mod = getNativeModule();
    if (!mod || typeof mod.finalizeStagingMedia !== 'function') return null;
    return mod.finalizeStagingMedia(
      params.transferId,
      params.targetTreeUri,
      params.privateSubfolder ?? null,
      params.fileName,
      params.mimeType,
      params.expectedSha256,
      params.expectedSize,
      params.collisionMode,
    );
  },

  async cleanupMediaStaging(transferId: string | null = null) {
    const mod = getNativeModule();
    if (!mod || typeof mod.cleanupMediaStaging !== 'function') return { removedCount: 0, freedBytes: 0 };
    return mod.cleanupMediaStaging(transferId).catch(() => ({ removedCount: 0, freedBytes: 0 }));
  },

  async getStorageOverview(treeUriStr: string | null) {
    const mod = getNativeModule();
    if (!mod || typeof mod.getStorageOverview !== 'function') return null;
    return mod.getStorageOverview(treeUriStr).catch(() => null);
  },

  async getLocalWifiIpAddress(): Promise<string | null> {
    const mod = getNativeModule();
    if (!mod || typeof mod.getLocalWifiIpAddress !== 'function') return null;
    return mod.getLocalWifiIpAddress().catch(() => null);
  },

  async startLanTransferServer(keyBase64: string, transferId: string) {
    const mod = getNativeModule();
    if (!mod || typeof mod.startLanTransferServer !== 'function') return null;
    return mod.startLanTransferServer(keyBase64, transferId).catch(() => null);
  },

  async stopLanTransferServer(): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.stopLanTransferServer !== 'function') return false;
    return mod.stopLanTransferServer().catch(() => false);
  },

  async probeLanTransferEndpoint(host: string, port: number, keyBase64: string, transferId: string): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.probeLanTransferEndpoint !== 'function') return false;
    return mod.probeLanTransferEndpoint(host, port, keyBase64, transferId).catch(() => false);
  },

  async sendMediaChunkOverLan(params: {
    host: string;
    port: number;
    keyBase64: string;
    transferId: string;
    uriStr: string;
    chunkIndex: number;
    offset: number;
    length: number;
  }) {
    const mod = getNativeModule();
    if (!mod || typeof mod.sendMediaChunkOverLan !== 'function') return null;
    return mod.sendMediaChunkOverLan(
      params.host,
      params.port,
      params.keyBase64,
      params.transferId,
      params.uriStr,
      params.chunkIndex,
      params.offset,
      params.length,
    );
  },

  async startLoopbackMediaProxy(params: {
    proxyId: string;
    uriStr: string;
    mimeType: string;
    totalBytes: number;
    token: string;
  }): Promise<string | null> {
    const mod = getNativeModule();
    if (!mod || typeof mod.startLoopbackMediaProxy !== 'function') return null;
    return mod
      .startLoopbackMediaProxy(params.proxyId, params.uriStr, params.mimeType, params.totalBytes, params.token)
      .catch(() => null);
  },

  async stopLoopbackMediaProxy(proxyId: string): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.stopLoopbackMediaProxy !== 'function') return false;
    return mod.stopLoopbackMediaProxy(proxyId).catch(() => false);
  },

  async registerHostStreamSource(streamId: string, uriStr: string): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.registerHostStreamSource !== 'function') return false;
    return mod.registerHostStreamSource(streamId, uriStr).catch(() => false);
  },

  async unregisterHostStreamSource(streamId: string): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.unregisterHostStreamSource !== 'function') return false;
    return mod.unregisterHostStreamSource(streamId).catch(() => false);
  },

  async startRemoteStreamProxy(params: {
    proxyId: string;
    mimeType: string;
    totalBytes: number;
    token: string;
    streamId: string;
    lanHost: string | null;
    lanPort: number;
    lanKeyBase64: string | null;
  }): Promise<string | null> {
    const mod = getNativeModule();
    if (!mod || typeof mod.startRemoteStreamProxy !== 'function') return null;
    return mod
      .startRemoteStreamProxy(
        params.proxyId,
        params.mimeType,
        params.totalBytes,
        params.token,
        params.streamId,
        params.lanHost,
        params.lanPort,
        params.lanKeyBase64,
      )
      .catch(() => null);
  },

  async fulfillRemoteRangeRequest(requestId: string, base64Data: string): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.fulfillRemoteRangeRequest !== 'function') return false;
    return mod.fulfillRemoteRangeRequest(requestId, base64Data).catch(() => false);
  },

  async failRemoteRangeRequest(requestId: string, errorMsg: string): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.failRemoteRangeRequest !== 'function') return false;
    return mod.failRemoteRangeRequest(requestId, errorMsg).catch(() => false);
  },

  subscribeRemoteRangeRequests(
    listener: (ev: {
      proxyId: string;
      streamId: string;
      requestId: string;
      offset: number;
      length: number;
    }) => void,
  ): () => void {
    const mod = getNativeModule();
    if (!mod || typeof mod.addListener !== 'function') return () => {};
    const sub = mod.addListener('onRemoteRangeRequest', (event) => {
      if (!event?.requestId) return;
      listener({
        proxyId: String(event.proxyId ?? ''),
        streamId: String(event.streamId ?? ''),
        requestId: String(event.requestId),
        offset: Number(event.offset ?? 0),
        length: Number(event.length ?? 0),
      });
    });
    return () => {
      try {
        sub.remove();
      } catch {
      }
    };
  },

  async composePhotoStudioImage(params: {
    slots: Array<{ uri: string; rotationDeg: number; zoom: number }>;
    layoutId: string;
    backgroundHex: string;
    frameColorHex: string;
    frameWidth: number;
    cornerRadius: number;
    colorMatrix: readonly number[];
    captionText: string;
    captionColorHex: string;
    outputFileName: string;
    targetTreeUri: string | null;
  }) {
    const mod = getNativeModule();
    if (!mod || typeof mod.composePhotoStudioImage !== 'function') return null;
    return mod.composePhotoStudioImage(params);
  },
};
