import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Crypto from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { useEventListener } from 'expo';
import { VideoView, useVideoPlayer, type SubtitleTrack, type AudioTrack } from 'expo-video';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';
import { beginForegroundAudio } from '@/context/AudioCoordinator';
import {
  addLocalVideoToCinemaLibrary,
  loadCinemaLibrary,
  relinkCinemaLibraryItem,
  saveCinemaLibrary,
  verifyAndRelinkCinemaLibrary,
  type CinemaLibraryItem,
} from '@/services/cinema/cinemaLibraryStore';
import {
  acceptCinemaCommand,
  evaluateCinemaDrift,
  verifyCinemaMediaMatch,
  type CinemaMode,
  type CinemaPlaybackCommand,
  type CinemaSessionState,
} from '@/services/cinema/cinemaSyncModel';
import { findActiveSubtitleCue, parseSubtitleContent, type SrtCue } from '@/services/cinema/srtParser';
import {
  createOutgoingMediaTransfer,
  pickSafCinemaDestinationFolder,
} from '@/services/transfer/aryaMediaBridge';
import {
  connectToCinemaRemoteStream,
  kickMediaBridgeQueue,
  requestActiveCinemaStreamOffer,
  startHostingCinemaStream,
  stopHostingCinemaStream,
  subscribeIncomingCinemaStreamOffer,
  type IncomingCinemaStreamOffer,
} from '@/services/transfer/transferCoordinator';
import { formatByteSize } from '@/services/transfer/transferProtocol';
import {
  createMediaAssetRecord,
  loadMediaStorageSettings,
  saveMediaStorageSettings,
} from '@/services/media/sharedMediaManager';
import { formatAudioTime } from '@/services/audio/soundtrackCatalog';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2] as const;

function PrivateCinemaContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useSanctuaryTheme();
  const privateSpace = useOptionalPrivateSpace();
  const deviceId = privateSpace?.identity?.deviceId ?? 'local-device';
  const myRole = privateSpace?.identity?.role === 'paired' ? 'paired' : 'primary';

  const [library, setLibrary] = useState<CinemaLibraryItem[]>([]);
  const [selectedItem, setSelectedItem] = useState<CinemaLibraryItem | null>(null);
  const [folderLabel, setFolderLabel] = useState('Movies/Arya Cinema');
  const [importing, setImporting] = useState(false);
  const [cinemaMode, setCinemaMode] = useState<CinemaMode>('watch_alone');
  const [landscapeOn, setLandscapeOn] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [srtCues, setSrtCues] = useState<SrtCue[]>([]);
  const [srtEnabled, setSrtEnabled] = useState(true);
  const [syncStatusMsg, setSyncStatusMsg] = useState<string>('Watch Separately (Local Mode)');
  const [proxyStreamUrl, setProxyStreamUrl] = useState<string | null>(null);
  const [incomingStream, setIncomingStream] = useState<IncomingCinemaStreamOffer | null>(null);
  const [hostingStreamId, setHostingStreamId] = useState<string | null>(null);
  const [remoteStreamMeta, setRemoteStreamMeta] = useState<{
    streamId: string;
    title: string;
    byteSize: number;
    sha256Hex: string;
  } | null>(null);
  const [subTracks, setSubTracks] = useState<SubtitleTrack[]>([]);
  const [audioTracks, setAudioTracks] = useState<AudioTrack[]>([]);

  const activeMediaIdentity = useMemo(
    () =>
      selectedItem
        ? {
            sha256Hex: selectedItem.sha256Hex,
            byteSize: selectedItem.byteSize,
            title: selectedItem.title,
          }
        : remoteStreamMeta,
    [remoteStreamMeta, selectedItem],
  );

  const videoViewRef = useRef<VideoView | null>(null);
  const seenCmdIdsRef = useRef<Set<string>>(new Set());
  const sessionRef = useRef<CinemaSessionState | null>(null);
  const lastCorrectionAtRef = useRef(0);
  const seqRef = useRef(1);

  const playerSource = proxyStreamUrl || selectedItem?.localUri || null;
  const player = useVideoPlayer(playerSource, (p) => {
    p.loop = false;
    p.preservesPitch = true;
    p.timeUpdateEventInterval = 0.5;
  });

  useEffect(() => {
    void loadCinemaLibrary().then(async (items) => {
      setLibrary(items);
      const checked = await verifyAndRelinkCinemaLibrary(deviceId);
      setLibrary(checked);
    });
    void loadMediaStorageSettings().then((s) => setFolderLabel(s.destinationLabel));
    const unsubOffer = subscribeIncomingCinemaStreamOffer(setIncomingStream);
    void requestActiveCinemaStreamOffer();
    return () => {
      unsubOffer();
      void AaruAudioSystem.setScreenOrientation('unspecified');
      void AaruAudioSystem.stopLoopbackMediaProxy('cinema-active');
    };
  }, [deviceId]);

  useEventListener(player, 'statusChange', ({ status, error }) => {
    if (status === 'error') {
      setPlaybackError(
        error?.message ||
          'Unsupported video codec, DRM protection, or moved file in phone storage.',
      );
    } else if (status === 'readyToPlay') {
      setPlaybackError(null);
      setDurationSec(player.duration || selectedItem?.durationSec || 0);
      setSubTracks(player.availableSubtitleTracks ?? []);
      setAudioTracks(player.availableAudioTracks ?? []);
      if (selectedItem && selectedItem.resumePositionSec > 2 && currentTimeSec < 1) {
        player.currentTime = selectedItem.resumePositionSec;
      }
    }
  });

  useEventListener(player, 'playingChange', ({ isPlaying: nextPlaying }) => {
    setIsPlaying(nextPlaying);
    if (nextPlaying) beginForegroundAudio();
  });

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    setCurrentTimeSec(currentTime);
    setDurationSec((prev) => (player.duration > 0 ? player.duration : prev));
  });

  // Persist per-device resume position smoothly
  useEffect(() => {
    if (!selectedItem || currentTimeSec < 1) return;
    const id = setTimeout(() => {
      setLibrary((prev) => {
        const next = prev.map((it) =>
          it.id === selectedItem.id ? { ...it, resumePositionSec: Math.round(currentTimeSec) } : it,
        );
        void saveCinemaLibrary(next);
        return next;
      });
    }, 2500);
    return () => clearTimeout(id);
  }, [currentTimeSec, selectedItem]);

  // Listen for inbound shared Cinema commands via existing encrypted shared records
  useEffect(() => {
    if (cinemaMode === 'watch_alone' || !activeMediaIdentity) return;
    const latest = (privateSpace?.sharedRecords ?? [])
      .filter((r) => r.recordType === 'cinema_session' && !r.deletedAt && r.data)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
    if (!latest?.data) return;

    const remoteCmd = latest.data.command as CinemaPlaybackCommand | undefined;
    if (!remoteCmd || remoteCmd.senderDeviceId === deviceId) return;

    const matchCheck = verifyCinemaMediaMatch(
      { sha256Hex: activeMediaIdentity.sha256Hex, byteSize: activeMediaIdentity.byteSize },
      { sha256Hex: remoteCmd.mediaSha256, byteSize: Number(latest.data.mediaByteSize ?? 0) },
    );
    if (!matchCheck.matched) {
      setSyncStatusMsg(`Paused Together Mode: ${matchCheck.reason}`);
      return;
    }

    const nowSharedMs = privateSpace?.getTrustedNowMs?.() ?? Date.now();
    if (!sessionRef.current || sessionRef.current.sessionId !== remoteCmd.sessionId) {
      sessionRef.current = {
        sessionId: remoteCmd.sessionId,
        epoch: remoteCmd.epoch - 1,
        seq: 0,
        hostDeviceId: remoteCmd.senderDeviceId,
        mode: cinemaMode,
        mediaSha256: activeMediaIdentity.sha256Hex,
        mediaByteSize: activeMediaIdentity.byteSize,
        mediaTitle: activeMediaIdentity.title,
        isPlaying: false,
        anchorMediaTimeSec: 0,
        anchorSharedTimeMs: nowSharedMs,
        playbackRate: 1,
        bufferingDeviceId: null,
        participantStatus: { [deviceId]: 'Ready' },
        leaseExpiresAtMs: nowSharedMs + 4 * 3600_000,
        updatedAtMs: nowSharedMs,
      };
    }

    const result = acceptCinemaCommand(
      sessionRef.current,
      remoteCmd,
      nowSharedMs,
      seenCmdIdsRef.current,
    );
    if (!result.accepted) return;
    sessionRef.current = result.nextSession;

    if (remoteCmd.type === 'PLAY') {
      const drift = evaluateCinemaDrift({
        session: result.nextSession,
        localCurrentTimeSec: player.currentTime,
        sharedNowMs: nowSharedMs,
        lastCorrectionAtMs: lastCorrectionAtRef.current,
        nowLocalMs: Date.now(),
        rateAdjustmentSupported: true,
      });
      if (drift.action === 'hard_seek') {
        player.currentTime = drift.targetMediaTimeSec;
        lastCorrectionAtRef.current = Date.now();
      } else if (drift.action === 'gentle_rate') {
        player.playbackRate = drift.suggestedRate;
        lastCorrectionAtRef.current = Date.now();
      } else {
        player.playbackRate = result.nextSession.playbackRate;
      }
      player.play();
      setSyncStatusMsg('Synced Playback Active (Together)');
    } else if (remoteCmd.type === 'PAUSE') {
      player.pause();
      player.currentTime = remoteCmd.targetMediaTimeSec;
      setSyncStatusMsg('Partner paused playback');
    } else if (remoteCmd.type === 'SEEK') {
      player.currentTime = remoteCmd.targetMediaTimeSec;
      lastCorrectionAtRef.current = Date.now();
    } else if (remoteCmd.type === 'SET_RATE') {
      player.playbackRate = remoteCmd.playbackRate;
      setPlaybackRate(remoteCmd.playbackRate);
    }
  }, [activeMediaIdentity, cinemaMode, deviceId, player, privateSpace]);

  const emitSyncedCommand = useCallback(
    async (type: CinemaPlaybackCommand['type'], targetTimeSec: number, rate = playbackRate) => {
      if (cinemaMode === 'watch_alone' || !activeMediaIdentity || !privateSpace?.upsertSharedFeature) return;
      const nowSharedMs = privateSpace.getTrustedNowMs();
      const nextSeq = seqRef.current + 1;
      seqRef.current = nextSeq;
      const cmd: CinemaPlaybackCommand = {
        commandId: Crypto.randomUUID(),
        sessionId: `cinema:${activeMediaIdentity.sha256Hex.slice(0, 16)}`,
        epoch: 1,
        seq: nextSeq,
        senderDeviceId: deviceId,
        type,
        targetMediaTimeSec: Math.max(0, targetTimeSec),
        effectiveSharedTimeMs: nowSharedMs + 320,
        playbackRate: rate,
        mediaSha256: activeMediaIdentity.sha256Hex,
        createdAtMs: nowSharedMs,
        expiresAtMs: nowSharedMs + 15_000,
      };
      seenCmdIdsRef.current.add(cmd.commandId);
      await privateSpace.upsertSharedFeature('cinema_session', cmd.sessionId, {
        command: cmd,
        mediaByteSize: activeMediaIdentity.byteSize,
        mediaTitle: activeMediaIdentity.title,
      });
    },
    [activeMediaIdentity, cinemaMode, deviceId, playbackRate, privateSpace],
  );

  const handleChooseFolder = async () => {
    const picked = await pickSafCinemaDestinationFolder();
    if (!picked.granted || !picked.treeUri) return;
    await saveMediaStorageSettings({
      destinationTreeUri: picked.treeUri,
      destinationLabel: picked.label,
    });
    setFolderLabel(picked.label);
  };

  const handleImportMovie = async () => {
    const picked = await DocumentPicker.getDocumentAsync({
      type: 'video/*',
      copyToCacheDirectory: false,
    });
    if (picked.canceled || !picked.assets[0]) return;
    const f = picked.assets[0];
    setImporting(true);
    try {
      const added = await addLocalVideoToCinemaLibrary({
        uri: f.uri,
        fileName: f.name,
        mimeType: f.mimeType,
        deviceId,
        ownerRole: myRole,
      });
      const updated = await loadCinemaLibrary();
      setLibrary(updated);
      setSelectedItem(added);
      setPlaybackError(null);
      setProxyStreamUrl(null);
    } catch (err) {
      Alert.alert('Import Error', err instanceof Error ? err.message : 'Unable to add video.');
    } finally {
      setImporting(false);
    }
  };

  const handleImportSrt = async () => {
    const picked = await DocumentPicker.getDocumentAsync({
      type: ['application/x-subrip', 'text/plain', 'text/vtt', '*/*'],
      copyToCacheDirectory: true,
    });
    if (picked.canceled || !picked.assets[0]) return;
    const f = picked.assets[0];
    const raw = await FileSystem.readAsStringAsync(f.uri).catch(() => '');
    const cues = parseSubtitleContent(raw, f.name);
    if (cues.length === 0) {
      Alert.alert('Subtitles', 'No valid .SRT, .VTT, or .ASS/.SSA subtitle lines found in that file.');
      return;
    }
    setSrtCues(cues);
    setSrtEnabled(true);
    if (selectedItem) {
      const next = library.map((x) =>
        x.id === selectedItem.id ? { ...x, subtitleUri: f.uri, subtitleFileName: f.name } : x,
      );
      setLibrary(next);
      await saveCinemaLibrary(next);
    }
  };

  const handleRelinkVideo = async (item: CinemaLibraryItem) => {
    const picked = await DocumentPicker.getDocumentAsync({ type: 'video/*', copyToCacheDirectory: false });
    if (picked.canceled || !picked.assets[0]) return;
    const f = picked.assets[0];
    const next = await relinkCinemaLibraryItem(item.id, f.uri, deviceId, f.name);
    setLibrary(next);
    const refreshed = next.find((x) => x.id === item.id) ?? null;
    if (refreshed) setSelectedItem(refreshed);
  };

  const handleRemoveLibraryEntry = (item: CinemaLibraryItem) => {
    Alert.alert(
      'Remove from Cinema Library',
      `Remove "${item.title}" from this list? Your actual video file in phone storage will NOT be deleted.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove Entry Only',
          onPress: async () => {
            const next = library.filter((x) => x.id !== item.id);
            setLibrary(next);
            await saveCinemaLibrary(next);
            if (selectedItem?.id === item.id) {
              setSelectedItem(null);
            }
          },
        },
      ],
    );
  };

  const handleSendToPartner = async (item: CinemaLibraryItem) => {
    const authors = Object.values(privateSpace?.authorsByDeviceId ?? {});
    const partner = authors.find((a) => a.deviceId !== deviceId);
    if (!partner) {
      Alert.alert('Pair Required', 'Link both phones first to transfer movies via Arya Media Bridge.');
      return;
    }
    const extFromUri = /\.([a-z0-9]{2,5})(?:\?|$)/i.exec(item.localUri)?.[1]?.toLowerCase();
    const ext =
      extFromUri ||
      (item.mimeType.includes('matroska') ? 'mkv' : item.mimeType.includes('webm') ? 'webm' : item.mimeType.includes('quicktime') ? 'mov' : 'mp4');
    const asset = createMediaAssetRecord({
      assetId: item.assetId,
      ownerRole: myRole,
      deviceId,
      localUri: item.localUri,
      fileName: `${item.title}.${ext}`,
      mimeType: item.mimeType,
      byteSize: item.byteSize,
      sha256Hex: item.sha256Hex,
      durationMs: item.durationSec * 1000,
      storageDescriptor: 'external_saf',
      sharingState: 'shared',
      feature: 'cinema',
    });
    const session = await createOutgoingMediaTransfer({
      asset,
      senderDeviceId: deviceId,
      recipientDeviceId: partner.deviceId,
      feature: 'cinema',
      transportHint: {
        localWifiReachable: Boolean(await AaruAudioSystem.getLocalWifiIpAddress()),
        webrtcDirectAvailable: true,
        turnRelayAvailable: true,
        vaultRelayAvailable: item.byteSize <= 45 * 1024 * 1024,
      },
    });
    void kickMediaBridgeQueue(session.transferId);
    router.push('/transfer-manager' as never);
  };

  const handleToggleHostLiveStream = async () => {
    if (!selectedItem) return;
    if (hostingStreamId) {
      await stopHostingCinemaStream(hostingStreamId);
      setHostingStreamId(null);
      setSyncStatusMsg('Stopped Live Stream Host');
      return;
    }
    const sid = `stream-${selectedItem.sha256Hex.slice(0, 14)}`;
    const ok = await startHostingCinemaStream({
      streamId: sid,
      uri: selectedItem.localUri,
      title: selectedItem.title,
      mimeType: selectedItem.mimeType,
      byteSize: selectedItem.byteSize,
      sha256Hex: selectedItem.sha256Hex,
    });
    if (ok) {
      setHostingStreamId(sid);
      setCinemaMode('streaming_sync');
      setSyncStatusMsg('Hosting Live Encrypted Stream (Partner Can Join)');
    } else {
      Alert.alert('Pairing Required', 'Connect both phones first to host a live video stream.');
    }
  };

  const handleJoinRemoteStream = async (offer: IncomingCinemaStreamOffer) => {
    const url = await connectToCinemaRemoteStream(offer);
    if (!url) {
      Alert.alert('Stream Unavailable', 'Native Android range proxy requires the Android native build.');
      return;
    }
    setSelectedItem(null);
    setRemoteStreamMeta({
      streamId: offer.streamId,
      title: offer.title,
      byteSize: offer.byteSize,
      sha256Hex: offer.sha256Hex,
    });
    setProxyStreamUrl(url);
    setCinemaMode('streaming_sync');
    setSyncStatusMsg(`Long-Distance Stream Ready (${offer.lanHost ? 'WebRTC P2P / LAN / Relay' : 'WebRTC P2P / Relay'})`);
    setPlaybackError(null);
  };

  const handleEnableLoopbackProxy = async (item: CinemaLibraryItem) => {
    const url = await AaruAudioSystem.startLoopbackMediaProxy({
      proxyId: 'cinema-active',
      uriStr: item.localUri,
      mimeType: item.mimeType,
      totalBytes: item.byteSize,
      token: Crypto.randomUUID(),
    });
    if (url) {
      setProxyStreamUrl(url);
      setSyncStatusMsg('Local Range Stream Proxy Active (Seekable Chunk Mode)');
    }
  };

  const activeCue = useMemo(
    () => (srtEnabled ? findActiveSubtitleCue(srtCues, currentTimeSec) : null),
    [currentTimeSec, srtCues, srtEnabled],
  );

  const toggleFullscreen = async () => {
    const nextLand = !landscapeOn;
    setLandscapeOn(nextLand);
    await AaruAudioSystem.setScreenOrientation(nextLand ? 'landscape' : 'unspecified');
    if (nextLand) {
      void videoViewRef.current?.enterFullscreen().catch(() => undefined);
    }
  };

  const bgColors: readonly [string, string, string] = theme.isLight
    ? ['#FFF9FC', '#F8EEF8', '#F2E4F4']
    : ['#120420', '#23083A', '#090212'];

  return (
    <LinearGradient colors={bgColors} style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, 12) + 6, paddingBottom: Math.max(insets.bottom, 16) + 28 },
        ]}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as never))}
            style={[styles.iconBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
          >
            <Ionicons name="chevron-back" size={20} color={theme.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[styles.eyebrow, { color: theme.goldAccent }]}>MOVIES & ANIME · PHONE STORAGE</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Private Cinema</Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push('/transfer-manager' as never)}
            style={[styles.iconBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
            accessibilityLabel="Open Transfer Manager"
          >
            <Ionicons name="swap-vertical-outline" size={18} color={theme.goldAccent} />
          </TouchableOpacity>
        </View>

        {/* Storage Folder Policy Bar */}
        <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
          <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
            Destination Folder: <Text style={{ color: theme.textPrimary, fontWeight: '700' }}>{folderLabel}</Text>
          </Text>
          <View style={styles.btnRow}>
            <TouchableOpacity
              onPress={() => void handleChooseFolder()}
              style={[styles.smallBtn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
            >
              <Text style={[styles.smallBtnTxt, { color: theme.accentPrimary }]}>Choose Folder (SAF)</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => void handleImportMovie()}
              disabled={importing}
              style={[styles.smallBtn, { backgroundColor: theme.goldAccent, borderColor: theme.goldAccent }]}
            >
              {importing ? (
                <ActivityIndicator size="small" color="#1C0726" />
              ) : (
                <Text style={[styles.smallBtnTxt, { color: '#1C0726' }]}>+ Add Video File</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {incomingStream && !proxyStreamUrl ? (
          <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.goldAccent }]}>
            <Text style={[styles.itemTitle, { color: theme.goldAccent }]} numberOfLines={1}>
              Partner Stream Invite: {incomingStream.title}
            </Text>
            <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
              Size: {formatByteSize(incomingStream.byteSize)} · Streams directly via encrypted LAN or Signal P2P range proxy without storing full movie.
            </Text>
            <View style={styles.btnRow}>
              <TouchableOpacity
                onPress={() => void handleJoinRemoteStream(incomingStream)}
                style={[styles.smallBtn, { backgroundColor: theme.accentGradient[0], borderColor: theme.accentGradient[0] }]}
              >
                <Ionicons name="radio" size={14} color="#FFF" />
                <Text style={[styles.smallBtnTxt, { color: '#FFF' }]}>Watch Live Stream</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setIncomingStream(null)}
                style={[styles.smallBtn, { borderColor: theme.borderSubtle }]}
              >
                <Text style={[styles.smallBtnTxt, { color: theme.textSecondary }]}>Dismiss</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {(selectedItem || proxyStreamUrl) && (
          <View style={[styles.playerCard, { borderColor: theme.borderStrong }]}>
            <View style={styles.videoWrap}>
              <VideoView
                ref={videoViewRef}
                player={player}
                style={styles.videoView}
                fullscreenOptions={{ enable: true }}
                nativeControls
                contentFit="contain"
              />
              {activeCue && (
                <View pointerEvents="none" style={styles.srtOverlay}>
                  <Text style={styles.srtText}>{activeCue.text}</Text>
                </View>
              )}
            </View>

            {playbackError && (
              <Text style={styles.errTxt}>
                {playbackError} (Unsupported codec, DRM protection, or permission lost.)
              </Text>
            )}

            <View style={styles.controlsPad}>
              <View style={styles.rowBetween}>
                <Text style={[styles.nowTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                  {selectedItem?.title ?? remoteStreamMeta?.title ?? 'Partner Live Stream'}
                </Text>
                <Text style={[styles.timeTxt, { color: theme.textSecondary }]}>
                  {formatAudioTime(currentTimeSec)} / {formatAudioTime(durationSec)}
                </Text>
              </View>

              <View style={styles.btnRow}>
                <TouchableOpacity
                  onPress={() => {
                    if (isPlaying) {
                      player.pause();
                      void emitSyncedCommand('PAUSE', player.currentTime);
                    } else {
                      player.play();
                      void emitSyncedCommand('PLAY', player.currentTime);
                    }
                  }}
                  style={[styles.smallBtn, { backgroundColor: theme.accentPrimary, borderColor: theme.accentPrimary }]}
                >
                  <Ionicons name={isPlaying ? 'pause' : 'play'} size={15} color="#FFF" />
                  <Text style={[styles.smallBtnTxt, { color: '#FFF' }]}>{isPlaying ? 'Pause' : 'Play'}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    const nextT = Math.max(0, player.currentTime - 10);
                    player.currentTime = nextT;
                    void emitSyncedCommand('SEEK', nextT);
                  }}
                  style={[styles.smallBtn, { borderColor: theme.borderSubtle }]}
                >
                  <Text style={[styles.smallBtnTxt, { color: theme.textPrimary }]}>-10s</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    const nextT = player.currentTime + 10;
                    player.currentTime = nextT;
                    void emitSyncedCommand('SEEK', nextT);
                  }}
                  style={[styles.smallBtn, { borderColor: theme.borderSubtle }]}
                >
                  <Text style={[styles.smallBtnTxt, { color: theme.textPrimary }]}>+10s</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    const idx = SPEED_OPTIONS.indexOf(playbackRate as (typeof SPEED_OPTIONS)[number]);
                    const nextRate = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
                    setPlaybackRate(nextRate);
                    player.playbackRate = nextRate;
                    void emitSyncedCommand('SET_RATE', player.currentTime, nextRate);
                  }}
                  style={[styles.smallBtn, { borderColor: theme.borderSubtle }]}
                >
                  <Text style={[styles.smallBtnTxt, { color: theme.goldAccent }]}>{playbackRate}x</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => void toggleFullscreen()}
                  style={[styles.smallBtn, { borderColor: theme.borderSubtle }]}
                >
                  <Ionicons name="expand-outline" size={14} color={theme.textPrimary} />
                </TouchableOpacity>
              </View>

              <View style={styles.btnRow}>
                <TouchableOpacity
                  onPress={() => void handleImportSrt()}
                  style={[styles.smallBtn, { borderColor: theme.accentBorder }]}
                >
                  <Text style={[styles.smallBtnTxt, { color: theme.accentPrimary }]}>
                    {selectedItem?.subtitleFileName ? `Sub: ${selectedItem.subtitleFileName}` : '+ Subtitles (.SRT/.ASS)'}
                  </Text>
                </TouchableOpacity>
                {subTracks.length > 0 && (
                  <TouchableOpacity
                    onPress={() => {
                      const nextIdx =
                        (subTracks.findIndex((t) => t.id === player.subtitleTrack?.id) + 1) %
                        (subTracks.length + 1);
                      player.subtitleTrack = nextIdx < subTracks.length ? subTracks[nextIdx] : null;
                    }}
                    style={[styles.smallBtn, { borderColor: theme.borderSubtle }]}
                  >
                    <Text style={[styles.smallBtnTxt, { color: theme.textSecondary }]}>
                      Sub Track ({player.subtitleTrack?.label ?? 'Off'})
                    </Text>
                  </TouchableOpacity>
                )}
                {audioTracks.length > 1 && (
                  <TouchableOpacity
                    onPress={() => {
                      const nextIdx =
                        (audioTracks.findIndex((t) => t.id === player.audioTrack?.id) + 1) %
                        audioTracks.length;
                      player.audioTrack = audioTracks[nextIdx];
                    }}
                    style={[styles.smallBtn, { borderColor: theme.borderSubtle }]}
                  >
                    <Text style={[styles.smallBtnTxt, { color: theme.textSecondary }]}>
                      Audio ({player.audioTrack?.language ?? 'Default'})
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              {selectedItem ? (
                <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
                  SHA-256: {selectedItem.sha256Hex.slice(0, 14)}… · {formatByteSize(selectedItem.byteSize)} · {selectedItem.width}×{selectedItem.height || '?'}
                </Text>
              ) : null}

              {/* Together Sync Bar */}
              <View style={[styles.syncBox, { borderColor: theme.borderSubtle }]}>
                <Text style={[styles.syncTxt, { color: theme.goldAccent }]}>{syncStatusMsg}</Text>
                <View style={styles.btnRow}>
                  {selectedItem ? (
                    <TouchableOpacity
                      onPress={() => {
                        setCinemaMode('downloaded_sync');
                        setSyncStatusMsg('Watch Together · Local Synced Copy Mode');
                      }}
                      style={[
                        styles.smallBtn,
                        {
                          borderColor: cinemaMode === 'downloaded_sync' ? '#34D399' : theme.borderSubtle,
                        },
                      ]}
                    >
                      <Text style={[styles.smallBtnTxt, { color: '#34D399' }]}>Together (Downloaded)</Text>
                    </TouchableOpacity>
                  ) : null}
                  {selectedItem ? (
                    <TouchableOpacity
                      onPress={() => void handleToggleHostLiveStream()}
                      style={[
                        styles.smallBtn,
                        {
                          borderColor: hostingStreamId ? '#F87171' : theme.accentPrimary,
                        },
                      ]}
                    >
                      <Text style={[styles.smallBtnTxt, { color: hostingStreamId ? '#F87171' : theme.accentPrimary }]}>
                        {hostingStreamId ? 'Stop Stream Host' : 'Host Live Stream'}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                  {selectedItem ? (
                    <TouchableOpacity
                      onPress={() => {
                        setCinemaMode('streaming_sync');
                        void handleEnableLoopbackProxy(selectedItem);
                      }}
                      style={[
                        styles.smallBtn,
                        {
                          borderColor: cinemaMode === 'streaming_sync' ? theme.accentPrimary : theme.borderSubtle,
                        },
                      ]}
                    >
                      <Text style={[styles.smallBtnTxt, { color: theme.accentPrimary }]}>Local Range Proxy</Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity
                    onPress={() => {
                      setCinemaMode('watch_alone');
                      setProxyStreamUrl(null);
                      setRemoteStreamMeta(null);
                      setSyncStatusMsg('Watch Separately (Local Mode)');
                    }}
                    style={[styles.smallBtn, { borderColor: theme.borderSubtle }]}
                  >
                    <Text style={[styles.smallBtnTxt, { color: theme.textSecondary }]}>Watch Alone</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </View>
        )}

        <Text style={[styles.sectionTitle, { color: theme.goldAccent }]}>
          YOUR PHONE LIBRARY ({library.length})
        </Text>
        {library.length === 0 ? (
          <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
              Tap "+ Add Video File" to select a movie or anime from phone storage without copying it into app private storage.
            </Text>
          </View>
        ) : (
          library.map((item) => (
            <View
              key={item.id}
              style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
            >
              <View style={styles.rowBetween}>
                <Text style={[styles.itemTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={{ fontSize: 11, fontWeight: '700', color: item.accessible ? '#34D399' : '#F87171' }}>
                  {item.accessible ? 'Ready' : 'Missing'}
                </Text>
              </View>
              <Text style={[styles.metaSmall, { color: theme.textSecondary }]}>
                {formatByteSize(item.byteSize)} · SHA {item.sha256Hex.slice(0, 10)}… · Resume {formatAudioTime(item.resumePositionSec)}
              </Text>
              <View style={styles.btnRow}>
                {item.accessible ? (
                  <TouchableOpacity
                    onPress={() => {
                      setSelectedItem(item);
                      setProxyStreamUrl(null);
                      setPlaybackError(null);
                    }}
                    style={[styles.smallBtn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
                  >
                    <Text style={[styles.smallBtnTxt, { color: theme.accentPrimary }]}>Play</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    onPress={() => void handleRelinkVideo(item)}
                    style={[styles.smallBtn, { borderColor: '#F59E0B' }]}
                  >
                    <Text style={[styles.smallBtnTxt, { color: '#F59E0B' }]}>Relink Moved File</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  onPress={() => void handleSendToPartner(item)}
                  style={[styles.smallBtn, { borderColor: theme.borderSubtle }]}
                >
                  <Text style={[styles.smallBtnTxt, { color: theme.goldAccent }]}>Send to Partner</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => handleRemoveLibraryEntry(item)}
                  style={[styles.smallBtn, { borderColor: 'rgba(248,113,113,0.4)' }]}
                >
                  <Text style={[styles.smallBtnTxt, { color: '#F87171' }]}>Remove</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </LinearGradient>
  );
}

export default function CinemaScreen() {
  return (
    <PrivateContentGate>
      <PrivateCinemaContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  title: { fontSize: 22, fontWeight: '800', fontFamily: SERIF },
  card: { padding: 14, borderRadius: 16, borderWidth: 1, gap: 8 },
  cardSub: { fontSize: 12.5, lineHeight: 18 },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  smallBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1 },
  smallBtnTxt: { fontSize: 12, fontWeight: '700' },
  playerCard: { borderRadius: 18, borderWidth: 1, overflow: 'hidden', backgroundColor: '#0A0212' },
  videoWrap: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000', position: 'relative' },
  videoView: { width: '100%', height: '100%' },
  srtOverlay: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 14,
    backgroundColor: 'rgba(0,0,0,0.68)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    alignItems: 'center',
  },
  srtText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '700', textAlign: 'center' },
  errTxt: { color: '#F87171', fontSize: 12, padding: 10, fontWeight: '600' },
  controlsPad: { padding: 12, gap: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  nowTitle: { fontSize: 15, fontWeight: '800', fontFamily: SERIF, flex: 1 },
  timeTxt: { fontSize: 11.5, fontWeight: '700' },
  metaSmall: { fontSize: 11 },
  syncBox: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, gap: 6 },
  syncTxt: { fontSize: 12, fontWeight: '700' },
  sectionTitle: { fontSize: 11, fontWeight: '800', letterSpacing: 1.3, marginTop: 4 },
  itemTitle: { fontSize: 14.5, fontWeight: '700', fontFamily: SERIF, flex: 1 },
});
