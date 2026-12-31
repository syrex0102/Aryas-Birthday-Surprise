import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, PermissionsAndroid, Platform, Vibration } from 'react-native';
import Constants from 'expo-constants';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import * as Notifications from 'expo-notifications';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { usePrivateSpace } from '@/context/PrivateSpaceContext';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';
import { getDeviceMemoryInfo } from '@/modules/adaptive-performance/src';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import { confirmPermissionAccess } from '@/services/permissions/premiumPermissionPrompt';
import { PrivateVault } from '@/modules/private-vault/src';
import { base64ToUtf8, utf8ToBase64 } from '@/services/sync/privateSpaceModel';
import {
  answerRemoteCall,
  fetchCallIceConfig,
  initiateRemoteCall,
  listRemoteCallSignals,
  sendRemoteCallSignal,
  updateRemoteCallState,
  type RemoteCallSessionRow,
} from '@/modules/private-vault/VaultSyncService';
import {
  INCOMING_CALL_VIBRATION_PATTERN,
  buildCallEndedSignalPayload,
  buildCallSignalAad,
  buildRtcConfiguration,
  buildVideoCaptureConstraints,
  classifyIceCandidateString,
  computeConnectedElapsedSec,
  createCallUuid,
  isTurnCredentialExpiringSoon,
  orderPreferredVideoCodecs,
  parseCallEndedSignalPayload,
  parseRtcStatsSummary,
  resolveCallParticipantName,
  selectAdaptiveCallMediaProfile,
  shouldAttemptIceRestart,
  shouldIgnoreClosedCall,
  shouldPostJsIncomingCallNotification,
  shouldRingForCallPhase,
  summarizeIceCandidates,
  type CallAudioRoute,
  type CallMediaProfile,
  type CallNetworkDiagnostics,
  type CallPhase,
  type IceServerEntry,
  type ParsedIceCandidateInfo,
} from './callHelpers';
import {
  resolveRingtonePreviewSource,
  resolveSelectedRingtoneTarget,
  toNativeRingtoneRef,
  useCallRingtonePrefs,
} from './ringtoneStore';
import { normalizeVideoFilterPrefs, type VideoFilterPrefs } from './videoFilterModel';

type WebRtcRuntime = typeof import('react-native-webrtc');

function tryLoadWebRtc(): WebRtcRuntime | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-webrtc') as WebRtcRuntime;
  } catch {
    return null;
  }
}

async function openCallSignalEnvelope<T>(
  rawCiphertext: string,
  myDeviceId: string,
  aad: string,
): Promise<T> {
  let jsonStr = rawCiphertext.trim();
  if (!jsonStr.startsWith('{')) {
    try {
      const decoded = base64ToUtf8(jsonStr);
      if (decoded.trim().startsWith('{')) {
        jsonStr = decoded.trim();
      }
    } catch {
      // Let JSON.parse throw descriptive error below
    }
  }
  const parsedWrap = JSON.parse(jsonStr) as {
    v?: number;
    senderDeviceId?: string;
    envelopes?: Array<{ recipientDeviceId: string; ciphertextType: number; ciphertext: string }>;
  };
  if (parsedWrap.v !== 2 || !parsedWrap.senderDeviceId || !Array.isArray(parsedWrap.envelopes)) {
    throw new Error('Unsupported or non-Signal call envelope.');
  }
  const myEnv = parsedWrap.envelopes.find(
    (e) => e.recipientDeviceId.toLowerCase() === myDeviceId.toLowerCase(),
  );
  if (!myEnv) {
    throw new Error('This device is not authorized to decrypt this call signal.');
  }
  const plainB64 = await PrivateVault.decryptSignalEnvelope(
    parsedWrap.senderDeviceId,
    myEnv.ciphertextType,
    myEnv.ciphertext,
    aad,
  );
  return JSON.parse(base64ToUtf8(plainB64)) as T;
}

export interface ActiveCallUiState {
  phase: CallPhase;
  callId: string | null;
  callType: 'voice' | 'video';
  direction: 'outgoing' | 'incoming';
  participantName: string;
  participantRole: 'primary' | 'paired';
  connectedAtIso: string | null;
  connectedDurationSec: number;
  micMuted: boolean;
  cameraEnabled: boolean;
  isFrontCamera: boolean;
  audioRoute: CallAudioRoute;
  localStreamUrl: string | null;
  remoteStreamUrl: string | null;
  turnConfigured: boolean;
  iceStatusNote: string | null;
  diagnostics: CallNetworkDiagnostics;
  errorMessage: string | null;
  rejoinCandidate: RemoteCallSessionRow | null;
  pipSupported: boolean;
  isInPipMode: boolean;
  /** Beauty/filter prefs mirrored from the partner phone over the call data channel. */
  remoteFilterPrefs: VideoFilterPrefs | null;
}

function getConfiguredExtraStunUrls(): unknown {
  const extra = Constants.expoConfig?.extra as Record<string, unknown> | undefined;
  return extra?.extraStunUrls;
}

async function applyAdaptiveSenderBitrate(
  pc: InstanceType<WebRtcRuntime['RTCPeerConnection']>,
  profile: CallMediaProfile,
) {
  if (typeof pc.getSenders !== 'function') return;
  try {
    const senders = pc.getSenders();
    for (const sender of senders) {
      const kind = sender.track?.kind;
      if (kind !== 'video' && kind !== 'audio') continue;
      const params = sender.getParameters();
      if (!params || !Array.isArray(params.encodings) || params.encodings.length === 0) continue;
      if (kind === 'video') {
        (params as { degradationPreference?: string }).degradationPreference =
          profile.degradationPreference;
      }
      for (const enc of params.encodings) {
        enc.maxBitrate = kind === 'video' ? profile.maxVideoBitrateBps : profile.maxAudioBitrateBps;
        if (kind === 'video') {
          enc.maxFramerate = profile.frameRate;
        }
      }
      await sender.setParameters(params).catch(() => undefined);
    }
  } catch {
    // Some Android OEM encoders reject dynamic RTCRtpSender caps
  }
}

function preferHardwareVideoCodecs(
  webrtc: WebRtcRuntime,
  pc: InstanceType<WebRtcRuntime['RTCPeerConnection']>,
) {
  try {
    const senderCls = webrtc.RTCRtpSender as unknown as {
      getCapabilities?: (kind: 'video' | 'audio') => { codecs?: Array<{ mimeType?: string }> } | null;
    };
    const capabilities = senderCls?.getCapabilities?.('video');
    const codecs = capabilities?.codecs;
    if (!codecs || codecs.length === 0 || typeof pc.getTransceivers !== 'function') return;
    const preferred = orderPreferredVideoCodecs(codecs);
    for (const transceiver of pc.getTransceivers()) {
      const kind = transceiver?.sender?.track?.kind ?? transceiver?.receiver?.track?.kind;
      if (kind === 'video' && typeof transceiver.setCodecPreferences === 'function') {
        transceiver.setCodecPreferences(preferred as never);
      }
    }
  } catch {
    // Codec preference selection is optional; keep default SDP codecs if unsupported
  }
}

export interface IceReachabilityResult {
  ok: boolean;
  turnConfigured: boolean;
  hostCount: number;
  srflxCount: number;
  relayCount: number;
  relayProtocols?: string[];
  latencyMs: number;
  note: string;
}

interface CallManagerContextValue {
  callState: ActiveCallUiState;
  startCall: (callType: 'voice' | 'video') => Promise<{ ok: boolean; error?: string }>;
  acceptIncomingCall: () => Promise<void>;
  declineIncomingCall: () => Promise<void>;
  endActiveCall: (reason?: string) => Promise<void>;
  toggleMuteMic: () => void;
  toggleCameraEnabled: () => void;
  flipCamera: () => void;
  cycleAudioRoute: () => Promise<void>;
  dismissEndedBanner: () => void;
  dismissRejoinCandidate: (endRemoteSession?: boolean) => Promise<void>;
  enterPipMode: () => Promise<boolean>;
  testIceReachability: () => Promise<IceReachabilityResult>;
  sendFilterPrefs: (prefs: VideoFilterPrefs) => void;
}

const EMPTY_DIAGNOSTICS: CallNetworkDiagnostics = {
  available: false,
  bitrateKbps: null,
  jitterMs: null,
  packetLossPct: null,
  roundTripMs: null,
};

const INITIAL_CALL_STATE: ActiveCallUiState = {
  phase: 'idle',
  callId: null,
  callType: 'voice',
  direction: 'outgoing',
  participantName: 'Partner',
  participantRole: 'paired',
  connectedAtIso: null,
  connectedDurationSec: 0,
  micMuted: false,
  cameraEnabled: true,
  isFrontCamera: true,
  audioRoute: 'earpiece',
  localStreamUrl: null,
  remoteStreamUrl: null,
  turnConfigured: false,
  iceStatusNote: null,
  diagnostics: EMPTY_DIAGNOSTICS,
  errorMessage: null,
  rejoinCandidate: null,
  pipSupported: false,
  isInPipMode: false,
  remoteFilterPrefs: null,
};

const CallManagerContext = createContext<CallManagerContextValue | undefined>(undefined);

export function CallManagerProvider({ children }: { children: React.ReactNode }) {
  const { unlocked, ready: vaultReady, registerActiveCallSession, runWithSystemPermissionPrompt, unlockForActiveCall } =
    usePrivateAccess();
  const {
    identity,
    authorsByDeviceId,
    pairIdentity,
    notificationPrivacyMode,
    refreshCallHistory,
    wrapSignalPayloadForDevices,
    registerCallSignalListener,
    registerCallEndedListener,
    broadcastInstantCallEnded,
  } = usePrivateSpace();
  const { pause: pauseBackgroundMusic } = useMusicPlayer();
  const callRingtonePrefs = useCallRingtonePrefs();

  const [callState, setCallState] = useState<ActiveCallUiState>(INITIAL_CALL_STATE);
  const phaseRef = useRef<CallPhase>('idle');
  const callIdRef = useRef<string | null>(null);
  const callTypeRef = useRef<'voice' | 'video'>('voice');
  const callKeyRef = useRef<string | null>(null);
  const directionRef = useRef<'outgoing' | 'incoming'>('outgoing');
  const pcRef = useRef<InstanceType<WebRtcRuntime['RTCPeerConnection']> | null>(null);
  const localStreamRef = useRef<InstanceType<WebRtcRuntime['MediaStream']> | null>(null);
  const remoteStreamRef = useRef<InstanceType<WebRtcRuntime['MediaStream']> | null>(null);
  const pendingIceRef = useRef<Array<Record<string, unknown>>>([]);
  const remoteCallReadyRef = useRef(false);
  const queuedLocalIceRef = useRef<Array<{ callId: string; payloadCiphertext: string }>>([]);
  const handledSignalIdsRef = useRef(new Set<string>());
  const ignoredCallIdsRef = useRef(new Set<string>());
  const closedCallIdsRef = useRef(new Set<string>());
  const lastSignalCursorRef = useRef<string | null>(null);
  const notifiedCallIdRef = useRef<string | null>(null);
  const pendingCallActionRef = useRef<{
    action: 'answer' | 'decline' | 'open';
    callId: string;
  } | null>(null);
  const callActionBusyRef = useRef(false);
  const incomingActionTokenRef = useRef(0);
  const outgoingActionTokenRef = useRef(0);
  const lastIceServersRef = useRef<IceServerEntry[]>([]);
  const callUnlockRequestedRef = useRef(false);
  const activeCallRowRef = useRef<RemoteCallSessionRow | null>(null);
  const ringTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const disconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cleanupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const detachedCloseTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const turnConfiguredRef = useRef(false);
  const turnExpiresAtRef = useRef<string | null>(null);
  const iceRestartAttemptsRef = useRef(0);
  const lastIceRestartAtRef = useRef(0);
  const iceRestartInFlightRef = useRef(false);
  const relayThrottledAppliedRef = useRef(false);
  const cameraPausedByBackgroundRef = useRef(false);
  const dataChannelRef = useRef<{
    readyState?: string;
    send?: (data: string) => void;
    close?: () => void;
    onopen?: (() => void) | null;
    onmessage?: ((event: { data?: unknown }) => void) | null;
  } | null>(null);
  const localFilterPrefsRef = useRef<VideoFilterPrefs | null>(null);
  const deviceRamMbRef = useRef<number | null>(null);
  const mediaProfileRef = useRef<CallMediaProfile>(
    selectAdaptiveCallMediaProfile({ totalRamMb: 4096 }),
  );

  phaseRef.current = callState.phase;
  callIdRef.current = callState.callId;
  callTypeRef.current = callState.callType;
  directionRef.current = callState.direction;
  const audioRouteRef = useRef<CallAudioRoute>(callState.audioRoute);
  audioRouteRef.current = callState.audioRoute;
  const isInPipRef = useRef<boolean>(callState.isInPipMode);
  isInPipRef.current = callState.isInPipMode;

  const stopHardwareAndConnection = useCallback((options?: { deferChannelCloseMs?: number }) => {
    const deferMs = options?.deferChannelCloseMs ?? 0;
    if (ringTimeoutRef.current) {
      clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
    if (disconnectTimeoutRef.current) {
      clearTimeout(disconnectTimeoutRef.current);
      disconnectTimeoutRef.current = null;
    }
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      }
      try {
        localStreamRef.current.release();
      } catch {
        // Ignore stream release errors
      }
      localStreamRef.current = null;
    }
    if (remoteStreamRef.current) {
      for (const track of remoteStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore remote track stop errors
        }
      }
      try {
        remoteStreamRef.current.release();
      } catch {
        // Ignore remote stream release errors
      }
      remoteStreamRef.current = null;
    }
    const dc = dataChannelRef.current;
    dataChannelRef.current = null;
    if (dc) {
      dc.onopen = null;
      dc.onmessage = null;
    }
    const pc = pcRef.current;
    pcRef.current = null;
    if (pc) {
      pc.onicecandidate = null;
      pc.onicecandidateerror = null;
      pc.oniceconnectionstatechange = null;
      pc.onconnectionstatechange = null;
      pc.ontrack = null;
      pc.ondatachannel = null;
    }
    const closeTransport = () => {
      if (dc) {
        try {
          dc.close?.();
        } catch {
          // Ignore data channel close error
        }
      }
      if (pc) {
        try {
          pc.close();
        } catch {
          // Ignore peer close error
        }
      }
    };
    if (deferMs > 0 && (dc || pc)) {
      const t = setTimeout(() => {
        detachedCloseTimersRef.current = detachedCloseTimersRef.current.filter((id) => id !== t);
        closeTransport();
      }, deferMs);
      detachedCloseTimersRef.current.push(t);
    } else {
      closeTransport();
    }
    pendingIceRef.current = [];
    remoteCallReadyRef.current = false;
    queuedLocalIceRef.current = [];
    callKeyRef.current = null;
    turnConfiguredRef.current = false;
    turnExpiresAtRef.current = null;
    iceRestartAttemptsRef.current = 0;
    lastIceRestartAtRef.current = 0;
    iceRestartInFlightRef.current = false;
    relayThrottledAppliedRef.current = false;
    cameraPausedByBackgroundRef.current = false;
    void AaruAudioSystem.clearCallAudioRoute();
    void AaruAudioSystem.setAutoEnterCallPip(false, false);
    void AaruAudioSystem.stopOngoingCallService();
    registerActiveCallSession(null);
  }, [registerActiveCallSession]);

  // Query Android OS PiP support and observe OS PiP mode transitions
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let mounted = true;
    void AaruAudioSystem.isPipSupported().then((supported) => {
      if (mounted) {
        setCallState((prev) => (prev.pipSupported === supported ? prev : { ...prev, pipSupported: supported }));
      }
    });
    const unsub = AaruAudioSystem.subscribePipMode((isInPip) => {
      if (mounted) {
        setCallState((prev) => (prev.isInPipMode === isInPip ? prev : { ...prev, isInPipMode: isInPip }));
      }
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  // Sync Android auto-enter PiP cleanly only while call media is live
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const shouldAutoPip =
      unlocked &&
      (callState.phase === 'connecting' ||
        callState.phase === 'connected' ||
        callState.phase === 'reconnecting');
    void AaruAudioSystem.setAutoEnterCallPip(shouldAutoPip, callState.callType === 'video');
  }, [callState.callType, callState.phase, unlocked]);

  // Keep Android OngoingCallService + periodic 15m wake-lock renewal running across multi-hour
  // voice/video calls, and safely pause background video capture on Android while preserving audio.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const isLive =
      unlocked &&
      Boolean(callState.callId) &&
      (callState.phase === 'connecting' ||
        callState.phase === 'connected' ||
        callState.phase === 'reconnecting');
    if (!isLive || !callState.callId) {
      cameraPausedByBackgroundRef.current = false;
      void AaruAudioSystem.stopOngoingCallService();
      return;
    }

    const activeCallId = callState.callId;
    const syncService = (isForeground: boolean) => {
      const includeCam =
        callState.callType === 'video' &&
        callState.cameraEnabled &&
        (isForeground || callState.isInPipMode);
      void AaruAudioSystem.startOngoingCallService(callState.callType, activeCallId, includeCam);
    };

    syncService(AppState.currentState === 'active');
    const renewTimer = setInterval(() => {
      syncService(AppState.currentState === 'active');
    }, 15 * 60 * 1000);

    let backgroundPauseTimer: ReturnType<typeof setTimeout> | null = null;
    const appSub = AppState.addEventListener('change', (nextState) => {
      if (backgroundPauseTimer) {
        clearTimeout(backgroundPauseTimer);
        backgroundPauseTimer = null;
      }
      if (nextState !== 'active') {
        // Defer pausing local video briefly so Android PiP transition (onPipModeChanged) wins cleanly.
        backgroundPauseTimer = setTimeout(() => {
          backgroundPauseTimer = null;
          if (AppState.currentState === 'active') return;
          if (callTypeRef.current === 'video' && !isInPipRef.current && localStreamRef.current) {
            for (const track of localStreamRef.current.getVideoTracks()) {
              if (track.enabled) {
                cameraPausedByBackgroundRef.current = true;
                track.enabled = false;
              }
            }
          }
          syncService(false);
        }, 160);
      } else {
        if (cameraPausedByBackgroundRef.current && localStreamRef.current) {
          cameraPausedByBackgroundRef.current = false;
          for (const track of localStreamRef.current.getVideoTracks()) {
            track.enabled = Boolean(callState.cameraEnabled);
          }
        }
        syncService(true);
      }
    });

    return () => {
      if (backgroundPauseTimer) clearTimeout(backgroundPauseTimer);
      clearInterval(renewTimer);
      appSub.remove();
    };
  }, [
    callState.callId,
    callState.callType,
    callState.cameraEnabled,
    callState.isInPipMode,
    callState.phase,
    unlocked,
  ]);

  // Real incoming ring. On Android, the native bridge plays a looping chime,
  // looping vibration, and a full-screen incoming-call notification that can
  // show over the lock screen. Other platforms use the JS ringtone + vibration.
  // Every path stops as soon as the call is accepted, declined, cancelled,
  // times out, ends, or the app closes.
  useEffect(() => {
    if (!shouldRingForCallPhase(callState.phase)) return;
    let cancelled = false;
    let jsVibrating = false;
    let ringPlayer: AudioPlayer | null = null;
    const vibrationEnabled = callRingtonePrefs.vibrationEnabled;
    const ringtoneTarget = resolveSelectedRingtoneTarget(callRingtonePrefs);

    const startJsFallback = () => {
      if (vibrationEnabled) {
        try {
          Vibration.vibrate(INCOMING_CALL_VIBRATION_PATTERN, true);
          jsVibrating = true;
        } catch {
          // Vibration is optional on devices without a vibrator.
        }
      }
      try {
        ringPlayer = createAudioPlayer(resolveRingtonePreviewSource(ringtoneTarget));
        ringPlayer.loop = true;
        ringPlayer.play();
      } catch {
        ringPlayer = null;
      }
    };

    if (Platform.OS === 'android' && AaruAudioSystem.hasNativeIncomingCallRing()) {
      void AaruAudioSystem.startIncomingCallRing(
        // Privacy: the native notification / lock-screen screen never shows
        // the caller's real name. The in-app screen shows it instead.
        'Private call',
        callState.callType,
        callState.callId ?? '',
        toNativeRingtoneRef(ringtoneTarget),
        vibrationEnabled,
      )
        .then((started) => {
          if (cancelled) {
            if (started) void AaruAudioSystem.stopIncomingCallRing().catch(() => undefined);
            return;
          }
          if (!started) startJsFallback();
        })
        .catch(() => {
          if (!cancelled) startJsFallback();
        });
    } else {
      startJsFallback();
    }

    return () => {
      cancelled = true;
      if (Platform.OS === 'android') {
        // Always stop the native ring; safe no-op when it never started.
        void AaruAudioSystem.stopIncomingCallRing().catch(() => undefined);
      }
      if (jsVibrating) {
        try {
          Vibration.cancel();
        } catch {
          // Ignore vibration cancel errors.
        }
      }
      if (ringPlayer) {
        try {
          ringPlayer.pause();
          ringPlayer.remove();
        } catch {
          // Ignore ring player cleanup errors.
        }
      }
    };
  }, [
    callRingtonePrefs,
    callState.callId,
    callState.callType,
    callState.phase,
  ]);

  // Synchronize call-aware biometric exemption strictly with active verified call lifecycle
  useEffect(() => {
    const activePhase =
      callState.phase === 'outgoing_ringing' ||
      callState.phase === 'incoming_ringing' ||
      callState.phase === 'connecting' ||
      callState.phase === 'connected' ||
      callState.phase === 'reconnecting';

    if (unlocked && activePhase && identity && callState.callId) {
      registerActiveCallSession({
        callId: callState.callId,
        vaultId: identity.vaultId,
        deviceId: identity.deviceId,
        callType: callState.callType,
        status:
          callState.phase === 'connected' || callState.phase === 'reconnecting'
            ? 'connected'
            : callState.phase === 'connecting'
              ? 'connecting'
              : 'ringing',
        activatedAtMs: Date.now(),
      });
    } else {
      registerActiveCallSession(null);
    }
  }, [
    callState.callId,
    callState.callType,
    callState.phase,
    identity,
    registerActiveCallSession,
    unlocked,
  ]);

  // Unmount cleanup
  useEffect(() => {
    return () => {
      if (cleanupTimerRef.current) clearTimeout(cleanupTimerRef.current);
      for (const t of detachedCloseTimersRef.current) clearTimeout(t);
      detachedCloseTimersRef.current = [];
      stopHardwareAndConnection();
    };
  }, [stopHardwareAndConnection]);

  // Lock/revoke cleanup
  useEffect(() => {
    if (!unlocked && phaseRef.current !== 'idle') {
      const staleId = callIdRef.current;
      if (staleId) {
        broadcastInstantCallEnded({ callId: staleId, reason: 'vault_locked' });
      }
      outgoingActionTokenRef.current += 1;
      stopHardwareAndConnection();
      setCallState(INITIAL_CALL_STATE);
    }
  }, [broadcastInstantCallEnded, stopHardwareAndConnection, unlocked]);

  // Tick real connected talk time strictly from server/connection start timestamp
  useEffect(() => {
    if (callState.phase !== 'connected' && callState.phase !== 'reconnecting') return;
    if (!callState.connectedAtIso) return;
    const tick = () => {
      const sec = computeConnectedElapsedSec(callState.connectedAtIso);
      setCallState((prev) =>
        prev.connectedDurationSec === sec ? prev : { ...prev, connectedDurationSec: sec },
      );
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [callState.connectedAtIso, callState.phase]);

  // Measure real WebRTC network diagnostics, relay bitrate adaptation, and TURN credential refresh during connected calls
  useEffect(() => {
    if (callState.phase !== 'connected' && callState.phase !== 'reconnecting') return;
    if (!pcRef.current) return;
    const intervalMs = mediaProfileRef.current.statsIntervalMs;
    const id = setInterval(() => {
      const pc = pcRef.current;
      if (!pc || typeof pc.getStats !== 'function') return;
      void pc
        .getStats()
        .then((report) => {
          const parsed = parseRtcStatsSummary(report);
          setCallState((prev) => ({ ...prev, diagnostics: parsed }));
          if (parsed.pathType === 'turn_relay' && !relayThrottledAppliedRef.current) {
            relayThrottledAppliedRef.current = true;
            const relayProfile = selectAdaptiveCallMediaProfile({
              totalRamMb: deviceRamMbRef.current,
              usingRelay: true,
            });
            mediaProfileRef.current = relayProfile;
            void applyAdaptiveSenderBitrate(pc, relayProfile);
          }
        })
        .catch(() => undefined);

      if (
        turnConfiguredRef.current &&
        identity &&
        isTurnCredentialExpiringSoon(turnExpiresAtRef.current)
      ) {
        void fetchCallIceConfig(identity.vaultId, identity.deviceId)
          .then((refreshed) => {
            turnExpiresAtRef.current = refreshed.expiresAtIso ?? null;
            if (pcRef.current && typeof pcRef.current.setConfiguration === 'function') {
              pcRef.current.setConfiguration(
                buildRtcConfiguration(refreshed.iceServers, {
                  extraStunUrls: getConfiguredExtraStunUrls(),
                }),
              );
            }
          })
          .catch(() => undefined);
      }
    }, intervalMs);
    return () => clearInterval(id);
  }, [callState.phase, identity]);

  const requestRuntimeCallPermissions = useCallback(
    async (callType: 'voice' | 'video'): Promise<{ ok: boolean; error?: string }> => {
      if (Platform.OS !== 'android') return { ok: true };
      return await runWithSystemPermissionPrompt(async () => {
        const needed: (typeof PermissionsAndroid.PERMISSIONS)[keyof typeof PermissionsAndroid.PERMISSIONS][] = [
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        ];
        if (callType === 'video') {
          needed.push(PermissionsAndroid.PERMISSIONS.CAMERA);
        }
        const apiLevel = typeof Platform.Version === 'number' ? Platform.Version : Number(Platform.Version);
        if (Number.isFinite(apiLevel) && apiLevel >= 31) {
          if (PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT) {
            needed.push(PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT);
          }
          if (PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN) {
            needed.push(PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN);
          }
        }
        // Fast path: skip the Android prompt round-trip when every needed
        // permission is already granted, so calls start immediately.
        const missing: typeof needed = [];
        for (const permission of needed) {
          const granted = await PermissionsAndroid.check(permission).catch(() => false);
          if (!granted) missing.push(permission);
        }
        const results: Record<string, string> = {};
        if (missing.length > 0) {
          const accepted = await confirmPermissionAccess('calls');
          if (!accepted) {
            return {
              ok: false,
              error: 'Microphone permission is required for private calls.',
            };
          }
          Object.assign(results, await PermissionsAndroid.requestMultiple(missing));
        } else {
          for (const permission of needed) {
            results[permission] = PermissionsAndroid.RESULTS.GRANTED;
          }
        }
        if (results[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] !== PermissionsAndroid.RESULTS.GRANTED) {
          return {
            ok: false,
            error: 'Microphone permission is required for private calls.',
          };
        }
        if (
          callType === 'video' &&
          results[PermissionsAndroid.PERMISSIONS.CAMERA] !== PermissionsAndroid.RESULTS.GRANTED
        ) {
          return {
            ok: false,
            error: 'Camera permission is required to place or answer video calls.',
          };
        }
        return { ok: true };
      });
    },
    [runWithSystemPermissionPrompt],
  );

  const cleanupCall = useCallback(
    (
      terminalPhase: 'ended' | 'failed',
      message?: string | null,
      expectedCallId?: string | null,
      transportOpts?: { deferChannelCloseMs?: number },
    ) => {
      const targetCallId = expectedCallId ?? callIdRef.current;
      // Ignore late termination events belonging to a different or already-dismissed call
      if (expectedCallId && callIdRef.current && expectedCallId !== callIdRef.current) {
        return;
      }
      if (targetCallId && closedCallIdsRef.current.has(targetCallId) && phaseRef.current === 'idle') {
        return;
      }
      if (targetCallId) {
        closedCallIdsRef.current.add(targetCallId);
        ignoredCallIdsRef.current.add(targetCallId);
      }

      incomingActionTokenRef.current += 1;
      outgoingActionTokenRef.current += 1;
      callActionBusyRef.current = false;
      pendingCallActionRef.current = null;
      activeCallRowRef.current = null;

      if (Platform.OS === 'android') {
        void AaruAudioSystem.stopIncomingCallRing().catch(() => undefined);
      }

      if (cleanupTimerRef.current) {
        clearTimeout(cleanupTimerRef.current);
        cleanupTimerRef.current = null;
      }

      stopHardwareAndConnection(transportOpts);

      if (terminalPhase === 'ended') {
        // Transition out of call UI immediately without artificial multi-second delays.
        setCallState((prev) => ({ ...INITIAL_CALL_STATE, pipSupported: prev.pipSupported }));
      } else {
        setCallState((prev) => ({
          ...prev,
          phase: 'failed',
          localStreamUrl: null,
          remoteStreamUrl: null,
          errorMessage: message ?? prev.errorMessage,
        }));
        cleanupTimerRef.current = setTimeout(() => {
          setCallState((prev) =>
            prev.phase === 'failed' || prev.phase === 'ended'
              ? { ...INITIAL_CALL_STATE, pipSupported: prev.pipSupported }
              : prev,
          );
        }, 3500);
      }

      void refreshCallHistory();
    },
    [refreshCallHistory, stopHardwareAndConnection],
  );

  const finalizeCallUi = useCallback(
    (terminalPhase: 'ended' | 'failed', message?: string | null) => {
      cleanupCall(terminalPhase, message);
    },
    [cleanupCall],
  );

  const attemptIceRestart = useCallback(
    async (webrtc: WebRtcRuntime, reason: string) => {
      const pc = pcRef.current;
      const callId = callIdRef.current;
      if (!pc || !identity || !callId || iceRestartInFlightRef.current) return;

      const decision = shouldAttemptIceRestart({
        phase: phaseRef.current,
        attemptCount: iceRestartAttemptsRef.current,
        lastRestartAtMs: lastIceRestartAtRef.current,
        turnConfigured: turnConfiguredRef.current,
        isCaller: directionRef.current === 'outgoing',
      });
      if (!decision.allow) return;

      iceRestartInFlightRef.current = true;
      iceRestartAttemptsRef.current += 1;
      lastIceRestartAtRef.current = Date.now();
      setCallState((prev) => ({
        ...prev,
        phase:
          prev.phase === 'idle' || prev.phase === 'ended' || prev.phase === 'failed'
            ? prev.phase
            : 'reconnecting',
        iceStatusNote: reason,
      }));

      try {
        let nextServers: IceServerEntry[] | null = null;
        if (decision.preferRelayFallback || isTurnCredentialExpiringSoon(turnExpiresAtRef.current)) {
          const refreshed = await fetchCallIceConfig(identity.vaultId, identity.deviceId).catch(() => null);
          if (refreshed) {
            nextServers = refreshed.iceServers;
            lastIceServersRef.current = refreshed.iceServers;
            turnConfiguredRef.current = refreshed.turnConfigured;
            turnExpiresAtRef.current = refreshed.expiresAtIso ?? null;
          }
        }
        if (nextServers || decision.preferRelayFallback) {
          const effectiveServers = nextServers ?? lastIceServersRef.current;
          const cfg = buildRtcConfiguration(effectiveServers, {
            extraStunUrls: getConfiguredExtraStunUrls(),
            forceRelay: decision.preferRelayFallback && effectiveServers.length > 0,
          });
          if (typeof pc.setConfiguration === 'function') {
            pc.setConfiguration(cfg);
          }
        }
        if (typeof pc.restartIce === 'function') {
          pc.restartIce();
        }
        if (decision.sendOffer && pc.signalingState === 'stable') {
          const restartOffer = await pc.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: callTypeRef.current === 'video',
            iceRestart: true,
          });
          await pc.setLocalDescription(restartOffer);
          const envelopes = await wrapSignalPayloadForDevices(
            utf8ToBase64(JSON.stringify({ sdp: restartOffer.sdp, type: restartOffer.type, iceRestart: true })),
            buildCallSignalAad(identity.vaultId, callId, 'renegotiate'),
            undefined,
            { tolerateMissingPartner: true },
          );
          await sendRemoteCallSignal(identity.vaultId, identity.deviceId, {
            callId,
            signalKind: 'renegotiate',
            payloadCiphertext: utf8ToBase64(
              JSON.stringify({ v: 2, senderDeviceId: identity.deviceId, envelopes }),
            ),
          });
        }
      } catch {
        // Watchdog timer handles persistent unrecoverable failure cleanly
      } finally {
        iceRestartInFlightRef.current = false;
      }
    },
    [identity, wrapSignalPayloadForDevices],
  );

  // Observe Android Wi-Fi <-> Cellular network transitions during live calls and trigger ICE recovery
  useEffect(() => {
    if (Platform.OS !== 'android' || !unlocked) return;
    if (
      callState.phase !== 'connecting' &&
      callState.phase !== 'connected' &&
      callState.phase !== 'reconnecting'
    ) {
      return;
    }
    const webrtc = tryLoadWebRtc();
    if (!webrtc) return;
    return AaruAudioSystem.subscribeNetworkRouteChanges((event) => {
      if (!event.changed) return;
      if (event.transport === 'none') {
        setCallState((prev) =>
          prev.phase === 'connected' || prev.phase === 'connecting'
            ? {
                ...prev,
                phase: 'reconnecting',
                iceStatusNote: 'Network connection interrupted, waiting to reconnect...',
              }
            : prev,
        );
        return;
      }
      if (event.validated) {
        void attemptIceRestart(
          webrtc,
          `Network switched to ${event.transport}, re-establishing encrypted call path...`,
        );
      }
    });
  }, [attemptIceRestart, callState.phase, unlocked]);

  const attachCallDataChannel = useCallback(
    (channel: NonNullable<typeof dataChannelRef.current>) => {
      dataChannelRef.current = channel;
      const sendLatest = () => {
        try {
          if (channel.readyState === 'open' && localFilterPrefsRef.current && channel.send) {
            channel.send(
              JSON.stringify({ type: 'video_filter', prefs: localFilterPrefsRef.current }),
            );
          }
        } catch {
          // Channel may close mid-call
        }
      };
      channel.onopen = sendLatest;
      channel.onmessage = (event: { data?: unknown }) => {
        try {
          const endedSignal = parseCallEndedSignalPayload(event?.data);
          if (endedSignal) {
            if (shouldIgnoreClosedCall(endedSignal.callId, closedCallIdsRef.current)) return;
            if (!callIdRef.current || endedSignal.callId === callIdRef.current) {
              cleanupCall('ended', 'Partner ended the call.', endedSignal.callId);
            }
            return;
          }
          const msg = JSON.parse(String(event?.data ?? '')) as {
            type?: string;
            prefs?: unknown;
          };
          if (msg?.type === 'video_filter' && msg.prefs) {
            const remotePrefs = normalizeVideoFilterPrefs(msg.prefs);
            setCallState((prev) => ({ ...prev, remoteFilterPrefs: remotePrefs }));
          }
        } catch {
          // Ignore malformed data channel message
        }
      };
      sendLatest();
    },
    [cleanupCall],
  );

  const setupPeerConnection = useCallback(
    (
      webrtc: WebRtcRuntime,
      iceServers: IceServerEntry[],
      callId: string,
      callType: 'voice' | 'video',
    ) => {
      if (!identity) throw new Error('Vault identity unavailable.');
      const rtcConfig = buildRtcConfiguration(iceServers, {
        extraStunUrls: getConfiguredExtraStunUrls(),
      });
      const pc = new webrtc.RTCPeerConnection(rtcConfig as never);
      pcRef.current = pc;

      // Mirror live filter choices to the partner phone over an in-call data channel.
      pc.ondatachannel = (event: unknown) => {
        const ch = (event as { channel?: NonNullable<typeof dataChannelRef.current> } | null)?.channel;
        if (ch) attachCallDataChannel(ch);
      };

      pc.onicecandidateerror = (evt: unknown) => {
        const errEvt = evt as { errorCode?: number; errorText?: string } | null;
        if (errEvt?.errorCode === 401 || errEvt?.errorCode === 438) {
          setCallState((prev) => ({
            ...prev,
            iceStatusNote: 'TURN authentication rejected, attempting credential refresh.',
          }));
        }
      };

      pc.onicecandidate = (event: unknown) => {
        const cand = (event as unknown as { candidate?: { candidate: string; sdpMid?: string | null; sdpMLineIndex?: number | null } | null }).candidate;
        const activeCallKey = callKeyRef.current;
        if (!cand || !identity || !activeCallKey) return;
        const candJson = JSON.stringify({
          candidate: cand.candidate,
          sdpMid: cand.sdpMid,
          sdpMLineIndex: cand.sdpMLineIndex,
        });
        void PrivateVault.encryptTextWithKey(candJson, activeCallKey, buildCallSignalAad(identity.vaultId, callId, 'ice'))
          .then((payloadCiphertext) => {
            if (!remoteCallReadyRef.current && directionRef.current === 'outgoing') {
              queuedLocalIceRef.current.push({ callId, payloadCiphertext });
              return null;
            }
            return sendRemoteCallSignal(identity.vaultId, identity.deviceId, {
              callId,
              signalKind: 'ice',
              payloadCiphertext,
            });
          })
          .catch(() => undefined);
      };

      pc.ontrack = (event: unknown) => {
        const trackEvt = event as unknown as {
          streams?: Array<InstanceType<WebRtcRuntime['MediaStream']>>;
          track?: InstanceType<WebRtcRuntime['MediaStreamTrack']>;
        };
        const stream =
          trackEvt.streams && trackEvt.streams[0]
            ? trackEvt.streams[0]
            : (() => {
                if (!remoteStreamRef.current) {
                  remoteStreamRef.current = new webrtc.MediaStream();
                }
                if (trackEvt.track) {
                  const exists = remoteStreamRef.current
                    .getTracks()
                    .some((t) => t.id === trackEvt.track?.id);
                  if (!exists) {
                    remoteStreamRef.current.addTrack(trackEvt.track);
                  }
                }
                return remoteStreamRef.current;
              })();
        remoteStreamRef.current = stream;
        const url = stream.toURL();
        setCallState((prev) => (prev.remoteStreamUrl === url ? prev : { ...prev, remoteStreamUrl: url }));
      };

      const handleConnectionProgress = () => {
        const iceState = pc.iceConnectionState;
        const connState = pc.connectionState;
        if (iceState === 'connected' || iceState === 'completed' || connState === 'connected') {
          if (disconnectTimeoutRef.current) {
            clearTimeout(disconnectTimeoutRef.current);
            disconnectTimeoutRef.current = null;
          }
          iceRestartAttemptsRef.current = 0;
          if (Platform.OS === 'android') {
            void AaruAudioSystem.setCallAudioRoute(audioRouteRef.current).catch(() => undefined);
          }
          if (phaseRef.current !== 'connected') {
            void updateRemoteCallState(identity.vaultId, identity.deviceId, {
              callId,
              status: 'connected',
            })
              .then(({ call }) => {
                const connectedIso = call.connected_at ?? new Date().toISOString();
                setCallState((prev) => ({
                  ...prev,
                  phase: 'connected',
                  connectedAtIso: prev.connectedAtIso ?? connectedIso,
                  errorMessage: null,
                }));
              })
              .catch(() => {
                setCallState((prev) => ({
                  ...prev,
                  phase: 'connected',
                  connectedAtIso: prev.connectedAtIso ?? new Date().toISOString(),
                }));
              });
          } else {
            setCallState((prev) => ({ ...prev, phase: 'connected', errorMessage: null }));
          }
        } else if (iceState === 'disconnected') {
          setCallState((prev) =>
            prev.phase === 'connected' ? { ...prev, phase: 'reconnecting' } : prev,
          );
          void attemptIceRestart(webrtc, 'Connection interrupted, attempting automatic ICE recovery...');
          if (!disconnectTimeoutRef.current) {
            disconnectTimeoutRef.current = setTimeout(() => {
              if (callIdRef.current !== callId || phaseRef.current === 'idle') return;
              void updateRemoteCallState(identity.vaultId, identity.deviceId, {
                callId,
                status: 'failed',
                endReason: 'network_lost',
                durationUncertain: true,
              }).catch(() => undefined);
              finalizeCallUi('failed', 'Connection lost during call.');
            }, 25_000);
          }
        } else if (iceState === 'failed' || connState === 'failed') {
          if (iceRestartAttemptsRef.current < 2) {
            void attemptIceRestart(
              webrtc,
              turnConfiguredRef.current
                ? 'Direct path failed, switching to TURN relay...'
                : 'Connection failed, retrying STUN negotiation...',
            );
            if (!disconnectTimeoutRef.current) {
              disconnectTimeoutRef.current = setTimeout(() => {
                if (callIdRef.current !== callId || phaseRef.current === 'idle') return;
                if (phaseRef.current !== 'connected') {
                  void updateRemoteCallState(identity.vaultId, identity.deviceId, {
                    callId,
                    status: 'failed',
                    endReason: 'ice_failed',
                    durationUncertain: false,
                  }).catch(() => undefined);
                  finalizeCallUi(
                    'failed',
                    callType === 'video'
                      ? 'Could not establish encrypted video connection (TURN relay may be needed on strict networks).'
                      : 'Could not establish encrypted audio connection across current network.',
                  );
                }
              }, 14_000);
            }
            return;
          }
          void updateRemoteCallState(identity.vaultId, identity.deviceId, {
            callId,
            status: 'failed',
            endReason: 'ice_failed',
            durationUncertain: phaseRef.current === 'connected',
          }).catch(() => undefined);
          finalizeCallUi(
            'failed',
            callType === 'video'
              ? 'Could not establish direct encrypted video connection (TURN relay may be needed on strict networks).'
              : 'Could not establish encrypted audio connection across current network.',
          );
        }
      };

      pc.oniceconnectionstatechange = handleConnectionProgress;
      pc.onconnectionstatechange = handleConnectionProgress;
      return pc;
    },
    [attachCallDataChannel, attemptIceRestart, finalizeCallUi, identity],
  );

  const flushPendingRemoteIce = useCallback(
    async (webrtc: WebRtcRuntime) => {
      const pc = pcRef.current;
      if (!pc || !pc.remoteDescription) return;
      while (pendingIceRef.current.length > 0) {
        const next = pendingIceRef.current.shift();
        if (!next) continue;
        try {
          await pc.addIceCandidate(new webrtc.RTCIceCandidate(next as never));
        } catch {
          // Ignore malformed/outdated ICE candidate
        }
      }
    },
    [],
  );

  const startCall = useCallback(
    async (callType: 'voice' | 'video'): Promise<{ ok: boolean; error?: string }> => {
      if (!unlocked || !identity || identity.role === 'pending') {
        return { ok: false, error: 'Unlock vault identity before calling.' };
      }
      if (phaseRef.current !== 'idle') {
        return { ok: false, error: 'Another call is already active.' };
      }

      const webrtc = tryLoadWebRtc();
      if (!webrtc) {
        return {
          ok: false,
          error: 'WebRTC native module is unavailable in this runtime. Build the Android APK to place calls.',
        };
      }

      const perm = await requestRuntimeCallPermissions(callType);
      if (!perm.ok) {
        if (cleanupTimerRef.current) clearTimeout(cleanupTimerRef.current);
        setCallState((prev) => ({
          ...prev,
          phase: 'failed',
          callType,
          errorMessage: perm.error ?? 'Permission denied.',
        }));
        cleanupTimerRef.current = setTimeout(() => {
          setCallState((prev) =>
            prev.phase === 'failed' || prev.phase === 'ended'
              ? { ...INITIAL_CALL_STATE, pipSupported: prev.pipSupported }
              : prev,
          );
        }, 3000);
        return perm;
      }

      if (cleanupTimerRef.current) {
        clearTimeout(cleanupTimerRef.current);
        cleanupTimerRef.current = null;
      }
      activeCallRowRef.current = null;
      pauseBackgroundMusic();
      const targetRole: 'primary' | 'paired' = identity.role === 'primary' ? 'paired' : 'primary';
      const participantName = resolveCallParticipantName(targetRole, pairIdentity, authorsByDeviceId);
      const callId = createCallUuid();
      const initialRoute: CallAudioRoute = callType === 'video' ? 'speaker' : 'earpiece';
      const callToken = ++outgoingActionTokenRef.current;

      handledSignalIdsRef.current.clear();
      pendingIceRef.current = [];
      lastSignalCursorRef.current = null;

      setCallState({
        ...INITIAL_CALL_STATE,
        phase: 'initiating',
        callId,
        callType,
        direction: 'outgoing',
        participantName,
        participantRole: targetRole,
        audioRoute: initialRoute,
        cameraEnabled: callType === 'video',
      });

      const releaseCancelledOutgoingStream = (stream: InstanceType<WebRtcRuntime['MediaStream']> | null) => {
        if (!stream) return;
        for (const t of stream.getTracks()) {
          try {
            t.stop();
          } catch {
            // Ignore
          }
        }
        try {
          stream.release();
        } catch {
          // Ignore
        }
      };

      try {
        // Start TURN/ICE config fetch, native memory read, and ephemeral call key
        // creation together so the offer reaches the partner as fast as possible.
        const [memInfo, iceConfig, callKeyBase64] = await Promise.all([
          getDeviceMemoryInfo(),
          fetchCallIceConfig(identity.vaultId, identity.deviceId),
          PrivateVault.generateRandomKeyBase64(),
        ]);
        if (outgoingActionTokenRef.current !== callToken || (phaseRef.current as string) !== 'initiating') {
          return { ok: false, error: 'Call cancelled.' };
        }
        deviceRamMbRef.current = memInfo.deviceMemoryMb;
        const adaptiveProfile = selectAdaptiveCallMediaProfile({
          totalRamMb: memInfo.deviceMemoryMb,
          thermalStatus: memInfo.thermalStatus,
        });
        mediaProfileRef.current = adaptiveProfile;

        const localStream = await webrtc.mediaDevices.getUserMedia({
          audio: true,
          video:
            callType === 'video'
              ? (buildVideoCaptureConstraints(adaptiveProfile) as never)
              : false,
        });

        if (outgoingActionTokenRef.current !== callToken || (phaseRef.current as string) !== 'initiating') {
          releaseCancelledOutgoingStream(localStream);
          return { ok: false, error: 'Call cancelled.' };
        }

        lastIceServersRef.current = iceConfig.iceServers;
        turnConfiguredRef.current = iceConfig.turnConfigured;
        turnExpiresAtRef.current = iceConfig.expiresAtIso ?? null;

        callKeyRef.current = callKeyBase64;
        localStreamRef.current = localStream;
        await AaruAudioSystem.setCallAudioRoute(initialRoute).catch(() => undefined);

        if (outgoingActionTokenRef.current !== callToken || (phaseRef.current as string) !== 'initiating') {
          stopHardwareAndConnection();
          return { ok: false, error: 'Call cancelled.' };
        }

        const pc = setupPeerConnection(webrtc, iceConfig.iceServers, callId, callType);
        for (const track of localStream.getTracks()) {
          pc.addTrack(track, localStream);
        }
        if (callType === 'video') {
          preferHardwareVideoCodecs(webrtc, pc);
        }
        try {
          const controlChannel = pc.createDataChannel('arya-call-control', { ordered: true });
          attachCallDataChannel(controlChannel as unknown as NonNullable<typeof dataChannelRef.current>);
        } catch {
          // Data channel is optional; calls still connect without it
        }

        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: callType === 'video',
        });
        if (outgoingActionTokenRef.current !== callToken || !pcRef.current) {
          stopHardwareAndConnection();
          return { ok: false, error: 'Call cancelled.' };
        }
        await pc.setLocalDescription(offer);

        const offerEnvelopes = await wrapSignalPayloadForDevices(
          utf8ToBase64(JSON.stringify({ sdp: offer.sdp, type: offer.type, callKeyBase64 })),
          buildCallSignalAad(identity.vaultId, callId, 'offer'),
          undefined,
          { tolerateMissingPartner: true },
        );
        if (outgoingActionTokenRef.current !== callToken || !pcRef.current) {
          stopHardwareAndConnection();
          return { ok: false, error: 'Call cancelled.' };
        }
        const offerCiphertext = utf8ToBase64(
          JSON.stringify({
            v: 2,
            senderDeviceId: identity.deviceId,
            envelopes: offerEnvelopes,
          }),
        );

        await initiateRemoteCall(identity.vaultId, identity.deviceId, {
          callId,
          callType,
          offerCiphertext,
          callerName: resolveCallParticipantName(
            identity.role === 'primary' ? 'primary' : 'paired',
            pairIdentity,
            authorsByDeviceId,
            identity.deviceId,
          ),
        });
        remoteCallReadyRef.current = true;
        // Apply the adaptive bitrate cap after the ring is already on its way.
        void applyAdaptiveSenderBitrate(pc, adaptiveProfile).catch(() => undefined);
        if (queuedLocalIceRef.current.length > 0) {
          const buffered = queuedLocalIceRef.current.splice(0, queuedLocalIceRef.current.length);
          for (const item of buffered) {
            if (item.callId === callId) {
              void sendRemoteCallSignal(identity.vaultId, identity.deviceId, {
                callId,
                signalKind: 'ice',
                payloadCiphertext: item.payloadCiphertext,
              }).catch(() => undefined);
            }
          }
        }

        setCallState((prev) => ({
          ...prev,
          phase: 'outgoing_ringing',
          localStreamUrl: localStream.toURL(),
          turnConfigured: iceConfig.turnConfigured,
          iceStatusNote: iceConfig.note,
        }));

        if (ringTimeoutRef.current) clearTimeout(ringTimeoutRef.current);
        ringTimeoutRef.current = setTimeout(() => {
          if (phaseRef.current === 'outgoing_ringing' && callIdRef.current === callId) {
            void answerRemoteCall(identity.vaultId, identity.deviceId, {
              callId,
              decision: 'missed',
            }).catch(() => undefined);
            finalizeCallUi('ended', 'No answer (missed call).');
          }
        }, 65_000);

        return { ok: true };
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Call could not be initiated.';
        finalizeCallUi('failed', msg);
        return { ok: false, error: msg };
      }
    },
    [
      attachCallDataChannel,
      authorsByDeviceId,
      finalizeCallUi,
      identity,
      pairIdentity,
      pauseBackgroundMusic,
      requestRuntimeCallPermissions,
      setupPeerConnection,
      unlocked,
      wrapSignalPayloadForDevices,
    ],
  );

  const acceptIncomingCall = useCallback(async () => {
    const incomingRow = activeCallRowRef.current;
    if (!unlocked || !identity || !incomingRow || phaseRef.current !== 'incoming_ringing') return;
    if (callActionBusyRef.current) return;
    callActionBusyRef.current = true;
    const actionToken = ++incomingActionTokenRef.current;
    pendingCallActionRef.current = null;
    // Stop the ring immediately so accepting feels instant.
    if (Platform.OS === 'android') {
      void AaruAudioSystem.stopIncomingCallRing().catch(() => undefined);
    }
    const abortAccept = () => {
      if (incomingActionTokenRef.current === actionToken) {
        callActionBusyRef.current = false;
      }
    };

    const webrtc = tryLoadWebRtc();
    if (!webrtc) {
      abortAccept();
      finalizeCallUi('failed', 'Native WebRTC is unavailable in this build.');
      return;
    }

    const callType = incomingRow.call_type === 'video' ? 'video' : 'voice';
    const perm = await requestRuntimeCallPermissions(callType);
    if (incomingActionTokenRef.current !== actionToken) return;
    if (!perm.ok) {
      abortAccept();
      await answerRemoteCall(identity.vaultId, identity.deviceId, {
        callId: incomingRow.id,
        decision: 'reject',
      }).catch(() => undefined);
      finalizeCallUi('failed', perm.error ?? 'Required permission was denied.');
      return;
    }

    if (cleanupTimerRef.current) {
      clearTimeout(cleanupTimerRef.current);
      cleanupTimerRef.current = null;
    }
    pauseBackgroundMusic();
    const initialRoute: CallAudioRoute = callType === 'video' ? 'speaker' : 'earpiece';
    setCallState((prev) => ({
      ...prev,
      phase: 'connecting',
      audioRoute: initialRoute,
      cameraEnabled: callType === 'video',
    }));

    try {
      const memInfo = await getDeviceMemoryInfo();
      deviceRamMbRef.current = memInfo.deviceMemoryMb;
      const adaptiveProfile = selectAdaptiveCallMediaProfile({
        totalRamMb: memInfo.deviceMemoryMb,
        thermalStatus: memInfo.thermalStatus,
      });
      mediaProfileRef.current = adaptiveProfile;

      const [iceConfig, signalBatch, localStream] = await Promise.all([
        fetchCallIceConfig(identity.vaultId, identity.deviceId),
        listRemoteCallSignals(identity.vaultId, identity.deviceId, {
          callId: incomingRow.id,
        }),
        webrtc.mediaDevices.getUserMedia({
          audio: true,
          video:
            callType === 'video'
              ? (buildVideoCaptureConstraints(adaptiveProfile) as never)
              : false,
        }),
      ]);

      // The call was declined or ended while media was starting: abort cleanly.
      if (incomingActionTokenRef.current !== actionToken) {
        for (const track of localStream.getTracks()) {
          try {
            track.stop();
          } catch {
            // Ignore stop errors
          }
        }
        try {
          localStream.release();
        } catch {
          // Ignore release errors
        }
        abortAccept();
        return;
      }

      lastIceServersRef.current = iceConfig.iceServers;
      turnConfiguredRef.current = iceConfig.turnConfigured;
      turnExpiresAtRef.current = iceConfig.expiresAtIso ?? null;

      let activeSignals = signalBatch.signals;
      let offerSignal = activeSignals.find((s) => s.signal_kind === 'offer');
      if (!offerSignal) {
        await new Promise((resolve) => setTimeout(resolve, 350));
        if (incomingActionTokenRef.current !== actionToken) {
          for (const track of localStream.getTracks()) {
            try { track.stop(); } catch { /* Ignore */ }
          }
          abortAccept();
          return;
        }
        const retryBatch = await listRemoteCallSignals(identity.vaultId, identity.deviceId, {
          callId: incomingRow.id,
        }).catch(() => null);
        if (retryBatch) {
          activeSignals = retryBatch.signals;
          offerSignal = activeSignals.find((s) => s.signal_kind === 'offer');
        }
      }
      if (!offerSignal) {
        throw new Error('Encrypted call offer signal has already expired.');
      }

      for (const s of activeSignals) {
        handledSignalIdsRef.current.add(s.id);
        lastSignalCursorRef.current = s.created_at;
      }

      const offerJson = await openCallSignalEnvelope<{
        sdp: string;
        type: string;
        callKeyBase64: string;
      }>(
        offerSignal.payload_ciphertext,
        identity.deviceId,
        buildCallSignalAad(identity.vaultId, incomingRow.id, 'offer'),
      );
      if (!offerJson.callKeyBase64) {
        throw new Error('Missing ephemeral call encryption key.');
      }
      callKeyRef.current = offerJson.callKeyBase64;

      localStreamRef.current = localStream;
      await AaruAudioSystem.setCallAudioRoute(initialRoute).catch(() => undefined);

      remoteCallReadyRef.current = true;
      const pc = setupPeerConnection(webrtc, iceConfig.iceServers, incomingRow.id, callType);
      for (const track of localStream.getTracks()) {
        pc.addTrack(track, localStream);
      }
      if (callType === 'video') {
        preferHardwareVideoCodecs(webrtc, pc);
      }

      await pc.setRemoteDescription(new webrtc.RTCSessionDescription({ sdp: offerJson.sdp, type: offerJson.type } as never));

      for (const s of activeSignals) {
        if (s.signal_kind !== 'ice') continue;
        try {
          const icePlain = await PrivateVault.decryptTextWithKey(
            s.payload_ciphertext,
            offerJson.callKeyBase64,
            buildCallSignalAad(identity.vaultId, incomingRow.id, 'ice'),
          );
          await pc.addIceCandidate(new webrtc.RTCIceCandidate(JSON.parse(icePlain) as never));
        } catch {
          // Ignore individual candidate decryption/add issues
        }
      }
      // Drain any ICE candidates that arrived via the polling loop while answering.
      await flushPendingRemoteIce(webrtc);

      if (incomingActionTokenRef.current !== actionToken || !pcRef.current) {
        abortAccept();
        return;
      }

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      if (incomingActionTokenRef.current !== actionToken || !pcRef.current) {
        abortAccept();
        return;
      }

      const answerEnvelopes = await wrapSignalPayloadForDevices(
        utf8ToBase64(JSON.stringify({ sdp: answer.sdp, type: answer.type })),
        buildCallSignalAad(identity.vaultId, incomingRow.id, 'answer'),
        undefined,
        {
          onlyDeviceIds: incomingRow.caller_device_id ? [incomingRow.caller_device_id] : undefined,
          tolerateMissingPartner: true,
        },
      );
      const answerCiphertext = utf8ToBase64(
        JSON.stringify({
          v: 2,
          senderDeviceId: identity.deviceId,
          envelopes: answerEnvelopes,
        }),
      );

      await answerRemoteCall(identity.vaultId, identity.deviceId, {
        callId: incomingRow.id,
        decision: 'accept',
        answerCiphertext,
      });
      // Apply the adaptive bitrate cap after the answer is already sent.
      void applyAdaptiveSenderBitrate(pc, adaptiveProfile).catch(() => undefined);

      setCallState((prev) => ({
        ...prev,
        phase: 'connecting',
        localStreamUrl: localStream.toURL(),
        turnConfigured: iceConfig.turnConfigured,
        iceStatusNote: iceConfig.note,
      }));
      abortAccept();
    } catch (error) {
      abortAccept();
      const msg = error instanceof Error ? error.message : 'Could not connect incoming call.';
      finalizeCallUi('failed', msg);
    }
  }, [
    finalizeCallUi,
    flushPendingRemoteIce,
    identity,
    pauseBackgroundMusic,
    requestRuntimeCallPermissions,
    setupPeerConnection,
    unlocked,
    wrapSignalPayloadForDevices,
  ]);

  const declineIncomingCall = useCallback(async () => {
    const incomingRow = activeCallRowRef.current;
    const incomingId = incomingRow?.id ?? callIdRef.current;
    if (!incomingId) {
      cleanupCall('ended');
      return;
    }
    // Broadcast instant decline & close UI immediately so neither phone waits on Edge Functions.
    broadcastInstantCallEnded({ callId: incomingId, reason: 'reject' });
    cleanupCall('ended', 'Call declined', incomingId);
    if (identity) {
      void answerRemoteCall(identity.vaultId, identity.deviceId, {
        callId: incomingId,
        decision: 'reject',
      }).catch(() => undefined);
    }
  }, [broadcastInstantCallEnded, cleanupCall, identity]);

  const endActiveCall = useCallback(
    async (reason = 'hangup') => {
      const callId = callIdRef.current;
      const phase = phaseRef.current;
      const dir = directionRef.current;
      const activeCallKey = callKeyRef.current;
      const currentIdentity = identity;

      if (!callId || phase === 'idle' || shouldIgnoreClosedCall(callId, closedCallIdsRef.current)) {
        cleanupCall('ended');
        return;
      }

      const hangupReason = phase === 'outgoing_ringing' && dir === 'outgoing' ? 'cancel' : reason;
      const dc = dataChannelRef.current;
      let sentViaDataChannel = false;

      // Path 1: Instant P2P WebRTC DataChannel hangup signal (lowest latency)
      if (dc && dc.readyState === 'open' && dc.send) {
        try {
          dc.send(
            JSON.stringify(
              buildCallEndedSignalPayload({
                callId,
                senderId: currentIdentity?.deviceId ?? '',
                reason: hangupReason,
              }),
            ),
          );
          sentViaDataChannel = true;
        } catch {
          // Channel closing; realtime broadcast still runs in parallel
        }
      }

      // Path 2: Instant Supabase Realtime broadcast (works even while ringing before WebRTC opens)
      broadcastInstantCallEnded({ callId, reason: hangupReason });

      // Dismiss UI and stop local mic/camera hardware immediately (0ms). Keep transport socket open
      // for 120ms if SCTP flush is pending so peer receives DataChannel hangup cleanly.
      cleanupCall('ended', undefined, callId, {
        deferChannelCloseMs: sentViaDataChannel ? 120 : 0,
      });

      // Path 3: Background server persistence & encrypted signal fallback (non-blocking)
      if (currentIdentity) {
        void (async () => {
          try {
            const payloadCiphertext = activeCallKey
              ? await PrivateVault.encryptTextWithKey(
                  JSON.stringify({ reason: hangupReason }),
                  activeCallKey,
                  buildCallSignalAad(currentIdentity.vaultId, callId, 'hangup'),
                )
              : '';
            if (payloadCiphertext) {
              await sendRemoteCallSignal(currentIdentity.vaultId, currentIdentity.deviceId, {
                callId,
                signalKind: 'hangup',
                payloadCiphertext,
              }).catch(() => undefined);
            }
          } catch {
            // Ignore hangup cipher errors
          }
          if (hangupReason === 'cancel') {
            await answerRemoteCall(currentIdentity.vaultId, currentIdentity.deviceId, {
              callId,
              decision: 'cancel',
            }).catch(() => undefined);
          } else {
            await updateRemoteCallState(currentIdentity.vaultId, currentIdentity.deviceId, {
              callId,
              status: 'ended',
              endReason: hangupReason,
            }).catch(() => undefined);
          }
        })();
      }
    },
    [broadcastInstantCallEnded, cleanupCall, identity],
  );

  // Sudden tab/window unload hangup safety net (Web) so peer never waits on ICE timeout
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const handleUnloadHangup = () => {
      const activeId = callIdRef.current;
      const activePhase = phaseRef.current;
      if (!activeId || activePhase === 'idle' || activePhase === 'ended' || activePhase === 'failed') {
        return;
      }
      void endActiveCall('page_unload');
    };
    window.addEventListener('pagehide', handleUnloadHangup);
    window.addEventListener('beforeunload', handleUnloadHangup);
    return () => {
      window.removeEventListener('pagehide', handleUnloadHangup);
      window.removeEventListener('beforeunload', handleUnloadHangup);
    };
  }, [endActiveCall]);

  // Immediate peer-initiated hangup dismissal from Supabase Realtime broadcast
  useEffect(() => {
    return registerCallEndedListener((payload) => {
      if (!payload?.callId || shouldIgnoreClosedCall(payload.callId, closedCallIdsRef.current)) {
        return;
      }
      const activeId = callIdRef.current ?? activeCallRowRef.current?.id;
      if (activeId && payload.callId === activeId) {
        cleanupCall(
          'ended',
          payload.reason === 'cancel' ? 'Caller cancelled' : 'Partner ended the call.',
          payload.callId,
        );
      }
    });
  }, [cleanupCall, registerCallEndedListener]);

  // Unified incoming & active call signaling loop + immediate Realtime wakeups
  useEffect(() => {
    if (!unlocked || !identity || identity.role === 'pending') return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let inFlight = false;
    let rerunQueued = false;

    const scheduleNext = () => {
      if (cancelled) return;
      if (timer) clearTimeout(timer);
      const fast = phaseRef.current !== 'idle';
      // Idle fallback poll stays short so an incoming call still rings quickly
      // when the Realtime broadcast wakeup is delayed by the network.
      timer = setTimeout(() => void pollOnce(), fast ? 1100 : 2500);
    };

    const pollOnce = async () => {
      if (cancelled) return;
      if (inFlight) {
        rerunQueued = true;
        return;
      }
      inFlight = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      const activeCallId = callIdRef.current;
      const currentPhase = phaseRef.current;
      try {
        const res = await listRemoteCallSignals(identity.vaultId, identity.deviceId, {
          callId:
            activeCallId && currentPhase !== 'idle' && currentPhase !== 'ended' && currentPhase !== 'failed'
              ? activeCallId
              : undefined,
          since: activeCallId ? (lastSignalCursorRef.current ?? undefined) : undefined,
        });
        if (cancelled) return;

        // 1) Process active call status & encrypted WebRTC signals
        if (activeCallId && res.call) {
          const status = res.call.status;
          if (status === 'rejected' || status === 'cancelled' || status === 'missed' || status === 'ended' || status === 'failed') {
            if (currentPhase !== 'ended' && currentPhase !== 'failed' && currentPhase !== 'idle') {
              activeCallRowRef.current = null;
              const statusNote =
                status === 'rejected'
                  ? 'Call declined'
                  : status === 'missed'
                    ? 'Call timed out'
                    : status === 'cancelled'
                      ? 'Caller cancelled'
                      : status === 'failed'
                        ? 'Call disconnected'
                        : 'Call ended';
              finalizeCallUi(status === 'failed' ? 'failed' : 'ended', statusNote);
              return;
            }
          }

          if (res.call.connected_at && currentPhase === 'connecting') {
            setCallState((prev) => ({
              ...prev,
              phase: 'connected',
              connectedAtIso: prev.connectedAtIso ?? res.call?.connected_at ?? null,
            }));
          }

          const webrtc = tryLoadWebRtc();
          if (webrtc && pcRef.current && res.signals.length > 0) {
            for (const sig of res.signals) {
              if (handledSignalIdsRef.current.has(sig.id)) continue;
              handledSignalIdsRef.current.add(sig.id);
              lastSignalCursorRef.current = sig.created_at;

              if (shouldIgnoreClosedCall(activeCallId, closedCallIdsRef.current)) {
                return;
              }

              if (sig.signal_kind === 'hangup') {
                activeCallRowRef.current = null;
                finalizeCallUi('ended', 'Partner ended the call.');
                return;
              }
              if (sig.signal_kind === 'busy') {
                activeCallRowRef.current = null;
                finalizeCallUi('ended', 'Partner is currently on another call.');
                return;
              }
              if (
                sig.signal_kind === 'answer' &&
                (!pcRef.current.remoteDescription || pcRef.current.signalingState === 'have-local-offer')
              ) {
                try {
                  const ansJson = await openCallSignalEnvelope<{ sdp: string; type: string }>(
                    sig.payload_ciphertext,
                    identity.deviceId,
                    buildCallSignalAad(identity.vaultId, activeCallId, 'answer'),
                  );
                  await pcRef.current.setRemoteDescription(
                    new webrtc.RTCSessionDescription(ansJson as never),
                  );
                  if (ringTimeoutRef.current) {
                    clearTimeout(ringTimeoutRef.current);
                    ringTimeoutRef.current = null;
                  }
                  setCallState((prev) =>
                    prev.phase === 'outgoing_ringing' ? { ...prev, phase: 'connecting' } : prev,
                  );
                  await flushPendingRemoteIce(webrtc);
                } catch {
                  // Ignore tampered or unauthorized remote SDP answer
                }
              } else if (sig.signal_kind === 'renegotiate') {
                try {
                  // Glare guard: caller (impolite) keeps its own local offer when colliding
                  if (
                    pcRef.current.signalingState === 'have-local-offer' &&
                    directionRef.current === 'outgoing'
                  ) {
                    continue;
                  }
                  const renJson = await openCallSignalEnvelope<{ sdp: string; type: string }>(
                    sig.payload_ciphertext,
                    identity.deviceId,
                    buildCallSignalAad(identity.vaultId, activeCallId, 'renegotiate'),
                  );
                  await pcRef.current.setRemoteDescription(
                    new webrtc.RTCSessionDescription({ sdp: renJson.sdp, type: renJson.type } as never),
                  );
                  await flushPendingRemoteIce(webrtc);
                  const renAnswer = await pcRef.current.createAnswer();
                  await pcRef.current.setLocalDescription(renAnswer);
                  const ansEnvelopes = await wrapSignalPayloadForDevices(
                    utf8ToBase64(JSON.stringify({ sdp: renAnswer.sdp, type: renAnswer.type })),
                    buildCallSignalAad(identity.vaultId, activeCallId, 'answer'),
                    undefined,
                    { tolerateMissingPartner: true },
                  );
                  await sendRemoteCallSignal(identity.vaultId, identity.deviceId, {
                    callId: activeCallId,
                    signalKind: 'answer',
                    payloadCiphertext: utf8ToBase64(
                      JSON.stringify({
                        v: 2,
                        senderDeviceId: identity.deviceId,
                        envelopes: ansEnvelopes,
                      }),
                    ),
                  });
                } catch {
                  // Ignore invalid/colliding ICE restart offer
                }
              } else if (sig.signal_kind === 'ice') {
                try {
                  const activeCallKey = callKeyRef.current;
                  if (!activeCallKey) continue;
                  const icePlain = await PrivateVault.decryptTextWithKey(
                    sig.payload_ciphertext,
                    activeCallKey,
                    buildCallSignalAad(identity.vaultId, activeCallId, 'ice'),
                  );
                  const candidate = JSON.parse(icePlain) as Record<string, unknown>;
                  if (pcRef.current.remoteDescription) {
                    await pcRef.current.addIceCandidate(
                      new webrtc.RTCIceCandidate(candidate as never),
                    );
                  } else {
                    pendingIceRef.current.push(candidate);
                  }
                } catch {
                  // Ignore stale/invalid ICE
                }
              }
            }
          }
        }

        // 2) Detect incoming call when idle
        if (currentPhase === 'idle' && res.activeCalls.length > 0) {
          const incoming = res.activeCalls.find(
            (c) =>
              c.status === 'ringing' &&
              c.caller_device_id !== identity.deviceId &&
              !ignoredCallIdsRef.current.has(c.id) &&
              !closedCallIdsRef.current.has(c.id),
          );
          if (incoming) {
            // Pause background music so the ringtone can be heard clearly.
            pauseBackgroundMusic();
            activeCallRowRef.current = incoming;
            const callerName = resolveCallParticipantName(
              incoming.caller_role,
              pairIdentity,
              authorsByDeviceId,
              incoming.caller_device_id,
            );
            handledSignalIdsRef.current.clear();
            lastSignalCursorRef.current = null;
            setCallState({
              ...INITIAL_CALL_STATE,
              phase: 'incoming_ringing',
              callId: incoming.id,
              callType: incoming.call_type === 'video' ? 'video' : 'voice',
              direction: 'incoming',
              participantName: callerName,
              participantRole: incoming.caller_role,
              audioRoute: incoming.call_type === 'video' ? 'speaker' : 'earpiece',
              cameraEnabled: incoming.call_type === 'video',
            });

            if (
              shouldPostJsIncomingCallNotification({
                appActive: AppState.currentState === 'active',
                hasNativeRing: AaruAudioSystem.hasNativeIncomingCallRing(),
              }) &&
              notifiedCallIdRef.current !== incoming.id
            ) {
              notifiedCallIdRef.current = incoming.id;
              const body =
                notificationPrivacyMode === 'generic'
                  ? 'Private Sanctuary'
                  : incoming.call_type === 'video'
                    ? 'Incoming video call · Open the app to answer'
                    : 'Incoming voice call · Open the app to answer';
              void (async () => {
                if (Platform.OS === 'android') {
                  await Notifications.setNotificationChannelAsync('incoming-calls', {
                    name: 'Incoming Calls',
                    importance: Notifications.AndroidImportance.HIGH,
                    sound: 'default',
                    vibrationPattern: INCOMING_CALL_VIBRATION_PATTERN,
                    lightColor: '#FF1493',
                  }).catch(() => undefined);
                }
                await Notifications.scheduleNotificationAsync({
                  content: {
                    title: 'Incoming private call',
                    body,
                    sound: 'default',
                    data: { type: 'incoming_call', callId: incoming.id },
                  },
                  trigger: Platform.OS === 'android' ? { channelId: 'incoming-calls' } : null,
                }).catch(() => undefined);
              })();
            }
          } else {
            const interrupted = res.activeCalls.find(
              (c) =>
                (c.status === 'connecting' || c.status === 'connected') &&
                (c.caller_device_id === identity.deviceId || c.callee_device_id === identity.deviceId) &&
                !ignoredCallIdsRef.current.has(c.id),
            );
            setCallState((prev) => {
              if (interrupted && prev.rejoinCandidate?.id === interrupted.id) return prev;
              if (!interrupted && !prev.rejoinCandidate) return prev;
              return { ...prev, rejoinCandidate: interrupted ?? null };
            });
          }
        }
      } catch {
        // Silent retry next cycle
      } finally {
        inFlight = false;
        if (!cancelled) {
          if (rerunQueued) {
            rerunQueued = false;
            void pollOnce();
          } else {
            scheduleNext();
          }
        }
      }
    };

    const unsubSignal = registerCallSignalListener(() => {
      void pollOnce();
    });
    void pollOnce();
    return () => {
      cancelled = true;
      unsubSignal();
      if (timer) clearTimeout(timer);
    };
  }, [
    authorsByDeviceId,
    finalizeCallUi,
    flushPendingRemoteIce,
    identity,
    notificationPrivacyMode,
    pairIdentity,
    pauseBackgroundMusic,
    registerCallSignalListener,
    unlocked,
    wrapSignalPayloadForDevices,
  ]);

  // Read an Answer/Open action from the native incoming-call notification or
  // full-screen call screen as early as possible. Answer opens the biometric
  // prompt directly (no hidden 7-tap lock) and then connects the call.
  useEffect(() => {
    if (Platform.OS !== 'android' || !AaruAudioSystem.hasNativeIncomingCallRing()) return;
    let cancelled = false;
    const readPendingAction = async () => {
      const pending = await AaruAudioSystem.consumePendingCallAction();
      if (cancelled) return;
      if (
        pending &&
        (pending.action === 'answer' || pending.action === 'open' || pending.action === 'decline')
      ) {
        const previous = pendingCallActionRef.current;
        const keepAnswer = previous?.action === 'answer' && pending.action === 'open';
        pendingCallActionRef.current = {
          action: keepAnswer ? 'answer' : pending.action,
          callId: pending.callId || previous?.callId || '',
        };
      }
      // Retry the direct biometric unlock until the vault is ready and open.
      const current = pendingCallActionRef.current;
      if (current?.action === 'answer') {
        void AaruAudioSystem.stopIncomingCallRing().catch(() => undefined);
      }
      if (
        vaultReady &&
        current &&
        (current.action === 'answer' || current.action === 'open') &&
        !unlocked &&
        !callUnlockRequestedRef.current
      ) {
        callUnlockRequestedRef.current = true;
        void unlockForActiveCall()
          .catch(() => false)
          .finally(() => {
            callUnlockRequestedRef.current = false;
          });
      }
    };
    void readPendingAction();
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') void readPendingAction();
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [unlocked, unlockForActiveCall, vaultReady]);

  // Apply a pending Answer/Decline/Open action once the ringing call is known.
  useEffect(() => {
    if (Platform.OS !== 'android' || !unlocked) return;
    if (callState.phase !== 'incoming_ringing' || !callState.callId) return;
    if (!AaruAudioSystem.hasNativeIncomingCallRing()) return;
    const pending = pendingCallActionRef.current;
    if (!pending) return;
    if (pending.callId && pending.callId !== callState.callId) return;
    pendingCallActionRef.current = null;
    if (pending.action === 'answer') {
      void acceptIncomingCall();
    } else if (pending.action === 'decline') {
      void declineIncomingCall();
    }
    // 'open' only needs the incoming-call screen, which is already showing.
  }, [acceptIncomingCall, callState.callId, callState.phase, declineIncomingCall, unlocked]);

  const toggleMuteMic = useCallback(() => {
    setCallState((prev) => {
      const nextMuted = !prev.micMuted;
      if (localStreamRef.current) {
        for (const t of localStreamRef.current.getAudioTracks()) {
          t.enabled = !nextMuted;
        }
      }
      return { ...prev, micMuted: nextMuted };
    });
  }, []);

  const toggleCameraEnabled = useCallback(() => {
    setCallState((prev) => {
      if (prev.callType !== 'video') return prev;
      const nextEnabled = !prev.cameraEnabled;
      if (localStreamRef.current) {
        for (const t of localStreamRef.current.getVideoTracks()) {
          t.enabled = nextEnabled;
        }
      }
      return { ...prev, cameraEnabled: nextEnabled };
    });
  }, []);

  const flipCamera = useCallback(() => {
    if (!localStreamRef.current) return;
    for (const track of localStreamRef.current.getVideoTracks()) {
      if (typeof track._switchCamera === 'function') {
        track._switchCamera();
      }
    }
    setCallState((prev) => ({ ...prev, isFrontCamera: !prev.isFrontCamera }));
  }, []);

  const cycleAudioRoute = useCallback(async () => {
    const order: CallAudioRoute[] = ['earpiece', 'speaker', 'bluetooth'];
    const current = callState.audioRoute;
    const next = order[(order.indexOf(current) + 1) % order.length];
    const result = await AaruAudioSystem.setCallAudioRoute(next);
    if (result.applied) {
      setCallState((prev) => ({ ...prev, audioRoute: next }));
    } else if (next === 'bluetooth') {
      // Fall back cleanly if no Bluetooth headset is active
      await AaruAudioSystem.setCallAudioRoute('earpiece');
      setCallState((prev) => ({ ...prev, audioRoute: 'earpiece' }));
    }
  }, [callState.audioRoute]);

  const dismissEndedBanner = useCallback(() => {
    if (cleanupTimerRef.current) {
      clearTimeout(cleanupTimerRef.current);
      cleanupTimerRef.current = null;
    }
    setCallState((prev) => ({ ...INITIAL_CALL_STATE, pipSupported: prev.pipSupported }));
  }, []);

  const enterPipMode = useCallback(async () => {
    const canPip =
      callState.phase === 'connecting' ||
      callState.phase === 'connected' ||
      callState.phase === 'reconnecting';
    if (!canPip || !callState.pipSupported) return false;
    const res = await AaruAudioSystem.enterCallPipMode(callState.callType === 'video');
    return res.entered;
  }, [callState.callType, callState.phase, callState.pipSupported]);

  const sendFilterPrefs = useCallback((prefs: VideoFilterPrefs) => {
    const next = normalizeVideoFilterPrefs(prefs);
    localFilterPrefsRef.current = next;
    const ch = dataChannelRef.current;
    try {
      if (ch && ch.readyState === 'open' && ch.send) {
        ch.send(JSON.stringify({ type: 'video_filter', prefs: next }));
      }
    } catch {
      // Channel may not be open yet; it sends the latest value on open
    }
  }, []);

  const testIceReachability = useCallback(async (): Promise<IceReachabilityResult> => {
    if (!unlocked || !identity || identity.role === 'pending') {
      return {
        ok: false,
        turnConfigured: false,
        hostCount: 0,
        srflxCount: 0,
        relayCount: 0,
        latencyMs: 0,
        note: 'Unlock Private Vault on an authorized device first.',
      };
    }
    const started = Date.now();
    try {
      const cfg = await fetchCallIceConfig(identity.vaultId, identity.deviceId);
      const webrtc = tryLoadWebRtc();
      if (!webrtc) {
        return {
          ok: false,
          turnConfigured: cfg.turnConfigured,
          hostCount: 0,
          srflxCount: 0,
          relayCount: 0,
          latencyMs: Date.now() - started,
          note: `${cfg.note} (WebRTC ICE probe requires an installed Android APK build.)`,
        };
      }
      const gathered: ParsedIceCandidateInfo[] = [];
      const rtcConfig = buildRtcConfiguration(cfg.iceServers, {
        extraStunUrls: getConfiguredExtraStunUrls(),
      });
      const pc = new webrtc.RTCPeerConnection(rtcConfig as never);
      try {
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (!done) {
              done = true;
              resolve();
            }
          };
          const timer = setTimeout(finish, 3600);
          pc.onicecandidate = (evt: unknown) => {
            const candStr = (evt as { candidate?: { candidate?: string } | null })?.candidate?.candidate;
            if (!candStr) {
              clearTimeout(timer);
              finish();
              return;
            }
            gathered.push(classifyIceCandidateString(candStr));
          };
          try {
            pc.createDataChannel('ice-probe');
          } catch {
            // Optional channel
          }
          void pc
            .createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: false })
            .then((offer) => pc.setLocalDescription(offer))
            .catch(() => {
              clearTimeout(timer);
              finish();
            });
        });
      } finally {
        try {
          pc.onicecandidate = null;
          pc.close();
        } catch {
        }
      }
      const summary = summarizeIceCandidates(gathered);
      return {
        ok: summary.srflxCount > 0 || summary.relayCount > 0 || summary.hostCount > 0,
        turnConfigured: cfg.turnConfigured,
        hostCount: summary.hostCount,
        srflxCount: summary.srflxCount,
        relayCount: summary.relayCount,
        relayProtocols: summary.relayProtocols,
        latencyMs: Date.now() - started,
        note: cfg.note,
      };
    } catch (err) {
      return {
        ok: false,
        turnConfigured: false,
        hostCount: 0,
        srflxCount: 0,
        relayCount: 0,
        latencyMs: Date.now() - started,
        note: err instanceof Error ? err.message : 'ICE reachability test failed.',
      };
    }
  }, [identity, unlocked]);

  const dismissRejoinCandidate = useCallback(
    async (endRemoteSession = true) => {
      const candidate = callState.rejoinCandidate;
      if (candidate) {
        ignoredCallIdsRef.current.add(candidate.id);
        if (endRemoteSession && identity) {
          await updateRemoteCallState(identity.vaultId, identity.deviceId, {
            callId: candidate.id,
            status: 'ended',
            endReason: 'reload_interrupted',
          }).catch(() => undefined);
        }
      }
      setCallState((prev) => ({ ...prev, rejoinCandidate: null }));
    },
    [callState.rejoinCandidate, identity],
  );

  const value = useMemo<CallManagerContextValue>(
    () => ({
      callState,
      startCall,
      acceptIncomingCall,
      declineIncomingCall,
      endActiveCall,
      toggleMuteMic,
      toggleCameraEnabled,
      flipCamera,
      cycleAudioRoute,
      dismissEndedBanner,
      dismissRejoinCandidate,
      enterPipMode,
      testIceReachability,
      sendFilterPrefs,
    }),
    [
      acceptIncomingCall,
      callState,
      cycleAudioRoute,
      declineIncomingCall,
      dismissEndedBanner,
      dismissRejoinCandidate,
      endActiveCall,
      enterPipMode,
      flipCamera,
      sendFilterPrefs,
      startCall,
      testIceReachability,
      toggleCameraEnabled,
      toggleMuteMic,
    ],
  );

  return <CallManagerContext.Provider value={value}>{children}</CallManagerContext.Provider>;
}

export function useCallManager(): CallManagerContextValue {
  const ctx = useContext(CallManagerContext);
  if (!ctx) {
    throw new Error('useCallManager must be used within CallManagerProvider');
  }
  return ctx;
}
