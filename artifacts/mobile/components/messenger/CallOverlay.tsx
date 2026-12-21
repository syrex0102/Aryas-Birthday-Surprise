import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder } from 'react-native';
import {
  ActivityIndicator,
  BackHandler,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useCallManager } from '@/services/calls/CallManagerContext';
import { formatCallDurationClock } from '@/services/calls/callHelpers';
import {
  VIDEO_FILTERS,
  computePreviewLayers,
  getVideoFilter,
  isLowPowerDevice,
  stepIntensity,
  useVideoFilterPrefs,
} from '@/services/calls/videoFilterStore';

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
  const trackRef = useRef<View>(null);
  const trackWidthRef = useRef(1);
  const trackLeftRef = useRef(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const measureTrack = () => {
    trackRef.current?.measureInWindow((x, _y, width) => {
      if (Number.isFinite(x)) trackLeftRef.current = x;
      if (Number.isFinite(width) && width > 0) trackWidthRef.current = width;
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
        measureTrack();
        applyPosition(gesture.x0);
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
    prefs: filterPrefs,
    updatePrefs: updateFilterPrefs,
    resetPrefs: resetFilterPrefs,
  } = useVideoFilterPrefs();
  const [filtersOpen, setFiltersOpen] = useState(false);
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
  const previewLayers = useMemo(() => {
    try {
      return computePreviewLayers(filterPrefs, lowPower);
    } catch {
      return [];
    }
  }, [filterPrefs, lowPower]);
  const activeFilter = getVideoFilter(filterPrefs.filterId);
  const remoteFilterPrefs = callState.remoteFilterPrefs;
  const remoteActiveFilter = remoteFilterPrefs
    ? getVideoFilter(remoteFilterPrefs.filterId)
    : null;
  const remotePreviewLayers = useMemo(() => {
    if (!remoteFilterPrefs) return [];
    try {
      return computePreviewLayers(remoteFilterPrefs, lowPower);
    } catch {
      return [];
    }
  }, [lowPower, remoteFilterPrefs]);
  const remoteBlurIntensity =
    remoteFilterPrefs &&
    (remoteFilterPrefs.beautyIntensity > 0.02 ||
      ((remoteActiveFilter?.blurIntensity ?? 0) > 0 && remoteFilterPrefs.filterIntensity > 0.02))
      ? Math.round(
          Math.min(
            18,
            remoteFilterPrefs.beautyIntensity * 18 +
              (remoteActiveFilter?.blurIntensity ?? 0) * remoteFilterPrefs.filterIntensity * 12,
          ),
        )
      : 0;

  // Mirror Beauty/filter changes to the partner phone over the call data channel.
  useEffect(() => {
    sendFilterPrefs(filterPrefs);
  }, [filterPrefs, sendFilterPrefs]);

  // Close the filter panel whenever the call ends so it never stays over the next screen.
  useEffect(() => {
    if (
      callState.phase === 'idle' ||
      callState.phase === 'ended' ||
      callState.phase === 'failed'
    ) {
      setFiltersOpen(false);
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
      {/* Remote Video Canvas (also shows the filter look chosen on the partner phone) */}
      {isVideoActive && RtcView && callState.remoteStreamUrl ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <RtcView
            streamURL={callState.remoteStreamUrl}
            objectFit="cover"
            zOrder={0}
            style={StyleSheet.absoluteFill}
          />
          {remotePreviewLayers.map((layer, idx) => (
            <View
              key={`remote-vf-${idx}`}
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { backgroundColor: layer.color, opacity: layer.opacity }]}
            />
          ))}
          {remoteBlurIntensity > 0 ? (
            <BlurView
              intensity={remoteBlurIntensity}
              tint="light"
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
          ) : null}
        </View>
      ) : null}

      {/* Subtle Top/Bottom Gradient Scrim */}
      <LinearGradient
        colors={['rgba(9, 2, 18, 0.84)', 'rgba(9, 2, 18, 0.12)', 'rgba(9, 2, 18, 0.9)']}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      {/* Local Picture-in-Picture Preview for Video Calls */}
      {isVideoActive && RtcView && callState.localStreamUrl && callState.cameraEnabled ? (
        <View
          style={[
            styles.localPipWrap,
            {
              top: Math.max(insets.top, 14) + 56,
              right: 16,
              width: isLandscape ? 148 : 108,
              height: isLandscape ? 104 : 154,
            },
          ]}
        >
          <RtcView
            streamURL={callState.localStreamUrl}
            mirror={callState.isFrontCamera}
            objectFit="cover"
            zOrder={1}
            style={StyleSheet.absoluteFill}
          />
          {/* Live Beauty Mode preview layers. They react at once to the filter
              and intensity controls; low-power phones get a lighter stack. */}
          {previewLayers.map((layer, idx) => (
            <View
              key={`vf-${idx}`}
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { backgroundColor: layer.color, opacity: layer.opacity }]}
            />
          ))}
          {(filterPrefs.beautyIntensity > 0.02 || ((activeFilter.blurIntensity ?? 0) > 0 && filterPrefs.filterIntensity > 0.02)) ? (
            <BlurView
              intensity={Math.round(Math.min(18, filterPrefs.beautyIntensity * 18 + (activeFilter.blurIntensity ?? 0) * filterPrefs.filterIntensity * 12))}
              tint="light"
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
          ) : null}
          {activeFilter.id !== 'original' ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: 4,
                bottom: 4,
                paddingHorizontal: 5,
                paddingVertical: 1,
                borderRadius: 6,
                backgroundColor: 'rgba(9,2,18,0.65)',
              }}
            >
              <Text style={{ color: '#FFE4EF', fontSize: 8, fontWeight: '700' }}>Beauty</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Header */}
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 14) + 6 }]}>
        <View style={styles.securityPill}>
          <Ionicons name="shield-checkmark" size={14} color="#5EEAD4" />
          <Text style={styles.securityText}>
            {callState.diagnostics.pathType === 'turn_relay'
              ? `DTLS-SRTP + E2EE · TURN${callState.diagnostics.relayProtocol ? ` (${callState.diagnostics.relayProtocol.toUpperCase()})` : ''}`
              : callState.diagnostics.pathType === 'direct_stun'
                ? 'DTLS-SRTP + E2EE · STUN P2P'
                : callState.diagnostics.pathType === 'direct_host'
                  ? 'DTLS-SRTP + E2EE · Direct LAN'
                  : callState.turnConfigured
                    ? 'DTLS-SRTP + E2EE · STUN/TURN'
                    : 'DTLS-SRTP + E2EE · STUN P2P'}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {callState.phase === 'connected' || callState.phase === 'reconnecting' ? (
            <View style={styles.bioSafePill}>
              <Ionicons name="lock-open-outline" size={12} color="#FDE68A" />
              <Text style={styles.bioSafeText}>Call Lock Continuity</Text>
            </View>
          ) : null}
          {canEnterPip ? (
            <TouchableOpacity
              onPress={() => void enterPipMode()}
              style={styles.pipTriggerBtn}
              accessibilityRole="button"
              accessibilityLabel="Minimize call into picture in picture"
            >
              <Ionicons name="contract-outline" size={15} color="#FFEBF6" />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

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

        {/* Beauty Mode / Filters panel (video calls) */}
        {isVideoActive && callState.callType === 'video' && filtersOpen ? (
          <View style={[styles.filterPanel, { bottom: Math.max(insets.bottom, 16) + 104 }]}>
            <View style={styles.filterHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.filterEyebrow}>CAMERA LOOK</Text>
                <Text style={styles.filterTitle}>{activeFilter.name}</Text>
              </View>
              <TouchableOpacity
                onPress={() => setFiltersOpen(false)}
                style={styles.filterCloseBtn}
                accessibilityRole="button"
                accessibilityLabel="Close beauty filters"
              >
                <Ionicons name="close" size={17} color="#FFD0E6" />
              </TouchableOpacity>
            </View>
            <ScrollView
              horizontal
              nestedScrollEnabled
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterChipRow}
            >
              {VIDEO_FILTERS.map((filter) => {
                const selected = filterPrefs.filterId === filter.id;
                return (
                  <TouchableOpacity
                    key={filter.id}
                    onPress={() => updateFilterPrefs({ filterId: filter.id })}
                    style={[styles.filterChip, selected && styles.filterChipActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                  >
                    <Text style={[styles.filterChipText, selected && styles.filterChipTextActive]}>
                      {filter.name.replace('-inspired', '')}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <View style={styles.filterSlidersCard}>
              {[
                { key: 'filterIntensity' as const, label: 'Look strength', value: filterPrefs.filterIntensity },
                { key: 'beautyIntensity' as const, label: 'Beauty', value: filterPrefs.beautyIntensity },
              ].map((row) => (
                <View key={row.key} style={styles.filterSliderRow}>
                  <View style={styles.filterSliderLabelRow}>
                    <Text style={styles.filterSliderLabel}>{row.label}</Text>
                    <Text style={styles.filterSliderValue}>{Math.round(row.value * 100)}%</Text>
                  </View>
                  <DraggableSlider
                    value={row.value}
                    color={row.key === 'beautyIntensity' ? '#FFB2DA' : '#FF8FC7'}
                    onChange={(v) => updateFilterPrefs({ [row.key]: v })}
                  />
                </View>
              ))}
            </View>
            <View style={styles.filterActionRow}>
              <TouchableOpacity
                onPress={() => updateFilterPrefs({ skinToneProtect: !filterPrefs.skinToneProtect })}
                style={[
                  styles.filterToggle,
                  filterPrefs.skinToneProtect && styles.filterToggleOn,
                ]}
                accessibilityRole="switch"
                accessibilityState={{ checked: filterPrefs.skinToneProtect }}
              >
                <Ionicons
                  name={filterPrefs.skinToneProtect ? 'shield-checkmark' : 'shield-outline'}
                  size={13}
                  color={filterPrefs.skinToneProtect ? '#8AF0D8' : '#D9BFD9'}
                />
                <Text style={[styles.filterActionText, filterPrefs.skinToneProtect && { color: '#C7F7EC' }]}>
                  Skin tone protect {filterPrefs.skinToneProtect ? 'On' : 'Off'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={resetFilterPrefs}
                style={styles.filterResetBtn}
                accessibilityRole="button"
                accessibilityLabel="Reset filters"
              >
                <Ionicons name="refresh" size={13} color="#FFD0E6" />
                <Text style={styles.filterActionText}>Reset</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.filterNote}>
              {lowPower
                ? 'Lite filter mode is on for this phone to keep the call smooth. '
                : ''}
              Filters apply live to your preview and to the other phone during this app call. They are not saved into the camera file.
            </Text>
          </View>
        ) : null}

        {/* Bottom Controls */}
        <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 16) + 12 }]}>
          {callState.phase === 'incoming_ringing' ? (
            <View style={styles.incomingRow}>
              <TouchableOpacity
                onPress={() => void declineIncomingCall()}
                style={[styles.circleActionBtn, styles.endBtn]}
                accessibilityRole="button"
                accessibilityLabel="Decline Call"
              >
                <Ionicons name="close" size={28} color="#FFFFFF" />
                <Text style={styles.btnCaption}>Decline</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void acceptIncomingCall()}
                style={[styles.circleActionBtn, styles.acceptBtn]}
                accessibilityRole="button"
                accessibilityLabel="Accept Call"
              >
                <Ionicons
                  name={callState.callType === 'video' ? 'videocam' : 'call'}
                  size={28}
                  color="#FFFFFF"
                />
                <Text style={styles.btnCaption}>Accept</Text>
              </TouchableOpacity>
            </View>
          ) : callState.phase === 'ended' || callState.phase === 'failed' ? (
            <TouchableOpacity onPress={dismissEndedBanner} style={styles.dismissBtn}>
              <Text style={styles.dismissText}>Close</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.controlsGrid}>
              <TouchableOpacity
                onPress={toggleMuteMic}
                style={[styles.controlBtn, callState.micMuted && styles.controlBtnActive]}
                accessibilityLabel={callState.micMuted ? 'Unmute microphone' : 'Mute microphone'}
              >
                <Ionicons
                  name={callState.micMuted ? 'mic-off' : 'mic'}
                  size={22}
                  color={callState.micMuted ? '#140424' : '#FFF4FA'}
                />
                <Text style={[styles.controlTxt, callState.micMuted && styles.controlTxtDark]}>
                  {callState.micMuted ? 'Muted' : 'Mute'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => void cycleAudioRoute()}
                style={[
                  styles.controlBtn,
                  callState.audioRoute === 'speaker' && styles.controlBtnActive,
                ]}
                accessibilityLabel={`Audio output ${routeLabel}`}
              >
                <Ionicons
                  name={routeIcon}
                  size={22}
                  color={callState.audioRoute === 'speaker' ? '#140424' : '#FFF4FA'}
                />
                <Text
                  style={[
                    styles.controlTxt,
                    callState.audioRoute === 'speaker' && styles.controlTxtDark,
                  ]}
                >
                  {routeLabel}
                </Text>
              </TouchableOpacity>

              {callState.callType === 'video' ? (
                <>
                  <TouchableOpacity
                    onPress={toggleCameraEnabled}
                    style={[styles.controlBtn, !callState.cameraEnabled && styles.controlBtnActive]}
                    accessibilityLabel={callState.cameraEnabled ? 'Turn camera off' : 'Turn camera on'}
                  >
                    <Ionicons
                      name={callState.cameraEnabled ? 'videocam' : 'videocam-off'}
                      size={22}
                      color={!callState.cameraEnabled ? '#140424' : '#FFF4FA'}
                    />
                    <Text
                      style={[styles.controlTxt, !callState.cameraEnabled && styles.controlTxtDark]}
                    >
                      {callState.cameraEnabled ? 'Cam On' : 'Cam Off'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={flipCamera}
                    style={styles.controlBtn}
                    accessibilityLabel="Switch camera"
                  >
                    <Ionicons name="camera-reverse-outline" size={22} color="#FFF4FA" />
                    <Text style={styles.controlTxt}>Flip</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setFiltersOpen((open) => !open)}
                    style={[styles.controlBtn, filtersOpen && styles.controlBtnActive]}
                    accessibilityRole="button"
                    accessibilityLabel="Beauty mode and filters"
                  >
                    <Ionicons
                      name="color-wand-outline"
                      size={22}
                      color={filtersOpen ? '#140424' : '#FFF4FA'}
                    />
                    <Text style={[styles.controlTxt, filtersOpen && styles.controlTxtDark]}>Beauty</Text>
                  </TouchableOpacity>
                </>
              ) : null}

              <TouchableOpacity
                onPress={() => void endActiveCall('hangup')}
                style={[styles.controlBtn, styles.endCallPill]}
                accessibilityLabel="End call"
              >
                <Ionicons name="call" size={22} color="#FFFFFF" style={{ transform: [{ rotate: '135deg' }] }} />
                <Text style={styles.controlTxt}>End</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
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
  filterPanel: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 30,
    elevation: 24,
    borderRadius: 24,
    padding: 14,
    gap: 10,
    backgroundColor: 'rgba(17, 5, 30, 0.96)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.26)',
  },
  filterHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  filterEyebrow: {
    color: '#FFB8D3',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.6,
  },
  filterTitle: {
    color: '#FFF8FB',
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
  filterChipRow: {
    gap: 7,
    paddingRight: 6,
  },
  filterChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.18)',
  },
  filterChipActive: {
    backgroundColor: 'rgba(255, 100, 170, 0.88)',
    borderColor: 'rgba(255, 214, 238, 0.6)',
  },
  filterChipText: {
    color: '#E3C3D6',
    fontSize: 11.5,
    fontWeight: '700',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  filterSlidersCard: {
    gap: 10,
    padding: 11,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.14)',
  },
  filterSliderRow: {
    gap: 4,
  },
  filterSliderLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  filterSliderLabel: {
    color: '#E9D3E6',
    fontSize: 11.5,
    fontWeight: '700',
  },
  filterSliderValue: {
    color: '#FFD0E6',
    fontSize: 11.5,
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
    backgroundColor: 'rgba(94, 234, 212, 0.14)',
    borderColor: 'rgba(94, 234, 212, 0.42)',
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
    color: '#A88EAE',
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
    ...StyleSheet.absoluteFillObject,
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
