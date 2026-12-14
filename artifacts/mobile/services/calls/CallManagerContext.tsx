import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { usePrivateSpace } from '@/context/PrivateSpaceContext';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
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
  buildCallSignalAad,
  computeConnectedElapsedSec,
  createCallUuid,
  parseRtcStatsSummary,
  resolveCallParticipantName,
  type CallAudioRoute,
  type CallNetworkDiagnostics,
  type CallPhase,
} from './callHelpers';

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
  const parsedWrap = JSON.parse(rawCiphertext) as {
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
}

export interface IceReachabilityResult {
  ok: boolean;
  turnConfigured: boolean;
  hostCount: number;
  srflxCount: number;
  relayCount: number;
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
};

const CallManagerContext = createContext<CallManagerContextValue | undefined>(undefined);

export function CallManagerProvider({ children }: { children: React.ReactNode }) {
  const { unlocked, registerActiveCallSession, runWithSystemPermissionPrompt } = usePrivateAccess();
  const {
    identity,
    authorsByDeviceId,
    pairIdentity,
    notificationPrivacyMode,
    refreshCallHistory,
    wrapSignalPayloadForDevices,
  } = usePrivateSpace();
  const { pause: pauseBackgroundMusic } = useMusicPlayer();

  const [callState, setCallState] = useState<ActiveCallUiState>(INITIAL_CALL_STATE);
  const phaseRef = useRef<CallPhase>('idle');
  const callIdRef = useRef<string | null>(null);
  const callKeyRef = useRef<string | null>(null);
  const directionRef = useRef<'outgoing' | 'incoming'>('outgoing');
  const pcRef = useRef<InstanceType<WebRtcRuntime['RTCPeerConnection']> | null>(null);
  const localStreamRef = useRef<InstanceType<WebRtcRuntime['MediaStream']> | null>(null);
  const remoteStreamRef = useRef<InstanceType<WebRtcRuntime['MediaStream']> | null>(null);
  const pendingIceRef = useRef<Array<Record<string, unknown>>>([]);
  const handledSignalIdsRef = useRef(new Set<string>());
  const ignoredCallIdsRef = useRef(new Set<string>());
  const lastSignalCursorRef = useRef<string | null>(null);
  const notifiedCallIdRef = useRef<string | null>(null);
  const activeCallRowRef = useRef<RemoteCallSessionRow | null>(null);
  const ringTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const disconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cleanupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  phaseRef.current = callState.phase;
  callIdRef.current = callState.callId;
  directionRef.current = callState.direction;

  const stopHardwareAndConnection = useCallback(() => {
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
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // Ignore peer close error
      }
      pcRef.current = null;
    }
    pendingIceRef.current = [];
    callKeyRef.current = null;
    void AaruAudioSystem.clearCallAudioRoute();
    void AaruAudioSystem.setAutoEnterCallPip(false, false);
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
      stopHardwareAndConnection();
    };
  }, [stopHardwareAndConnection]);

  // Lock/revoke cleanup
  useEffect(() => {
    if (!unlocked && phaseRef.current !== 'idle') {
      stopHardwareAndConnection();
      setCallState(INITIAL_CALL_STATE);
    }
  }, [stopHardwareAndConnection, unlocked]);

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

  // Measure real WebRTC network diagnostics during connected calls
  useEffect(() => {
    if (callState.phase !== 'connected' || !pcRef.current) return;
    const id = setInterval(() => {
      const pc = pcRef.current;
      if (!pc || typeof pc.getStats !== 'function') return;
      void pc
        .getStats()
        .then((report) => {
          const parsed = parseRtcStatsSummary(report);
          setCallState((prev) => ({ ...prev, diagnostics: parsed }));
        })
        .catch(() => undefined);
    }, 3500);
    return () => clearInterval(id);
  }, [callState.phase]);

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
        if (Number.isFinite(apiLevel) && apiLevel >= 31 && PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT) {
          needed.push(PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT);
        }
        const results = await PermissionsAndroid.requestMultiple(needed);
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

  const finalizeCallUi = useCallback(
    (terminalPhase: 'ended' | 'failed', message?: string | null) => {
      stopHardwareAndConnection();
      setCallState((prev) => ({
        ...prev,
        phase: terminalPhase,
        localStreamUrl: null,
        remoteStreamUrl: null,
        errorMessage: message ?? prev.errorMessage,
      }));
      void refreshCallHistory();
      if (cleanupTimerRef.current) clearTimeout(cleanupTimerRef.current);
      cleanupTimerRef.current = setTimeout(() => {
        setCallState((prev) =>
          prev.phase === 'ended' || prev.phase === 'failed'
            ? { ...INITIAL_CALL_STATE, pipSupported: prev.pipSupported }
            : prev,
        );
      }, terminalPhase === 'failed' ? 3500 : 1800);
    },
    [refreshCallHistory, stopHardwareAndConnection],
  );

  const setupPeerConnection = useCallback(
    (
      webrtc: WebRtcRuntime,
      iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }>,
      callId: string,
      callType: 'voice' | 'video',
    ) => {
      if (!identity) throw new Error('Vault identity unavailable.');
      const pc = new webrtc.RTCPeerConnection({ iceServers });
      pcRef.current = pc;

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
          .then((payloadCiphertext) =>
            sendRemoteCallSignal(identity.vaultId, identity.deviceId, {
              callId,
              signalKind: 'ice',
              payloadCiphertext,
            }),
          )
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
                  remoteStreamRef.current.addTrack(trackEvt.track);
                }
                return remoteStreamRef.current;
              })();
        remoteStreamRef.current = stream;
        setCallState((prev) => ({
          ...prev,
          remoteStreamUrl: stream.toURL(),
        }));
      };

      const handleConnectionProgress = () => {
        const iceState = pc.iceConnectionState;
        const connState = pc.connectionState;
        if (iceState === 'connected' || iceState === 'completed' || connState === 'connected') {
          if (disconnectTimeoutRef.current) {
            clearTimeout(disconnectTimeoutRef.current);
            disconnectTimeoutRef.current = null;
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
          if (!disconnectTimeoutRef.current) {
            disconnectTimeoutRef.current = setTimeout(() => {
              void updateRemoteCallState(identity.vaultId, identity.deviceId, {
                callId,
                status: 'failed',
                endReason: 'network_lost',
                durationUncertain: true,
              }).catch(() => undefined);
              finalizeCallUi('failed', 'Connection lost during call.');
            }, 22_000);
          }
        } else if (iceState === 'failed' || connState === 'failed') {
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
    [finalizeCallUi, identity],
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
        setCallState((prev) => ({
          ...prev,
          phase: 'failed',
          callType,
          errorMessage: perm.error ?? 'Permission denied.',
        }));
        cleanupTimerRef.current = setTimeout(() => setCallState(INITIAL_CALL_STATE), 3000);
        return perm;
      }

      pauseBackgroundMusic();
      const targetRole: 'primary' | 'paired' = identity.role === 'primary' ? 'paired' : 'primary';
      const participantName = resolveCallParticipantName(targetRole, pairIdentity, authorsByDeviceId);
      const callId = createCallUuid();
      const initialRoute: CallAudioRoute = callType === 'video' ? 'speaker' : 'earpiece';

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

      try {
        const [iceConfig, localStream] = await Promise.all([
          fetchCallIceConfig(identity.vaultId, identity.deviceId),
          webrtc.mediaDevices.getUserMedia({
            audio: true,
            video:
              callType === 'video'
                ? { facingMode: 'user', frameRate: 24, width: 640, height: 480 }
                : false,
          }),
        ]);

        const callKeyBase64 = await PrivateVault.generateRandomKeyBase64();
        callKeyRef.current = callKeyBase64;
        localStreamRef.current = localStream;
        await AaruAudioSystem.setCallAudioRoute(initialRoute);

        const pc = setupPeerConnection(webrtc, iceConfig.iceServers, callId, callType);
        for (const track of localStream.getTracks()) {
          pc.addTrack(track, localStream);
        }

        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: callType === 'video',
        });
        await pc.setLocalDescription(offer);

        const offerEnvelopes = await wrapSignalPayloadForDevices(
          utf8ToBase64(JSON.stringify({ sdp: offer.sdp, type: offer.type, callKeyBase64 })),
          buildCallSignalAad(identity.vaultId, callId, 'offer'),
        );
        const offerCiphertext = JSON.stringify({
          v: 2,
          senderDeviceId: identity.deviceId,
          envelopes: offerEnvelopes,
        });

        await initiateRemoteCall(identity.vaultId, identity.deviceId, {
          callId,
          callType,
          offerCiphertext,
        });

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

    const webrtc = tryLoadWebRtc();
    if (!webrtc) {
      finalizeCallUi('failed', 'Native WebRTC is unavailable in this build.');
      return;
    }

    const callType = incomingRow.call_type === 'video' ? 'video' : 'voice';
    const perm = await requestRuntimeCallPermissions(callType);
    if (!perm.ok) {
      await answerRemoteCall(identity.vaultId, identity.deviceId, {
        callId: incomingRow.id,
        decision: 'reject',
      }).catch(() => undefined);
      finalizeCallUi('failed', perm.error ?? 'Required permission was denied.');
      return;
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
      const [iceConfig, signalBatch, localStream] = await Promise.all([
        fetchCallIceConfig(identity.vaultId, identity.deviceId),
        listRemoteCallSignals(identity.vaultId, identity.deviceId, {
          callId: incomingRow.id,
        }),
        webrtc.mediaDevices.getUserMedia({
          audio: true,
          video:
            callType === 'video'
              ? { facingMode: 'user', frameRate: 24, width: 640, height: 480 }
              : false,
        }),
      ]);

      const offerSignal = signalBatch.signals.find((s) => s.signal_kind === 'offer');
      if (!offerSignal) {
        throw new Error('Encrypted call offer signal has already expired.');
      }

      for (const s of signalBatch.signals) {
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
      await AaruAudioSystem.setCallAudioRoute(initialRoute);

      const pc = setupPeerConnection(webrtc, iceConfig.iceServers, incomingRow.id, callType);
      for (const track of localStream.getTracks()) {
        pc.addTrack(track, localStream);
      }

      await pc.setRemoteDescription(new webrtc.RTCSessionDescription({ sdp: offerJson.sdp, type: offerJson.type } as never));

      for (const s of signalBatch.signals) {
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

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      const answerEnvelopes = await wrapSignalPayloadForDevices(
        utf8ToBase64(JSON.stringify({ sdp: answer.sdp, type: answer.type })),
        buildCallSignalAad(identity.vaultId, incomingRow.id, 'answer'),
      );
      const answerCiphertext = JSON.stringify({
        v: 2,
        senderDeviceId: identity.deviceId,
        envelopes: answerEnvelopes,
      });

      await answerRemoteCall(identity.vaultId, identity.deviceId, {
        callId: incomingRow.id,
        decision: 'accept',
        answerCiphertext,
      });

      setCallState((prev) => ({
        ...prev,
        phase: 'connecting',
        localStreamUrl: localStream.toURL(),
        turnConfigured: iceConfig.turnConfigured,
        iceStatusNote: iceConfig.note,
      }));
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not connect incoming call.';
      finalizeCallUi('failed', msg);
    }
  }, [
    finalizeCallUi,
    identity,
    pauseBackgroundMusic,
    requestRuntimeCallPermissions,
    setupPeerConnection,
    unlocked,
  ]);

  const declineIncomingCall = useCallback(async () => {
    const incomingRow = activeCallRowRef.current;
    if (!identity || !incomingRow) {
      finalizeCallUi('ended');
      return;
    }
    ignoredCallIdsRef.current.add(incomingRow.id);
    await answerRemoteCall(identity.vaultId, identity.deviceId, {
      callId: incomingRow.id,
      decision: 'reject',
    }).catch(() => undefined);
    activeCallRowRef.current = null;
    finalizeCallUi('ended', 'Call declined');
  }, [finalizeCallUi, identity]);

  const endActiveCall = useCallback(
    async (reason = 'hangup') => {
      const callId = callIdRef.current;
      const phase = phaseRef.current;
      const dir = directionRef.current;
      const activeCallKey = callKeyRef.current;
      if (identity && callId) {
        try {
          const payloadCiphertext = activeCallKey
            ? await PrivateVault.encryptTextWithKey(
                JSON.stringify({ reason }),
                activeCallKey,
                buildCallSignalAad(identity.vaultId, callId, 'hangup'),
              )
            : '';
          if (payloadCiphertext) {
            await sendRemoteCallSignal(identity.vaultId, identity.deviceId, {
              callId,
              signalKind: 'hangup',
              payloadCiphertext,
            }).catch(() => undefined);
          }
        } catch {
          // Ignore hangup cipher errors
        }
        if (phase === 'outgoing_ringing' && dir === 'outgoing') {
          await answerRemoteCall(identity.vaultId, identity.deviceId, {
            callId,
            decision: 'cancel',
          }).catch(() => undefined);
        } else {
          await updateRemoteCallState(identity.vaultId, identity.deviceId, {
            callId,
            status: 'ended',
            endReason: reason,
          }).catch(() => undefined);
        }
      }
      activeCallRowRef.current = null;
      finalizeCallUi('ended');
    },
    [finalizeCallUi, identity],
  );

  // Unified incoming & active call signaling loop
  useEffect(() => {
    if (!unlocked || !identity || identity.role === 'pending') return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const pollOnce = async () => {
      if (cancelled) return;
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

              if (sig.signal_kind === 'hangup') {
                activeCallRowRef.current = null;
                finalizeCallUi('ended', 'Partner ended the call.');
                return;
              }
              if (sig.signal_kind === 'answer' && !pcRef.current.remoteDescription) {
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
              !ignoredCallIdsRef.current.has(c.id),
          );
          if (incoming) {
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

            if (AppState.currentState !== 'active' && notifiedCallIdRef.current !== incoming.id) {
              notifiedCallIdRef.current = incoming.id;
              const body =
                notificationPrivacyMode === 'generic'
                  ? 'Private Sanctuary'
                  : `${callerName} · ${incoming.call_type === 'video' ? 'Video Call' : 'Voice Call'}`;
              void Notifications.scheduleNotificationAsync({
                content: {
                  title: 'Incoming private call',
                  body,
                  sound: 'default',
                },
                trigger: null,
              }).catch(() => undefined);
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
        if (!cancelled) {
          const fast = phaseRef.current !== 'idle';
          timer = setTimeout(() => void pollOnce(), fast ? 1100 : 3800);
        }
      }
    };

    void pollOnce();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [
    authorsByDeviceId,
    finalizeCallUi,
    flushPendingRemoteIce,
    identity,
    notificationPrivacyMode,
    pairIdentity,
    unlocked,
  ]);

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
      let hostCount = 0;
      let srflxCount = 0;
      let relayCount = 0;
      const pc = new webrtc.RTCPeerConnection({ iceServers: cfg.iceServers });
      try {
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (!done) {
              done = true;
              resolve();
            }
          };
          const timer = setTimeout(finish, 3400);
          pc.onicecandidate = (evt: unknown) => {
            const candStr = (evt as { candidate?: { candidate?: string } | null })?.candidate?.candidate;
            if (!candStr) {
              clearTimeout(timer);
              finish();
              return;
            }
            if (candStr.includes(' typ relay')) relayCount += 1;
            else if (candStr.includes(' typ srflx')) srflxCount += 1;
            else if (candStr.includes(' typ host')) hostCount += 1;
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
          pc.close();
        } catch {
        }
      }
      return {
        ok: srflxCount > 0 || relayCount > 0 || hostCount > 0,
        turnConfigured: cfg.turnConfigured,
        hostCount,
        srflxCount,
        relayCount,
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
