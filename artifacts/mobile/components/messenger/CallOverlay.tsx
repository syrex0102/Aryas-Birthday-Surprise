import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Modal,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type ViewInstance,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useCallManager } from '@/services/calls/CallManagerContext';
import { formatCallDurationClock, type CallAudioRoute, type CallNetworkDiagnostics, type CallPhase } from '@/services/calls/callHelpers';
import {
  DEFAULT_VIDEO_FILTER_PREFS,
  applyBeautyPreset,
  computeBeautyOverlay,
  isLowPowerDevice,
  useVideoFilterPrefs,
  type BeautyOverlayPlan,
  type BeautyPresetId,
} from '@/services/calls/videoFilterStore';

const OFF_BEAUTY_PLAN = computeBeautyOverlay(DEFAULT_VIDEO_FILTER_PREFS, false);

type RtcViewComponentType = React.ComponentType<{
  streamURL?: string;
  mirror?: boolean;
  objectFit?: 'contain' | 'cover';
  zOrder?: number;
  style?: object;
}>;

function getRtcView(): RtcViewComponentType | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-webrtc').RTCView as RtcViewComponentType;
  } catch {
    return null;
  }
}

function DraggableSlider({
  value,
  onChange,
  color = '#FF8FC7',
}: {
  value: number;
  onChange: (v: number) => void;
  color?: string;
}) {
  const trackRef = useRef<ViewInstance>(null);
  const trackWidthRef = useRef(1);
  const trackLeftRef = useRef(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const measureTrack = (cb?: () => void) => {
    trackRef.current?.measureInWindow((x, _y, width) => {
      if (Number.isFinite(x)) trackLeftRef.current = x;
      if (Number.isFinite(width) && width > 0) trackWidthRef.current = width;
      cb?.();
    });
  };

  const applyPosition = (absoluteX: number) => {
    const w = trackWidthRef.current || 1;
    const next = Math.max(0, Math.min(1, (absoluteX - trackLeftRef.current) / w));
    onChangeRef.current(Math.round(next * 100) / 100);
  };

  useEffect(() => {
    measureTrack();
  }, []);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (_evt, gesture) => {
        measureTrack(() => applyPosition(gesture.x0));
      },
      onPanResponderMove: (_evt, gesture) => {
        applyPosition(gesture.moveX);
      },
    }),
  ).current;

  return (
    <View
      ref={trackRef}
      onLayout={(e) => {
        trackWidthRef.current = e.nativeEvent.layout.width || 1;
        measureTrack();
      }}
      {...pan.panHandlers}
      style={{
        flex: 1,
        height: 32,
        justifyContent: 'center',
      }}
    >
      <View pointerEvents="none" style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.12)' }}>
        <View
          style={{
            width: `${Math.round(value * 100)}%`,
            height: 6,
            borderRadius: 3,
            backgroundColor: color,
          }}
        />
      </View>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: `${Math.round(value * 100)}%`,
          marginLeft: -11,
          width: 22,
          height: 22,
          borderRadius: 11,
          backgroundColor: color,
          borderWidth: 2,
          borderColor: '#FFFFFF',
        }}
      />
    </View>
  );
}

const RemoteVideoStage = React.memo(function RemoteVideoStage({
  RtcView,
  streamUrl,
  beautyPlan,
}: {
  RtcView: RtcViewComponentType | null;
  streamUrl: string | null;
  beautyPlan: BeautyOverlayPlan;
}) {
  if (!RtcView || !streamUrl) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <RtcView
        streamURL={streamUrl}
        objectFit="cover"
        zOrder={0}
        style={StyleSheet.absoluteFill}
      />
      {!beautyPlan.bypassProcessing &&
        beautyPlan.layers.map((layer, idx) => (
          <View
            key={`remote-beauty-${idx}`}
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: layer.color, opacity: layer.opacity }]}
          />
        ))}
    </View>
  );
});

const LocalPipStage = React.memo(function LocalPipStage({
  RtcView,
  streamUrl,
  isFrontCamera,
  top,
  width,
  height,
  beautyPlan,
  beautyEnabled,
  naturalSkin,
}: {
  RtcView: RtcViewComponentType | null;
  streamUrl: string | null;
  isFrontCamera: boolean;
  top: number;
  width: number;
  height: number;
  beautyPlan: BeautyOverlayPlan;
  beautyEnabled: boolean;
  naturalSkin: boolean;
}) {
  if (!RtcView || !streamUrl) return null;
  return (
    <View style={[styles.localPipWrap, { top, right: 16, width, height }]}>
      <RtcView
        streamURL={streamUrl}
        mirror={isFrontCamera}
        objectFit="cover"
        zOrder={1}
        style={StyleSheet.absoluteFill}
      />
      {!beautyPlan.bypassProcessing &&
        beautyPlan.layers.map((layer, idx) => (
          <View
            key={`local-beauty-${idx}`}
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: layer.color, opacity: layer.opacity }]}
          />
        ))}
      {beautyEnabled ? (
        <View pointerEvents="none" style={styles.localBeautyBadge}>
          <Text style={styles.localBeautyBadgeText}>
            {naturalSkin ? 'Natural Beauty' : 'Soft Glow'}
          </Text>
        </View>
      ) : null}
    </View>
  );
});

const CallStatusHeader = React.memo(function CallStatusHeader({
  topPadding,
  pathType,
  relayProtocol,
  turnConfigured,
  phase,
  canEnterPip,
  onEnterPip,
}: {
  topPadding: number;
  pathType?: CallNetworkDiagnostics['pathType'];
  relayProtocol?: string | null;
  turnConfigured: boolean;
  phase: CallPhase;
  canEnterPip: boolean;
  onEnterPip: () => void;
}) {
  return (
    <View style={[styles.topBar, { paddingTop: topPadding }]}>
      <View style={styles.securityPill}>
        <Ionicons name="shield-checkmark" size={14} color="#5EEAD4" />
        <Text style={styles.securityText}>
          {pathType === 'turn_relay'
            ? `DTLS-SRTP + E2EE · TURN${relayProtocol ? ` (${relayProtocol.toUpperCase()})` : ''}`
            : pathType === 'direct_stun'
              ? 'DTLS-SRTP + E2EE · STUN P2P'
              : pathType === 'direct_host'
                ? 'DTLS-SRTP + E2EE · Direct LAN'
                : turnConfigured
                  ? 'DTLS-SRTP + E2EE · STUN/TURN'
                  : 'DTLS-SRTP + E2EE · STUN P2P'}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {phase === 'connected' || phase === 'reconnecting' ? (
          <View style={styles.bioSafePill}>
            <Ionicons name="lock-open-outline" size={12} color="#FDE68A" />
            <Text style={styles.bioSafeText}>Call Lock Continuity</Text>
          </View>
        ) : null}
        {canEnterPip ? (
          <TouchableOpacity
            onPress={onEnterPip}
            style={styles.pipTriggerBtn}
            accessibilityRole="button"
            accessibilityLabel="Minimize call into picture in picture"
          >
            <Ionicons name="contract-outline" size={15} color="#FFEBF6" />
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
});

const CallControlsBar = React.memo(function CallControlsBar({
  bottomPadding,
  phase,
  callType,
  micMuted,
  cameraEnabled,
  audioRoute,
  routeLabel,
  routeIcon,
  beautyOpen,
  beautyEnabled,
  onAccept,
  onDecline,
  onDismiss,
  onToggleMic,
  onCycleRoute,
  onToggleCamera,
  onFlipCamera,
  onToggleBeauty,
  onEndCall,
}: {
  bottomPadding: number;
  phase: CallPhase;
  callType: 'voice' | 'video';
  micMuted: boolean;
  cameraEnabled: boolean;
  audioRoute: CallAudioRoute;
  routeLabel: string;
  routeIcon: keyof typeof Ionicons.glyphMap;
  beautyOpen: boolean;
  beautyEnabled: boolean;
  onAccept: () => void;
  onDecline: () => void;
  onDismiss: () => void;
  onToggleMic: () => void;
  onCycleRoute: () => void;
  onToggleCamera: () => void;
  onFlipCamera: () => void;
  onToggleBeauty: () => void;
  onEndCall: () => void;
}) {
  return (
    <View style={[styles.bottomBar, { paddingBottom: bottomPadding }]}>
      {phase === 'incoming_ringing' ? (
        <View style={styles.incomingRow}>
          <TouchableOpacity
            onPress={onDecline}
            style={[styles.circleActionBtn, styles.endBtn]}
            accessibilityRole="button"
            accessibilityLabel="Decline Call"
          >
            <Ionicons name="close" size={28} color="#FFFFFF" />
            <Text style={styles.btnCaption}>Decline</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={onAccept}
            style={[styles.circleActionBtn, styles.acceptBtn]}
            accessibilityRole="button"
            accessibilityLabel="Accept Call"
          >
            <Ionicons name={callType === 'video' ? 'videocam' : 'call'} size={28} color="#FFFFFF" />
            <Text style={styles.btnCaption}>Accept</Text>
          </TouchableOpacity>
        </View>
      ) : phase === 'ended' || phase === 'failed' ? (
        <TouchableOpacity onPress={onDismiss} style={styles.dismissBtn}>
          <Text style={styles.dismissText}>Close</Text>
        </TouchableOpacity>
      ) : (
        <View style={styles.controlsGrid}>
          <TouchableOpacity
            onPress={onToggleMic}
            style={[styles.controlBtn, micMuted && styles.controlBtnActive]}
            accessibilityLabel={micMuted ? 'Unmute microphone' : 'Mute microphone'}
          >
            <Ionicons
              name={micMuted ? 'mic-off' : 'mic'}
              size={22}
              color={micMuted ? '#140424' : '#FFF4FA'}
            />
            <Text style={[styles.controlTxt, micMuted && styles.controlTxtDark]}>
              {micMuted ? 'Muted' : 'Mute'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={onCycleRoute}
            style={[styles.controlBtn, audioRoute === 'speaker' && styles.controlBtnActive]}
            accessibilityLabel={`Audio output ${routeLabel}`}
          >
            <Ionicons
              name={routeIcon}
              size={22}
              color={audioRoute === 'speaker' ? '#140424' : '#FFF4FA'}
            />
            <Text style={[styles.controlTxt, audioRoute === 'speaker' && styles.controlTxtDark]}>
              {routeLabel}
            </Text>
          </TouchableOpacity>

          {callType === 'video' ? (
            <>
              <TouchableOpacity
                onPress={onToggleCamera}
                style={[styles.controlBtn, !cameraEnabled && styles.controlBtnActive]}
                accessibilityLabel={cameraEnabled ? 'Turn camera off' : 'Turn camera on'}
              >
                <Ionicons
                  name={cameraEnabled ? 'videocam' : 'videocam-off'}
                  size={22}
                  color={!cameraEnabled ? '#140424' : '#FFF4FA'}
                />
                <Text style={[styles.controlTxt, !cameraEnabled && styles.controlTxtDark]}>
                  {cameraEnabled ? 'Cam On' : 'Cam Off'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={onFlipCamera}
                style={styles.controlBtn}
                accessibilityLabel="Switch camera"
              >
                <Ionicons name="camera-reverse-outline" size={22} color="#FFF4FA" />
                <Text style={styles.controlTxt}>Flip</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={onToggleBeauty}
                style={[styles.controlBtn, (beautyOpen || beautyEnabled) && styles.controlBtnActive]}
                accessibilityRole="button"
                accessibilityLabel="Beauty mode"
              >
                <Ionicons
                  name="sparkles-outline"
                  size={22}
                  color={beautyOpen || beautyEnabled ? '#140424' : '#FFF4FA'}
                />
                <Text style={[styles.controlTxt, (beautyOpen || beautyEnabled) && styles.controlTxtDark]}>
                  {beautyEnabled ? 'Beauty On' : 'Beauty'}
                </Text>
              </TouchableOpacity>
            </>
          ) : null}

          <TouchableOpacity
            onPress={onEndCall}
            style={[styles.controlBtn, styles.endCallPill]}
            accessibilityLabel="End call"
          >
            <Ionicons name="call" size={22} color="#FFFFFF" style={{ transform: [{ rotate: '135deg' }] }} />
            <Text style={styles.controlTxt}>End</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
});

export function CallOverlay() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const {
    callState,
    acceptIncomingCall,
    declineIncomingCall,
    endActiveCall,
    toggleMuteMic,
    toggleCameraEnabled,
    flipCamera,
    cycleAudioRoute,
    dismissEndedBanner,
    enterPipMode,
    sendFilterPrefs,
  } = useCallManager();

  const RtcView = useMemo(() => getRtcView(), []);
  const visible = callState.phase !== 'idle';
  const {
    prefs: beautyPrefs,
    updatePrefs: updateBeautyPrefs,
    resetPrefs: resetBeautyPrefs,
  } = useVideoFilterPrefs();
  const [beautyOpen, setBeautyOpen] = useState(false);
  const lowPower = useMemo(() => {
    try {
      const c = Platform.constants as unknown as {
        TotalMemory?: number;
        isLowRamDevice?: boolean;
        processorCount?: number;
      };
      return isLowPowerDevice({
        totalMemoryBytes: typeof c?.TotalMemory === 'number' ? c.TotalMemory : undefined,
        isLowRamDevice: Boolean(c?.isLowRamDevice),
        processorCount: typeof c?.processorCount === 'number' ? c.processorCount : undefined,
      });
    } catch {
      return false;
    }
  }, []);
  const localBeautyOverlay = useMemo(() => {
    try {
      return computeBeautyOverlay(beautyPrefs, lowPower);
    } catch {
      return OFF_BEAUTY_PLAN;
    }
  }, [beautyPrefs, lowPower]);
  const remoteBeautyPrefs = callState.remoteFilterPrefs;
  const remoteBeautyOverlay = useMemo(() => {
    if (!remoteBeautyPrefs) {
      return OFF_BEAUTY_PLAN;
    }
    try {
      return computeBeautyOverlay(remoteBeautyPrefs, lowPower);
    } catch {
      return OFF_BEAUTY_PLAN;
    }
  }, [lowPower, remoteBeautyPrefs]);

  // Mirror Beauty Mode changes to the partner phone over the encrypted call data channel.
  useEffect(() => {
    if (!visible || callState.callType !== 'video') return;
    sendFilterPrefs(beautyPrefs);
  }, [beautyPrefs, callState.callType, sendFilterPrefs, visible]);

  // Close the Beauty panel whenever the call ends so it never stays over the next screen.
  useEffect(() => {
    if (
      callState.phase === 'idle' ||
      callState.phase === 'ended' ||
      callState.phase === 'failed'
    ) {
      setBeautyOpen(false);
    }
  }, [callState.phase]);

  const canEnterPip =
    callState.pipSupported &&
    (callState.phase === 'connecting' ||
      callState.phase === 'connected' ||
      callState.phase === 'reconnecting');

  useEffect(() => {
    if (!visible || !canEnterPip || callState.isInPipMode) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      void enterPipMode();
      return true;
    });
    return () => sub.remove();
  }, [callState.isInPipMode, canEnterPip, enterPipMode, visible]);

  const handleEnterPip = useCallback(() => {
    void enterPipMode();
  }, [enterPipMode]);

  const handleAcceptCall = useCallback(() => {
    void acceptIncomingCall();
  }, [acceptIncomingCall]);

  const handleDeclineCall = useCallback(() => {
    void declineIncomingCall();
  }, [declineIncomingCall]);

  const handleCycleRoute = useCallback(() => {
    void cycleAudioRoute();
  }, [cycleAudioRoute]);

  const handleToggleBeauty = useCallback(() => {
    setBeautyOpen((open) => !open);
  }, []);

  const handleEndCall = useCallback(() => {
    void endActiveCall('hangup');
  }, [endActiveCall]);

  if (!visible) return null;

  const isVideoActive =
    callState.callType === 'video' &&
    (callState.phase === 'connecting' ||
      callState.phase === 'connected' ||
      callState.phase === 'reconnecting' ||
      callState.phase === 'outgoing_ringing');

  const statusLabel = (() => {
    switch (callState.phase) {
      case 'initiating':
        return 'Preparing encrypted call…';
      case 'outgoing_ringing':
        return 'Ringing…';
      case 'incoming_ringing':
        return callState.callType === 'video' ? 'Incoming Video Call' : 'Incoming Voice Call';
      case 'connecting':
        return 'Connecting DTLS-SRTP media…';
      case 'connected':
        return formatCallDurationClock(callState.connectedDurationSec);
      case 'reconnecting':
        return 'Reconnecting…';
      case 'ended':
        return callState.errorMessage || 'Call Ended';
      case 'failed':
        return callState.errorMessage || 'Call Failed';
      default:
        return '';
    }
  })();

  const routeLabel =
    callState.audioRoute === 'speaker'
      ? 'Speaker'
      : callState.audioRoute === 'bluetooth'
        ? 'Bluetooth'
        : 'Earpiece';

  const routeIcon: React.ComponentProps<typeof Ionicons>['name'] =
    callState.audioRoute === 'speaker'
      ? 'volume-high'
      : callState.audioRoute === 'bluetooth'
        ? 'bluetooth'
        : 'ear-outline';

  const initials =
    callState.participantName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'A';

  if (callState.isInPipMode) {
    return (
      <View style={[StyleSheet.absoluteFill, styles.pipRoot]}>
        {isVideoActive && RtcView && callState.remoteStreamUrl ? (
          <RtcView
            streamURL={callState.remoteStreamUrl}
            objectFit="cover"
            zOrder={0}
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <LinearGradient colors={['#120422', '#26083E']} style={styles.pipVoiceCard}>
            <LinearGradient colors={['#D92D8A', '#7E22CE']} style={styles.pipAvatar}>
              <Text style={styles.pipAvatarTxt}>{initials}</Text>
            </LinearGradient>
            <Text style={styles.pipName} numberOfLines={1}>
              {callState.participantName}
            </Text>
            <Text style={styles.pipStatus}>{statusLabel}</Text>
          </LinearGradient>
        )}
        <View style={styles.pipTimerBadge}>
          <View style={styles.pipDot} />
          <Text style={styles.pipTimerTxt}>{statusLabel}</Text>
        </View>
      </View>
    );
  }

  const overlaySurface = (
    <LinearGradient colors={['#090212', '#1B0731', '#0D031A']} style={styles.root}>
      {/* Remote Video Canvas (memoized so 1s timer ticks never re-render RtcView) */}
      {isVideoActive ? (
        <RemoteVideoStage
          RtcView={RtcView}
          streamUrl={callState.remoteStreamUrl}
          beautyPlan={remoteBeautyOverlay}
        />
      ) : null}

      {/* Subtle Top/Bottom Gradient Scrim */}
      <LinearGradient
        colors={['rgba(9, 2, 18, 0.84)', 'rgba(9, 2, 18, 0.12)', 'rgba(9, 2, 18, 0.9)']}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      {/* Local Picture-in-Picture Preview (memoized with sharp features & zero full-frame blur) */}
      {isVideoActive && callState.cameraEnabled ? (
        <LocalPipStage
          RtcView={RtcView}
          streamUrl={callState.localStreamUrl}
          isFrontCamera={callState.isFrontCamera}
          top={Math.max(insets.top, 14) + 56}
          width={isLandscape ? 148 : 108}
          height={isLandscape ? 104 : 154}
          beautyPlan={localBeautyOverlay}
          beautyEnabled={beautyPrefs.enabled}
          naturalSkin={beautyPrefs.naturalSkin}
        />
      ) : null}

      {/* Header */}
      <CallStatusHeader
        topPadding={Math.max(insets.top, 14) + 6}
        pathType={callState.diagnostics.pathType}
        relayProtocol={callState.diagnostics.relayProtocol}
        turnConfigured={callState.turnConfigured}
        phase={callState.phase}
        canEnterPip={canEnterPip}
        onEnterPip={handleEnterPip}
      />

        {/* Center Identity & Measured Stats */}
        {(!isVideoActive || !callState.remoteStreamUrl) && (
          <View style={styles.centerContent}>
            <LinearGradient colors={['#D92D8A', '#7E22CE']} style={styles.avatarCircle}>
              <Text style={styles.avatarText}>{initials}</Text>
            </LinearGradient>
            <Text style={styles.participantName}>{callState.participantName}</Text>
            <Text style={styles.callSubtitle}>
              {callState.callType === 'video' ? 'Private Video Call' : 'Private Voice Call'}
            </Text>

            <View style={styles.statusRow}>
              {(callState.phase === 'initiating' || callState.phase === 'connecting' || callState.phase === 'reconnecting') && (
                <ActivityIndicator size="small" color="#FF8CCB" />
              )}
              <Text style={styles.statusText}>{statusLabel}</Text>
            </View>

            {callState.diagnostics.available ? (
              <View style={styles.diagPill}>
                <Text style={styles.diagText}>
                  {callState.diagnostics.pathType === 'turn_relay'
                    ? 'Relay · '
                    : callState.diagnostics.pathType === 'direct_stun' || callState.diagnostics.pathType === 'direct_host'
                      ? 'Direct · '
                      : ''}
                  {callState.diagnostics.roundTripMs !== null ? `RTT ${callState.diagnostics.roundTripMs}ms · ` : ''}
                  {callState.diagnostics.jitterMs !== null ? `Jitter ${callState.diagnostics.jitterMs}ms` : 'Live RTCStats'}
                  {callState.diagnostics.packetLossPct !== null
                    ? ` · Loss ${callState.diagnostics.packetLossPct}%`
                    : ''}
                </Text>
              </View>
            ) : null}
          </View>
        )}

        {/* Active Video Call Overlay Timer Header when Remote Video is Rendering */}
        {isVideoActive && callState.remoteStreamUrl ? (
          <View style={styles.videoFloatingBanner}>
            <Text style={styles.videoCallerName}>{callState.participantName}</Text>
            <Text style={styles.videoClock}>{statusLabel}</Text>
          </View>
        ) : null}

        {/* Clean Soft-Skin Beauty Mode panel (video calls only) */}
        {isVideoActive && callState.callType === 'video' && beautyOpen ? (
          <View
            style={[
              styles.filterPanel,
              {
                bottom: Math.max(insets.bottom, 16) + 104,
                maxHeight: Math.round(height * 0.56),
              },
            ]}
          >
            <View style={styles.filterHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.filterEyebrow}>VIDEO BEAUTY MODE</Text>
                <Text style={styles.filterTitle}>
                  {beautyPrefs.enabled
                    ? beautyPrefs.naturalSkin
                      ? 'Natural Soft Skin'
                      : 'Smooth Soft Focus'
                    : 'Original Camera'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => updateBeautyPrefs({ enabled: !beautyPrefs.enabled })}
                style={[styles.beautyPowerBtn, beautyPrefs.enabled && styles.beautyPowerBtnOn]}
                accessibilityRole="switch"
                accessibilityState={{ checked: beautyPrefs.enabled }}
                accessibilityLabel={beautyPrefs.enabled ? 'Turn Beauty Mode off' : 'Turn Beauty Mode on'}
              >
                <Ionicons
                  name="sparkles"
                  size={13}
                  color={beautyPrefs.enabled ? '#FFFFFF' : '#F6C6DF'}
                />
                <Text style={[styles.beautyPowerText, beautyPrefs.enabled && { color: '#FFFFFF' }]}>
                  {beautyPrefs.enabled ? 'ON' : 'OFF'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setBeautyOpen(false)}
                style={styles.filterCloseBtn}
                accessibilityRole="button"
                accessibilityLabel="Close beauty mode"
              >
                <Ionicons name="close" size={17} color="#FFD0E6" />
              </TouchableOpacity>
            </View>

            <ScrollView
              nestedScrollEnabled
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: 10 }}
            >
              <View style={styles.beautyPresetRow}>
                {(
                  [
                    { id: 'off', label: 'Off' },
                    { id: 'natural', label: 'Natural' },
                    { id: 'soft-glow', label: 'Soft Glow' },
                  ] as Array<{ id: BeautyPresetId; label: string }>
                ).map((presetOpt) => {
                  const activePreset: BeautyPresetId = !beautyPrefs.enabled
                    ? 'off'
                    : beautyPrefs.preset === 'soft-glow'
                      ? 'soft-glow'
                      : 'natural';
                  const active = activePreset === presetOpt.id;
                  return (
                    <TouchableOpacity
                      key={presetOpt.id}
                      onPress={() => updateBeautyPrefs(applyBeautyPreset(presetOpt.id, beautyPrefs))}
                      style={[styles.beautyPresetPill, active && styles.beautyPresetPillActive]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text
                        style={[
                          styles.beautyPresetText,
                          active && styles.beautyPresetTextActive,
                        ]}
                      >
                        {presetOpt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={[styles.filterSlidersCard, !beautyPrefs.enabled && { opacity: 0.55 }]}>
                {[
                  {
                    key: 'softness' as const,
                    label: 'Skin Smoothness',
                    hint: 'Preserves eyes, brows, lashes & hair edges',
                    value: beautyPrefs.softness,
                    color: '#FF69B4',
                  },
                  {
                    key: 'glow' as const,
                    label: 'Warm Skin Glow',
                    hint: 'Highlight-safe natural radiance',
                    value: beautyPrefs.glow,
                    color: '#FFD700',
                  },
                  {
                    key: 'brightness' as const,
                    label: 'Balanced Tone Lift',
                    hint: 'Soft shadow lift without washing out tones',
                    value: beautyPrefs.brightness,
                    color: '#FFE8F0',
                  },
                ].map((row) => (
                  <View key={row.key} style={styles.filterSliderRow}>
                    <View style={styles.filterSliderLabelRow}>
                      <View>
                        <Text style={styles.filterSliderLabel}>{row.label}</Text>
                        <Text style={styles.filterSliderHint}>{row.hint}</Text>
                      </View>
                      <Text style={styles.filterSliderValue}>{Math.round(row.value * 100)}%</Text>
                    </View>
                    <DraggableSlider
                      value={row.value}
                      color={row.color}
                      onChange={(v) =>
                        updateBeautyPrefs({
                          enabled: true,
                          preset: beautyPrefs.preset === 'soft-glow' ? 'soft-glow' : 'natural',
                          [row.key]: v,
                        })
                      }
                    />
                  </View>
                ))}
              </View>

              <View style={styles.filterActionRow}>
                <TouchableOpacity
                  onPress={() =>
                    updateBeautyPrefs({ naturalSkin: !beautyPrefs.naturalSkin })
                  }
                  style={[
                    styles.filterToggle,
                    beautyPrefs.naturalSkin && styles.filterToggleOn,
                  ]}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: beautyPrefs.naturalSkin }}
                >
                  <Ionicons
                    name={beautyPrefs.naturalSkin ? 'shield-checkmark' : 'shield-outline'}
                    size={13}
                    color={beautyPrefs.naturalSkin ? '#FFD700' : '#D9BFD9'}
                  />
                  <Text
                    style={[
                      styles.filterActionText,
                      beautyPrefs.naturalSkin && { color: '#FFE8F0' },
                    ]}
                  >
                    Natural Skin Guard {beautyPrefs.naturalSkin ? 'On' : 'Off'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={resetBeautyPrefs}
                  style={styles.filterResetBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Reset beauty mode"
                >
                  <Ionicons name="refresh" size={13} color="#FFD0E6" />
                  <Text style={styles.filterActionText}>Reset</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.filterNote}>
                {lowPower ? 'Light mode is active for smooth 60fps call performance. ' : ''}
                Sharp-edge tone balancing keeps eyes, eyebrows, lashes, lips, and hair crisp with zero whole-frame blur. Syncs live to your partner’s call screen.
              </Text>
            </ScrollView>
          </View>
        ) : null}

        {/* Bottom Controls (memoized) */}
        <CallControlsBar
          bottomPadding={Math.max(insets.bottom, 16) + 12}
          phase={callState.phase}
          callType={callState.callType}
          micMuted={callState.micMuted}
          cameraEnabled={callState.cameraEnabled}
          audioRoute={callState.audioRoute}
          routeLabel={routeLabel}
          routeIcon={routeIcon}
          beautyOpen={beautyOpen}
          beautyEnabled={beautyPrefs.enabled}
          onAccept={handleAcceptCall}
          onDecline={handleDeclineCall}
          onDismiss={dismissEndedBanner}
          onToggleMic={toggleMuteMic}
          onCycleRoute={handleCycleRoute}
          onToggleCamera={toggleCameraEnabled}
          onFlipCamera={flipCamera}
          onToggleBeauty={handleToggleBeauty}
          onEndCall={handleEndCall}
        />
      </LinearGradient>
  );

  // Incoming rings use a Modal so they appear above any open reader/sheet modal;
  // connected calls live in MainActivity's root layer for true Android OS PiP + RTCView stability.
  if (callState.phase === 'incoming_ringing') {
    return (
      <Modal visible animationType="fade" presentationStyle="fullScreen" statusBarTranslucent>
        {overlaySurface}
      </Modal>
    );
  }

  return <View style={[StyleSheet.absoluteFill, styles.activeHostOverlay]}>{overlaySurface}</View>;
}

const styles = StyleSheet.create({
  localBeautyBadge: {
    position: 'absolute',
    left: 5,
    bottom: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 7,
    backgroundColor: 'rgba(13, 0, 24, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.45)',
  },
  localBeautyBadgeText: {
    color: '#FFE8F0',
    fontSize: 8.5,
    fontWeight: '800',
  },
  beautyPowerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 105, 180, 0.3)',
  },
  beautyPowerBtnOn: {
    backgroundColor: '#FF1493',
    borderColor: 'rgba(255, 215, 0, 0.55)',
  },
  beautyPowerText: {
    color: '#F6C6DF',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  beautyPresetRow: {
    flexDirection: 'row',
    gap: 8,
  },
  beautyPresetPill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.18)',
  },
  beautyPresetPillActive: {
    backgroundColor: 'rgba(232, 68, 152, 0.34)',
    borderColor: 'rgba(255, 215, 0, 0.65)',
  },
  beautyPresetText: {
    color: '#E9D3E6',
    fontSize: 11.5,
    fontWeight: '700',
  },
  beautyPresetTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  filterPanel: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 30,
    elevation: 24,
    borderRadius: 24,
    padding: 14,
    gap: 10,
    backgroundColor: 'rgba(22, 6, 38, 0.96)',
    borderWidth: 1,
    borderColor: 'rgba(255, 105, 180, 0.35)',
  },
  filterHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  filterEyebrow: {
    color: '#FFD700',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.6,
  },
  filterTitle: {
    color: '#FFE8F0',
    fontSize: 17,
    fontWeight: '700',
    marginTop: 1,
  },
  filterCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.22)',
  },
  filterSlidersCard: {
    gap: 10,
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 105, 180, 0.2)',
  },
  filterSliderRow: {
    gap: 3,
  },
  filterSliderLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  filterSliderLabel: {
    color: '#FFE8F0',
    fontSize: 12,
    fontWeight: '700',
  },
  filterSliderHint: {
    color: 'rgba(255, 232, 240, 0.56)',
    fontSize: 10,
    marginTop: 1,
  },
  filterSliderValue: {
    color: '#FFD700',
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  filterActionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  filterToggle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.18)',
  },
  filterToggleOn: {
    backgroundColor: 'rgba(255, 215, 0, 0.14)',
    borderColor: 'rgba(255, 215, 0, 0.45)',
  },
  filterResetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.18)',
  },
  filterActionText: {
    color: '#E9D3E6',
    fontSize: 11,
    fontWeight: '700',
  },
  filterNote: {
    color: 'rgba(233, 211, 230, 0.65)',
    fontSize: 10.5,
    lineHeight: 15,
  },
  root: {
    flex: 1,
    justifyContent: 'space-between',
  },
  topBar: {
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  securityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(13, 3, 24, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(94, 234, 212, 0.35)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 16,
  },
  securityText: {
    color: '#A7F3D0',
    fontSize: 11,
    fontWeight: '700',
  },
  bioSafePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(251, 191, 36, 0.16)',
    borderRadius: 14,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  bioSafeText: {
    color: '#FDE68A',
    fontSize: 10.5,
    fontWeight: '700',
  },
  localPipWrap: {
    position: 'absolute',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#FF72B6',
    backgroundColor: '#120422',
    zIndex: 10,
  },
  centerContent: {
    alignItems: 'center',
    paddingHorizontal: 24,
    gap: 10,
  },
  avatarCircle: {
    width: 104,
    height: 104,
    borderRadius: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255, 188, 224, 0.45)',
    marginBottom: 6,
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 36,
    fontWeight: '800',
  },
  participantName: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '800',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  callSubtitle: {
    color: '#F5B8DC',
    fontSize: 13.5,
    fontWeight: '600',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  statusText: {
    color: '#FFEBF6',
    fontSize: 17,
    fontWeight: '700',
  },
  diagPill: {
    marginTop: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  diagText: {
    color: '#DFB6D6',
    fontSize: 11.5,
    fontWeight: '600',
  },
  videoFloatingBanner: {
    alignItems: 'center',
    gap: 4,
    marginTop: 'auto',
    marginBottom: 14,
  },
  videoCallerName: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
  },
  videoClock: {
    color: '#FDECF6',
    fontSize: 14.5,
    fontWeight: '700',
  },
  bottomBar: {
    paddingHorizontal: 18,
  },
  incomingRow: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    alignItems: 'center',
  },
  circleActionBtn: {
    width: 78,
    height: 78,
    borderRadius: 39,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  endBtn: {
    backgroundColor: '#E11D48',
  },
  acceptBtn: {
    backgroundColor: '#10B981',
  },
  btnCaption: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  controlsGrid: {
    flexDirection: 'row',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 10,
    backgroundColor: 'rgba(18, 4, 34, 0.85)',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.25)',
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  controlBtn: {
    minWidth: 62,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  controlBtnActive: {
    backgroundColor: '#FDECF6',
  },
  controlTxt: {
    color: '#FFF4FA',
    fontSize: 11,
    fontWeight: '700',
  },
  controlTxtDark: {
    color: '#140424',
  },
  endCallPill: {
    backgroundColor: '#E11D48',
  },
  dismissBtn: {
    alignSelf: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 20,
  },
  dismissText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
  activeHostOverlay: {
    zIndex: 9999,
    elevation: 9999,
  },
  pipTriggerBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 188, 224, 0.3)',
  },
  pipRoot: {
    zIndex: 9999,
    elevation: 9999,
    backgroundColor: '#0A0214',
    justifyContent: 'center',
    alignItems: 'center',
  },
  pipVoiceCard: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
    gap: 6,
  },
  pipAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pipAvatarTxt: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  pipName: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  pipStatus: { color: '#F5B8DC', fontSize: 11, fontWeight: '600' },
  pipTimerBadge: {
    position: 'absolute',
    bottom: 6,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: 'rgba(9, 2, 18, 0.78)',
  },
  pipDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#10B981' },
  pipTimerTxt: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
});
