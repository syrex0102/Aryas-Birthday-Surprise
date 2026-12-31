import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import {
  RecordingPresets,
  createAudioPlayer,
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type AudioPlayer,
} from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import { beginForegroundAudio, pauseActiveForegroundAudio } from '@/context/AudioCoordinator';
import { requestWithPremiumPrompt } from '@/services/permissions/premiumPermissionPrompt';
import { EncryptedMediaViewer } from '@/components/features/EncryptedMediaViewer';
import PillSegmentedTabs from '@/components/ui/PillSegmentedTabs';
import { formatAudioTime } from '@/services/audio/soundtrackCatalog';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';
import { createMediaAssetRecord } from '@/services/media/sharedMediaManager';
import { createOutgoingMediaTransfer } from '@/services/transfer/aryaMediaBridge';
import { kickMediaBridgeQueue } from '@/services/transfer/transferCoordinator';
import { getSanctuaryPillPalette, useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { triggerGentleHaptic } from '@/utils/haptics';
import type { ChatAttachmentMeta, PairRole } from '@/services/sync/privateSpaceModel';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const KEEPSAKES_KEY = 'arya_voice_video_keepsakes_v1';
const MAX_VIDEO_BYTES = 45 * 1024 * 1024;

export interface PrivateKeepsakeItem {
  id: string;
  kind: 'voice' | 'video';
  title: string;
  durationSec: number;
  attachment: ChatAttachmentMeta;
  authorRole: PairRole;
  createdAt: string;
  synced?: boolean;
  localOnly?: boolean;
}

function KeepsakesContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useSanctuaryTheme();
  const pillPalette = getSanctuaryPillPalette(theme);
  const { runWithExternalActivity } = usePrivateAccess();
  const privateSpace = useOptionalPrivateSpace();

  const [tab, setTab] = useState<'voice' | 'video'>('voice');
  const [items, setItems] = useState<PrivateKeepsakeItem[]>([]);
  const [voiceTitle, setVoiceTitle] = useState('');
  const [recPaused, setRecPaused] = useState(false);
  const [stagedVoiceUri, setStagedVoiceUri] = useState<string | null>(null);
  const [stagedVoiceDurSec, setStagedVoiceDurSec] = useState(0);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [playPosSec, setPlayPosSec] = useState(0);
  const [viewingVideo, setViewingVideo] = useState<PrivateKeepsakeItem | null>(null);

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder);
  const playerRef = useRef<AudioPlayer | null>(null);
  const playPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [waveformsById, setWaveformsById] = useState<Record<string, number[]>>({});
  const [saveLocalOnly, setSaveLocalOnly] = useState(false);
  const [renamingItem, setRenamingItem] = useState<PrivateKeepsakeItem | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Load persisted keepsakes and merge remote decrypted voice/video keepsakes
  useEffect(() => {
    void AsyncStorage.getItem(KEEPSAKES_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as PrivateKeepsakeItem[];
        if (Array.isArray(parsed)) setItems(parsed);
      })
      .catch(() => undefined);
  }, []);

  const remoteItems = useMemo<PrivateKeepsakeItem[]>(() => {
    const out: PrivateKeepsakeItem[] = [];
    for (const r of privateSpace?.sharedRecords ?? []) {
      if (
        !r.deletedAt &&
        (r.recordType === 'voice_memory' ||
          r.recordType === 'video_memory' ||
          (r.recordType === 'time_capsule' && (r.id.startsWith('vm-') || r.id.startsWith('vid-')))) &&
        r.data &&
        typeof r.data.title === 'string' &&
        r.data.attachment
      ) {
        out.push({
          id: r.id,
          kind: r.data.kind === 'video' ? 'video' : 'voice',
          title: r.data.title,
          durationSec: typeof r.data.durationSec === 'number' ? r.data.durationSec : 0,
          attachment: r.data.attachment as ChatAttachmentMeta,
          authorRole: r.ownerRole,
          createdAt: typeof r.data.createdAt === 'string' ? r.data.createdAt : r.updatedAt,
          synced: true,
        });
      }
    }
    return out;
  }, [privateSpace?.sharedRecords]);

  const combined = useMemo(() => {
    const byId = new Map<string, PrivateKeepsakeItem>();
    for (const local of items) byId.set(local.id, local);
    for (const rem of remoteItems) byId.set(rem.id, rem);
    return Array.from(byId.values())
      .filter((i) => i.kind === tab)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [items, remoteItems, tab]);

  const stopVoicePlayback = () => {
    if (playPollRef.current) {
      clearInterval(playPollRef.current);
      playPollRef.current = null;
    }
    if (playerRef.current) {
      try {
        playerRef.current.pause();
        playerRef.current.remove();
      } catch {
        // Ignore teardown failure
      }
      playerRef.current = null;
    }
    setPlayingId(null);
    setPlayPosSec(0);
  };

  // Strict cleanup of microphone & audio player on screen unmount
  useEffect(() => {
    return () => {
      stopVoicePlayback();
      if (recState.isRecording) {
        void recorder.stop().catch(() => undefined);
      }
      void setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
        shouldPlayInBackground: true,
        interruptionMode: 'doNotMix',
      }).catch(() => undefined);
    };
  }, [recState.isRecording, recorder]);

  const persistLocalList = (updater: (prev: PrivateKeepsakeItem[]) => PrivateKeepsakeItem[]) => {
    setItems((prev) => {
      const next = updater(prev);
      void AsyncStorage.setItem(KEEPSAKES_KEY, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  };

  const handleStartRecord = async () => {
    stopVoicePlayback();
    const granted = await requestWithPremiumPrompt(
      'microphone',
      async () => (await getRecordingPermissionsAsync()).granted,
      async () => (await requestRecordingPermissionsAsync()).granted,
    );
    if (!granted) {
      Alert.alert(
        'Microphone Permission Needed',
        'Voice Memories uses your microphone only when you press Record. You can enable it in Settings anytime.',
      );
      return;
    }
    pauseActiveForegroundAudio();
    await setAudioModeAsync({
      allowsRecording: true,
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      interruptionMode: 'doNotMix',
    }).catch(() => undefined);
    await recorder.prepareToRecordAsync();
    recorder.record();
    setRecPaused(false);
    setStagedVoiceUri(null);
  };

  const handleTogglePauseRec = () => {
    if (recPaused) {
      recorder.record();
      setRecPaused(false);
    } else {
      recorder.pause();
      setRecPaused(true);
    }
  };

  const handleStopToPreview = async () => {
    const dur = Math.max(1, Math.round((recState.durationMillis ?? 0) / 1000));
    await recorder.stop();
    const uri = recorder.uri;
    setRecPaused(false);
    await setAudioModeAsync({
      allowsRecording: false,
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    }).catch(() => undefined);
    if (uri) {
      setStagedVoiceUri(uri);
      setStagedVoiceDurSec(dur);
    }
  };

  const handleDiscardStagedVoice = async () => {
    stopVoicePlayback();
    if (stagedVoiceUri) {
      await FileSystem.deleteAsync(stagedVoiceUri, { idempotent: true }).catch(() => undefined);
    }
    setStagedVoiceUri(null);
    setStagedVoiceDurSec(0);
    setVoiceTitle('');
  };

  const handleSaveVoiceMemory = async () => {
    if (!stagedVoiceUri) return;
    if (!privateSpace?.uploadEncryptedAttachmentFile) {
      Alert.alert('Vault Locked', 'Unlock your Private Vault before encrypting voice memories.');
      return;
    }
    setBusyMsg('Encrypting & uploading voice memory…');
    try {
      const att = await privateSpace.uploadEncryptedAttachmentFile({
        localUri: stagedVoiceUri,
        fileName: `voice-memory-${stagedVoiceDurSec}s.m4a`,
        mimeType: 'audio/m4a',
        isImage: false,
      });
      const id = `vm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const rec: PrivateKeepsakeItem = {
        id,
        kind: 'voice',
        title: voiceTitle.trim() || `Voice Note · ${formatAudioTime(stagedVoiceDurSec)}`,
        durationSec: stagedVoiceDurSec,
        attachment: { ...att, localUri: stagedVoiceUri },
        authorRole: privateSpace.identity?.role === 'paired' ? 'paired' : 'primary',
        createdAt: new Date().toISOString(),
        synced: false,
        localOnly: saveLocalOnly,
      };
      let synced = false;
      if (!saveLocalOnly) {
        try {
          await privateSpace.upsertSharedFeature('voice_memory', id, rec as unknown as Record<string, unknown>);
          synced = true;
        } catch {
          try {
            await privateSpace.upsertSharedFeature('time_capsule', id, rec as unknown as Record<string, unknown>);
            synced = true;
          } catch {
            synced = false;
          }
        }
      }
      persistLocalList((prev) => [{ ...rec, synced }, ...prev]);
      triggerGentleHaptic('success');
      setStagedVoiceUri(null);
      setStagedVoiceDurSec(0);
      setVoiceTitle('');
      if (!saveLocalOnly && !synced) {
        Alert.alert('Saved Locally', 'Encrypted locally, but server sync failed. Tap Sync when online.');
      }
    } catch (e) {
      Alert.alert('Save Failed', e instanceof Error ? e.message : 'Unable to save voice memory.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleSendViaBridge = async (item: PrivateKeepsakeItem) => {
    const devId = privateSpace?.identity?.deviceId;
    const myRole = privateSpace?.identity?.role === 'paired' ? 'paired' : 'primary';
    const partner = Object.values(privateSpace?.authorsByDeviceId ?? {}).find((a) => a.deviceId !== devId);
    if (!devId || !partner) {
      Alert.alert('Pairing Required', 'Connect both phones to send over Arya Media Bridge.');
      return;
    }
    const localUri =
      item.attachment.localUri ?? (await privateSpace?.downloadEncryptedAttachmentFile?.(item.attachment).catch(() => null));
    if (!localUri) {
      Alert.alert('File Unavailable', 'Load this keepsake on device before starting a direct transfer.');
      return;
    }
    const asset = createMediaAssetRecord({
      assetId: item.id,
      ownerRole: myRole,
      deviceId: devId,
      localUri,
      fileName: item.attachment.fileName || `${item.title}.${item.kind === 'video' ? 'mp4' : 'm4a'}`,
      mimeType: item.attachment.mimeType || (item.kind === 'video' ? 'video/mp4' : 'audio/m4a'),
      byteSize: item.attachment.sizeBytes ?? 0,
      durationMs: item.durationSec * 1000,
      storageDescriptor: 'app_sandbox',
      sharingState: 'shared',
      feature: 'voice_memories',
    });
    const session = await createOutgoingMediaTransfer({
      asset,
      senderDeviceId: devId,
      recipientDeviceId: partner.deviceId,
      feature: 'voice_memories',
    });
    void kickMediaBridgeQueue(session.transferId);
    router.push('/transfer-manager' as never);
  };

  const handleRenameSubmit = async () => {
    if (!renamingItem || !renameDraft.trim()) return;
    const cleanTitle = renameDraft.trim().slice(0, 60);
    const updated = { ...renamingItem, title: cleanTitle };
    persistLocalList((prev) => prev.map((x) => (x.id === renamingItem.id ? updated : x)));
    setRenamingItem(null);
    if (!updated.localOnly && privateSpace?.upsertSharedFeature) {
      await privateSpace
        .upsertSharedFeature(
          updated.kind === 'video' ? 'video_memory' : 'voice_memory',
          updated.id,
          updated as unknown as Record<string, unknown>,
        )
        .catch(() => undefined);
    }
  };

  const handlePlayVoiceItem = async (id: string, uriOrMeta: string | ChatAttachmentMeta) => {
    if (playingId === id && playerRef.current) {
      if (playerRef.current.playing) playerRef.current.pause();
      else playerRef.current.play();
      return;
    }
    stopVoicePlayback();
    try {
      const uri =
        typeof uriOrMeta === 'string'
          ? uriOrMeta
          : uriOrMeta.localUri ?? (await privateSpace?.downloadEncryptedAttachmentFile(uriOrMeta));
      if (!uri) {
        Alert.alert('Unavailable', 'Could not decrypt this voice recording right now.');
        return;
      }
      const p = createAudioPlayer(uri);
      playerRef.current = p;
      beginForegroundAudio(() => stopVoicePlayback());
      p.play();
      setPlayingId(id);
      if (!waveformsById[id]) {
        void AaruAudioSystem.extractAudioWaveform(uri, 24).then((res: { bins: number[] } | null) => {
          if (res?.bins?.length) {
            setWaveformsById((prev) => ({ ...prev, [id]: res.bins }));
          }
        });
      }
      playPollRef.current = setInterval(() => {
        if (!playerRef.current) return;
        setPlayPosSec(playerRef.current.currentTime || 0);
        if (playerRef.current.duration > 0 && playerRef.current.currentTime >= playerRef.current.duration - 0.15) {
          stopVoicePlayback();
        }
      }, 250);
    } catch {
      Alert.alert('Playback Error', 'Unable to play this voice recording.');
    }
  };

  const handlePickOrRecordVideo = async (fromCamera: boolean) => {
    if (!privateSpace?.uploadEncryptedAttachmentFile) {
      Alert.alert('Vault Locked', 'Unlock your Private Vault before saving private videos.');
      return;
    }
    const res = await runWithExternalActivity('picker', async () => {
      const granted = fromCamera
        ? await requestWithPremiumPrompt(
            'camera',
            async () => (await ImagePicker.getCameraPermissionsAsync()).granted,
            async () => (await ImagePicker.requestCameraPermissionsAsync()).granted,
          )
        : (await ImagePicker.requestMediaLibraryPermissionsAsync()).granted;
      if (!granted) {
        Alert.alert('Permission Needed', `Allow ${fromCamera ? 'camera' : 'media library'} access for Video Memories.`);
        return null;
      }
      return fromCamera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['videos'], videoMaxDuration: 120, quality: 0.9 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], quality: 1 });
    });
    if (!res || res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    if ((asset.fileSize ?? 0) > MAX_VIDEO_BYTES) {
      Alert.alert('Video Too Large', 'Private video memories support files up to 45 MB.');
      return;
    }
    setBusyMsg('Encrypting & uploading private video…');
    try {
      const att = await privateSpace.uploadEncryptedAttachmentFile({
        localUri: asset.uri,
        fileName: asset.fileName ?? `video-memory-${Date.now()}.mp4`,
        mimeType: asset.mimeType ?? 'video/mp4',
        isImage: false,
      });
      const id = `vid-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const item: PrivateKeepsakeItem = {
        id,
        kind: 'video',
        title: `Video Memory · ${new Date().toLocaleDateString()}`,
        durationSec: Math.round((asset.duration ?? 0) / 1000),
        attachment: att,
        authorRole: privateSpace.identity?.role === 'paired' ? 'paired' : 'primary',
        createdAt: new Date().toISOString(),
        synced: false,
      };
      let synced = false;
      try {
        await privateSpace.upsertSharedFeature('video_memory', id, item as unknown as Record<string, unknown>);
        synced = true;
      } catch {
        try {
          await privateSpace.upsertSharedFeature('time_capsule', id, item as unknown as Record<string, unknown>);
          synced = true;
        } catch {
          synced = false;
        }
      }
      persistLocalList((prev) => [{ ...item, synced }, ...prev]);
      triggerGentleHaptic('success');
      if (!synced) Alert.alert('Saved Locally', 'Encrypted locally; tap Sync later when connected.');
    } catch (e) {
      Alert.alert('Upload Failed', e instanceof Error ? e.message : 'Unable to upload private video.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleDelete = (item: PrivateKeepsakeItem) => {
    Alert.alert('Delete Keepsake?', item.title, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          if (playingId === item.id) stopVoicePlayback();
          if (item.attachment.localUri) {
            void FileSystem.deleteAsync(item.attachment.localUri, { idempotent: true }).catch(() => undefined);
          }
          persistLocalList((prev) => prev.filter((x) => x.id !== item.id));
          void privateSpace?.deleteSharedFeature?.(item.kind === 'video' ? 'video_memory' : 'voice_memory', item.id).catch(() => undefined);
          void privateSpace?.deleteSharedFeature?.('time_capsule', item.id).catch(() => undefined);
        },
      },
    ]);
  };

  const bg: readonly [string, string, string] = theme.isLight
    ? [theme.backdropColors[0], theme.backdropColors[1], theme.backdropColors[2]]
    : ['#160528', '#290A3E', '#090212'];

  return (
    <LinearGradient colors={bg} style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, 12) + 6, paddingBottom: Math.max(insets.bottom, 16) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as never))}
            style={[styles.iconBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
          >
            <Ionicons name="chevron-back" size={21} color={theme.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[styles.eyebrow, { color: theme.accentPrimary }]}>ENCRYPTED AUDIO &amp; VIDEO VAULT</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Voice &amp; Video Keepsakes</Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push('/relationship-museum' as never)}
            style={[styles.iconBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
            accessibilityLabel="Open Relationship Museum"
          >
            <Ionicons name="sparkles-outline" size={18} color={theme.goldAccent} />
          </TouchableOpacity>
        </View>

        <PillSegmentedTabs
          value={tab}
          onChange={setTab}
          palette={pillPalette}
          height={42}
          accessibilityLabel="Keepsakes type"
          items={[
            { id: 'voice', label: 'Voice Memories' },
            { id: 'video', label: 'Video Memories' },
          ]}
        />

        {busyMsg ? (
          <View style={[styles.card, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder, flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
            <ActivityIndicator color={theme.accentPrimary} />
            <Text style={{ color: theme.accentChipText, fontSize: 12.5, fontWeight: '800' }}>{busyMsg}</Text>
          </View>
        ) : null}

        {tab === 'voice' ? (
          <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderStrong }]}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Record a Voice Memory</Text>
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
              Encrypted strictly inside your Private Vault. Never written to public audio folders.
            </Text>

            {stagedVoiceUri ? (
              <View style={{ gap: 10 }}>
                <TextInput
                  value={voiceTitle}
                  onChangeText={setVoiceTitle}
                  placeholder="Optional title (e.g. Goodnight message)"
                  placeholderTextColor={theme.placeholderText}
                  maxLength={60}
                  style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
                />
                <TouchableOpacity
                  onPress={() => setSaveLocalOnly((v) => !v)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 }}
                >
                  <Ionicons name={saveLocalOnly ? 'lock-closed' : 'cloud-done-outline'} size={14} color={theme.accentPrimary} />
                  <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '700' }}>
                    {saveLocalOnly ? 'Keep strictly on this device only (Private)' : 'Sync encrypted copy with partner'}
                  </Text>
                </TouchableOpacity>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity
                    onPress={() => void handlePlayVoiceItem('preview', stagedVoiceUri)}
                    style={[styles.btn, { backgroundColor: theme.accentSoftBg, flex: 1 }]}
                  >
                    <Ionicons name={playingId === 'preview' ? 'pause' : 'play'} size={16} color={theme.accentChipText} />
                    <Text style={{ color: theme.accentChipText, fontWeight: '800' }}>
                      Preview ({formatAudioTime(stagedVoiceDurSec)})
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => void handleDiscardStagedVoice()} style={[styles.btn, { backgroundColor: theme.dangerTint }]}>
                    <Text style={{ color: theme.dangerText, fontWeight: '700', paddingHorizontal: 10 }}>Discard</Text>
                  </TouchableOpacity>
                </View>
                <TouchableOpacity onPress={() => void handleSaveVoiceMemory()} style={[styles.btn, { backgroundColor: theme.accentGradient[0] }]}>
                  <Ionicons name="lock-closed" size={16} color={theme.textOnAccent} />
                  <Text style={{ color: theme.textOnAccent, fontWeight: '900' }}>Encrypt &amp; Save Memory</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={{ gap: 10 }}>
                <View style={styles.recRow}>
                  <Text style={[styles.clockTxt, { color: theme.textPrimary }]}>
                    {formatAudioTime((recState.durationMillis ?? 0) / 1000)}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                    {recState.isRecording ? (recPaused ? 'Paused' : 'Recording…') : 'Ready'}
                  </Text>
                </View>
                {!recState.isRecording ? (
                  <TouchableOpacity onPress={() => void handleStartRecord()} style={[styles.btn, { backgroundColor: theme.accentGradient[0] }]}>
                    <Ionicons name="mic" size={18} color={theme.textOnAccent} />
                    <Text style={{ color: theme.textOnAccent, fontWeight: '900' }}>Start Recording</Text>
                  </TouchableOpacity>
                ) : (
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <TouchableOpacity onPress={handleTogglePauseRec} style={[styles.btn, { backgroundColor: theme.surfaceInput, flex: 1 }]}>
                      <Text style={{ color: theme.textPrimary, fontWeight: '800' }}>{recPaused ? 'Resume' : 'Pause'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => void handleStopToPreview()} style={[styles.btn, { backgroundColor: '#F5D28A', flex: 1 }]}>
                      <Text style={{ color: '#1C0929', fontWeight: '900' }}>Stop &amp; Preview</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            )}
          </View>
        ) : (
          <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderStrong }]}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Add a Private Video Memory</Text>
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
              Videos load on tap via Signal-encrypted cache and stay hidden from your public device Gallery.
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity onPress={() => void handlePickOrRecordVideo(true)} style={[styles.btn, { backgroundColor: theme.accentGradient[0], flex: 1 }]}>
                <Ionicons name="videocam" size={17} color={theme.textOnAccent} />
                <Text style={{ color: theme.textOnAccent, fontWeight: '900' }}>Record</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => void handlePickOrRecordVideo(false)} style={[styles.btn, { backgroundColor: theme.accentSoftBg, borderWidth: 1, borderColor: theme.accentBorder, flex: 1 }]}>
                <Ionicons name="folder-open" size={17} color={theme.accentChipText} />
                <Text style={{ color: theme.accentChipText, fontWeight: '800' }}>Choose Video</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Saved List */}
        {combined.length === 0 ? (
          <View style={[styles.emptyBox, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <Ionicons name={tab === 'voice' ? 'mic-outline' : 'videocam-outline'} size={30} color={theme.goldAccent} />
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>No Saved {tab === 'voice' ? 'Voice' : 'Video'} Memories Yet</Text>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {combined.map((item) => {
              const activePlay = playingId === item.id;
              return (
                <View key={item.id} style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <TouchableOpacity
                      onPress={() =>
                        item.kind === 'voice'
                          ? void handlePlayVoiceItem(item.id, item.attachment)
                          : setViewingVideo(item)
                      }
                      style={[styles.playPill, { backgroundColor: theme.accentGradient[0] }]}
                    >
                      <Ionicons
                        name={item.kind === 'video' ? 'play' : activePlay ? 'pause' : 'play'}
                        size={18}
                        color={theme.textOnAccent}
                      />
                    </TouchableOpacity>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.cardTitle, { color: theme.textPrimary, fontSize: 15 }]} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={{ color: theme.textMuted, fontSize: 11.5 }}>
                        {item.kind === 'voice'
                          ? activePlay
                            ? `${formatAudioTime(playPosSec)} / ${formatAudioTime(item.durationSec)}`
                            : `${formatAudioTime(item.durationSec)} · ${item.localOnly ? 'Device Only' : 'Encrypted'}`
                          : 'Tap Play to decrypt & watch'}
                      </Text>
                      {item.kind === 'voice' && waveformsById[item.id]?.length ? (
                        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 18, marginTop: 4 }}>
                          {waveformsById[item.id].slice(0, 24).map((amp, wIdx) => (
                            <View
                              key={wIdx}
                              style={{
                                width: 3,
                                height: Math.max(4, Math.round(amp * 16)),
                                borderRadius: 1.5,
                                backgroundColor:
                                  activePlay && item.durationSec > 0 && wIdx / 24 <= playPosSec / item.durationSec
                                    ? theme.accentPrimary
                                    : theme.borderStrong,
                              }}
                            />
                          ))}
                        </View>
                      ) : null}
                    </View>
                    {activePlay && playerRef.current ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <TouchableOpacity
                          onPress={() => void playerRef.current?.seekTo(Math.max(0, (playerRef.current.currentTime || 0) - 5))}
                          style={{ paddingHorizontal: 6, paddingVertical: 4 }}
                        >
                          <Text style={{ color: theme.accentChipText, fontSize: 11, fontWeight: '800' }}>-5s</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => void playerRef.current?.seekTo(Math.max(0, (playerRef.current.currentTime || 0) + 5))}
                          style={{ paddingHorizontal: 6, paddingVertical: 4 }}
                        >
                          <Text style={{ color: theme.accentChipText, fontSize: 11, fontWeight: '800' }}>+5s</Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}
                    <TouchableOpacity
                      onPress={() => void handleSendViaBridge(item)}
                      style={{ paddingHorizontal: 4 }}
                      accessibilityLabel={`Send ${item.title} via Media Bridge`}
                    >
                      <Ionicons name="paper-plane-outline" size={16} color={theme.goldAccent} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        setRenamingItem(item);
                        setRenameDraft(item.title);
                      }}
                      style={{ paddingHorizontal: 4 }}
                      accessibilityLabel={`Rename ${item.title}`}
                    >
                      <Ionicons name="pencil-outline" size={16} color={theme.textSecondary} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => handleDelete(item)} accessibilityLabel={`Delete ${item.title}`}>
                      <Ionicons name="trash-outline" size={18} color={theme.dangerText} />
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Rename Modal */}
      <Modal visible={Boolean(renamingItem)} transparent animationType="fade" onRequestClose={() => setRenamingItem(null)}>
        <View style={[styles.modalBackdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <View style={[styles.videoCard, { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderStrong }]}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Rename Keepsake</Text>
            <TextInput
              value={renameDraft}
              onChangeText={setRenameDraft}
              placeholder="New title"
              placeholderTextColor={theme.placeholderText}
              maxLength={60}
              style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
            />
            <View style={{ flexDirection: 'row', gap: 8, width: '100%' }}>
              <TouchableOpacity onPress={() => setRenamingItem(null)} style={[styles.btn, { flex: 1, backgroundColor: theme.surfaceInput }]}>
                <Text style={{ color: theme.textSecondary, fontWeight: '700' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => void handleRenameSubmit()} style={[styles.btn, { flex: 1.4, backgroundColor: theme.accentGradient[0] }]}>
                <Text style={{ color: theme.textOnAccent, fontWeight: '800' }}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* On-Demand Video Player Modal (avoids eager heavy video decoding in lists) */}
      <Modal visible={Boolean(viewingVideo)} transparent animationType="fade" onRequestClose={() => setViewingVideo(null)}>
        <View style={[styles.modalBackdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <View style={[styles.videoCard, { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderStrong }]}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>{viewingVideo?.title}</Text>
            {viewingVideo ? (
              <EncryptedMediaViewer attachment={viewingVideo.attachment} kind="video" height={240} />
            ) : null}
            <TouchableOpacity onPress={() => setViewingVideo(null)} style={[styles.btn, { backgroundColor: theme.accentGradient[0], width: '100%' }]}>
              <Text style={{ color: theme.textOnAccent, fontWeight: '800' }}>Close Video</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

export default function KeepsakesScreen() {
  return (
    <PrivateContentGate sectionLabel="Voice & Video Keepsakes">
      <KeepsakesContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { fontSize: 23, fontWeight: '900', fontFamily: SERIF },
  card: { padding: 15, borderRadius: 20, borderWidth: 1, gap: 10 },
  cardTitle: { fontSize: 16.5, fontWeight: '800', fontFamily: SERIF },
  input: { width: '100%', height: 42, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, fontSize: 13.5 },
  recRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingVertical: 4 },
  clockTxt: { fontSize: 28, fontWeight: '900', fontVariant: ['tabular-nums'] },
  btn: { height: 42, borderRadius: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  emptyBox: { padding: 24, borderRadius: 22, borderWidth: 1, alignItems: 'center', gap: 10 },
  playPill: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  modalBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 18 },
  videoCard: { width: '100%', maxWidth: 380, borderRadius: 22, padding: 18, borderWidth: 1.5, gap: 12, alignItems: 'center' },
});
