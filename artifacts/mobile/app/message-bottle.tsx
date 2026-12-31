import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  RecordingPresets,
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import PrivateVaultImage from '@/modules/private-vault/PrivateVaultImage';
import { usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { pauseActiveForegroundAudio } from '@/context/AudioCoordinator';
import { EncryptedMediaViewer } from '@/components/features/EncryptedMediaViewer';
import PillSegmentedTabs from '@/components/ui/PillSegmentedTabs';
import { useExpansionFeatures } from '@/hooks/useExpansionFeatures';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { requestWithPremiumPrompt } from '@/services/permissions/premiumPermissionPrompt';
import { registerSharedMediaAsset } from '@/services/media/sharedMediaManager';
import {
  resolveBottleStatus,
  type BottleMessageItem,
  type BottleThemeId,
  type LinkedMemoryRef,
} from '@/services/features/expansionFeaturesModel';
import { getSanctuaryPillPalette, useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { triggerGentleHaptic } from '@/utils/haptics';
import type { ChatAttachmentMeta } from '@/services/sync/privateSpaceModel';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

const BOTTLE_THEMES: ReadonlyArray<{ id: BottleThemeId; label: string; color: string }> = [
  { id: 'ocean-drift', label: 'Sapphire Tide', color: '#38BDF8' },
  { id: 'starlit-shore', label: 'Starlit Shore', color: '#818CF8' },
  { id: 'rose-tide', label: 'Rose Current', color: '#F472B6' },
  { id: 'moon-cove', label: 'Silver Lagoon', color: '#F5D28A' },
];

function MessageBottleContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useSanctuaryTheme();
  const pillPalette = getSanctuaryPillPalette(theme);
  const { tier } = useAdaptivePerformance();
  const reduceMotion = useReducedMotion();
  const { galleryItems } = usePrivateContent();
  const privateSpace = useOptionalPrivateSpace();
  const {
    loaded,
    myRole,
    getTrustedNowMs,
    bottles,
    upsertBottle,
    openBottle,
    deleteBottle,
  } = useExpansionFeatures();

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder);

  const [tab, setTab] = useState<'inbox' | 'sent'>('inbox');
  const [composeOpen, setComposeOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [openingAnimItem, setOpeningAnimItem] = useState<BottleMessageItem | null>(null);
  const [viewing, setViewing] = useState<BottleMessageItem | null>(null);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [bottleTheme, setBottleTheme] = useState<BottleThemeId>('ocean-drift');
  const [schedulePreset, setSchedulePreset] = useState<'now' | 'tonight' | 'tomorrow' | '3d'>('now');
  const [pickedPhotoId, setPickedPhotoId] = useState<number | null>(null);
  const [linkedLetterNo, setLinkedLetterNo] = useState('');
  const [pickedMedia, setPickedMedia] = useState<{
    uri: string;
    fileName: string;
    mimeType: string;
    kind: 'photo' | 'voice';
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const corkAnim = useRef(new Animated.Value(0)).current;
  const trustedNowMs = getTrustedNowMs();

  useEffect(() => {
    return () => {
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

  useEffect(() => {
    if (!openingAnimItem) return;
    if (reduceMotion || tier === 'low') {
      const target = openingAnimItem;
      setOpeningAnimItem(null);
      setViewing(target);
      return;
    }
    let active = true;
    corkAnim.setValue(0);
    Animated.timing(corkAnim, {
      toValue: 1,
      duration: 720,
      useNativeDriver: true,
    }).start(() => {
      if (active) {
        const revealed = openingAnimItem;
        setOpeningAnimItem(null);
        setViewing(revealed);
      }
    });
    const safeTimer = setTimeout(() => {
      if (active) {
        setOpeningAnimItem((cur) => {
          if (cur) setViewing(cur);
          return null;
        });
      }
    }, 900);
    return () => {
      active = false;
      clearTimeout(safeTimer);
    };
  }, [corkAnim, openingAnimItem, reduceMotion, tier]);

  const visibleBottles = useMemo(
    () =>
      bottles
        .filter((b) => (tab === 'inbox' ? b.toRole === myRole && !b.isDraft : b.fromRole === myRole))
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)),
    [bottles, myRole, tab],
  );

  const resolvedUnlockIso = useMemo(() => {
    if (schedulePreset === 'now') return null;
    const d = new Date(trustedNowMs);
    if (schedulePreset === 'tonight') {
      d.setHours(21, 0, 0, 0);
      if (d.getTime() <= trustedNowMs + 60_000) d.setDate(d.getDate() + 1);
      return d.toISOString();
    }
    if (schedulePreset === 'tomorrow') {
      d.setDate(d.getDate() + 1);
      return d.toISOString();
    }
    d.setDate(d.getDate() + 3);
    return d.toISOString();
  }, [schedulePreset, trustedNowMs]);

  const resetComposer = () => {
    setEditingId(null);
    setTitle('');
    setBody('');
    setBottleTheme('ocean-drift');
    setSchedulePreset('now');
    setPickedPhotoId(null);
    setLinkedLetterNo('');
    setPickedMedia(null);
    setErrMsg(null);
  };

  const handleToggleVoiceRecord = async () => {
    if (recState.isRecording) {
      await recorder.stop();
      const uri = recorder.uri;
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
        shouldPlayInBackground: true,
        interruptionMode: 'doNotMix',
      }).catch(() => undefined);
      if (uri) {
        setPickedMedia({
          uri,
          fileName: `bottle-voice-${Date.now()}.m4a`,
          mimeType: 'audio/m4a',
          kind: 'voice',
        });
      }
      return;
    }
    const granted = await requestWithPremiumPrompt(
      'microphone',
      async () => (await getRecordingPermissionsAsync()).granted,
      async () => (await requestRecordingPermissionsAsync()).granted,
    );
    if (!granted) {
      setErrMsg('Microphone permission is required to record a short bottle voice note.');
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
  };

  const handlePickPhoto = async () => {
    setErrMsg(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setErrMsg('Allow photo permission to slip a photo into the bottle.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.88 });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    if ((asset.fileSize ?? 0) > 18 * 1024 * 1024) {
      setErrMsg('Choose a photo under 18 MB for Message in a Bottle.');
      return;
    }
    setPickedMedia({
      uri: asset.uri,
      fileName: asset.fileName ?? `bottle-photo-${Date.now()}.jpg`,
      mimeType: asset.mimeType ?? 'image/jpeg',
      kind: 'photo',
    });
  };

  const handleSendBottle = async (asDraft: boolean) => {
    if (!title.trim()) {
      setErrMsg('Give this bottle a short tide label.');
      return;
    }
    if (!asDraft && !body.trim() && !pickedPhotoId && !pickedMedia) {
      setErrMsg('Write a note or tuck a photo / voice recording inside.');
      return;
    }
    setSubmitting(true);
    setErrMsg(null);
    try {
      let mediaAttachment: ChatAttachmentMeta | null = null;
      let mediaKind: 'photo' | 'voice' | null = null;
      if (pickedMedia) {
        if (!privateSpace?.uploadEncryptedAttachmentFile) {
          throw new Error('Unlock your Private Vault before attaching encrypted media.');
        }
        mediaAttachment = await privateSpace.uploadEncryptedAttachmentFile({
          localUri: pickedMedia.uri,
          fileName: pickedMedia.fileName,
          mimeType: pickedMedia.mimeType,
          isImage: pickedMedia.kind === 'photo',
        });
        mediaKind = pickedMedia.kind;
        await registerSharedMediaAsset({
          kind: pickedMedia.kind === 'photo' ? 'photo' : 'audio',
          title: title.trim(),
          fileName: pickedMedia.fileName,
          mimeType: pickedMedia.mimeType,
          byteSize: mediaAttachment.sizeBytes ?? 0,
          sha256: '',
          deviceId: privateSpace.identity?.deviceId ?? 'local',
          localUri: pickedMedia.uri,
          storageMode: 'app_private_vault',
        }).catch(() => undefined);
      }

      let linkedMemory: LinkedMemoryRef | null = null;
      const letterIdNum = Number(linkedLetterNo.trim());
      if (Number.isInteger(letterIdNum) && letterIdNum >= 1 && letterIdNum <= 1550) {
        linkedMemory = {
          kind: 'letter',
          id: String(letterIdNum),
          label: `Love Letter #${letterIdNum}`,
        };
      }

      const res = await upsertBottle({
        id: editingId ?? undefined,
        title: title.trim(),
        body: body.trim(),
        bottleTheme,
        photoId: pickedPhotoId,
        mediaAttachment,
        mediaKind,
        linkedMemory,
        unlockAtIso: resolvedUnlockIso,
        isDraft: asDraft,
      });

      triggerGentleHaptic('success');
      resetComposer();
      setComposeOpen(false);
      setTab('sent');
      setToast(
        asDraft
          ? 'Bottle saved as draft ✓'
          : res.synced
            ? 'Bottle drifted across & synced ✓'
            : 'Saved offline — queued for delivery when online',
      );
      setTimeout(() => setToast(null), 2800);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Unable to send bottle.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenTap = async (item: BottleMessageItem) => {
    const status = resolveBottleStatus(item, myRole, trustedNowMs);
    if (status === 'scheduled') {
      const unlockStr = item.unlockAtIso
        ? new Date(item.unlockAtIso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
        : 'scheduled tide';
      Alert.alert('Cork Sealed', `This bottle washes ashore at ${unlockStr}.`);
      return;
    }
    if (status === 'available' || status === 'opened') {
      if (item.toRole === myRole && !item.openedAtIso) {
        await openBottle(item);
      }
      setOpeningAnimItem(item);
      return;
    }
    setViewing(item);
  };

  const bg: readonly [string, string, string] = theme.isLight
    ? [theme.backdropColors[0], theme.backdropColors[1], theme.backdropColors[2]]
    : ['#071329', '#190B36', '#050212'];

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
            <Text style={[styles.eyebrow, { color: '#7DD3FC' }]}>PRIVATE TIDES BETWEEN US</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Message in a Bottle</Text>
          </View>
          <TouchableOpacity
            onPress={() => {
              resetComposer();
              setComposeOpen(true);
            }}
            style={[styles.addBtn, { backgroundColor: theme.accentGradient[0] }]}
          >
            <Ionicons name="wine-outline" size={16} color={theme.textOnAccent} />
            <Text style={{ color: theme.textOnAccent, fontSize: 12.5, fontWeight: '900' }}>Cast</Text>
          </TouchableOpacity>
        </View>

        <PillSegmentedTabs
          value={tab}
          onChange={setTab}
          palette={pillPalette}
          height={42}
          accessibilityLabel="Message in a Bottle views"
          items={[
            { id: 'inbox', label: 'Washed Ashore' },
            { id: 'sent', label: 'Cast By You' },
          ]}
        />

        {toast ? (
          <View style={[styles.toast, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
            <Text style={{ color: theme.accentChipText, fontSize: 12, fontWeight: '800' }}>{toast}</Text>
          </View>
        ) : null}

        {!loaded ? (
          <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <Text style={{ color: theme.textSecondary }}>Checking shoreline…</Text>
          </View>
        ) : visibleBottles.length === 0 ? (
          <View style={[styles.emptyBox, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <Ionicons name="sparkles-outline" size={30} color="#7DD3FC" />
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Shoreline Quiet Right Now</Text>
            <Text style={{ color: theme.textSecondary, fontSize: 13, textAlign: 'center', lineHeight: 19 }}>
              Seal a whispered note, voice recording, or snapshot and cast it across to {myRole === 'primary' ? 'Arya' : 'Anup'}.
            </Text>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {visibleBottles.map((b) => {
              const status = resolveBottleStatus(b, myRole, trustedNowMs);
              const th = BOTTLE_THEMES.find((x) => x.id === b.bottleTheme) ?? BOTTLE_THEMES[0];
              return (
                <TouchableOpacity
                  key={b.id}
                  onPress={() => void handleOpenTap(b)}
                  style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: th.color }]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <Text style={[styles.cardTitle, { color: theme.textPrimary, flex: 1 }]} numberOfLines={1}>
                      {b.title}
                    </Text>
                    <View style={[styles.pill, { backgroundColor: `${th.color}24` }]}>
                      <Text style={{ color: th.color, fontSize: 10.5, fontWeight: '900' }}>
                        {status.toUpperCase()}
                      </Text>
                    </View>
                  </View>
                  <Text style={{ color: theme.textMuted, fontSize: 11.5 }}>
                    {status === 'opened' && b.openedAtIso
                      ? `Opened ${new Date(b.openedAtIso).toLocaleDateString()}`
                      : status === 'delivered'
                        ? 'Delivered safely to partner device'
                        : status === 'scheduled' && b.unlockAtIso
                          ? `Drifting until ${new Date(b.unlockAtIso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`
                          : 'Tap to uncork bottle'}
                  </Text>
                  {b.fromRole === myRole ? (
                    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 14 }}>
                      <TouchableOpacity
                        onPress={() =>
                          Alert.alert('Delete Bottle?', b.title, [
                            { text: 'Cancel', style: 'cancel' },
                            { text: 'Delete', style: 'destructive', onPress: () => void deleteBottle(b.id) },
                          ])
                        }
                      >
                        <Text style={{ color: theme.dangerText, fontSize: 12, fontWeight: '700' }}>Delete</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Lightweight Cork Unseal Overlay */}
      <Modal visible={Boolean(openingAnimItem)} transparent animationType="fade">
        <View style={[styles.backdrop, { backgroundColor: 'rgba(5, 3, 18, 0.9)' }]}>
          <Animated.View
            style={[
              styles.unsealCard,
              {
                transform: [
                  {
                    scale: corkAnim.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.05] }),
                  },
                ],
                opacity: corkAnim.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }),
              },
            ]}
          >
            <Ionicons name="sparkles" size={44} color="#7DD3FC" />
            <Text style={{ color: '#FFF', fontFamily: SERIF, fontSize: 19, fontWeight: '900' }}>
              Uncorking Bottle…
            </Text>
            <TouchableOpacity
              onPress={() => {
                const target = openingAnimItem;
                setOpeningAnimItem(null);
                if (target) setViewing(target);
              }}
            >
              <Text style={{ color: '#7DD3FC', fontSize: 12, fontWeight: '700' }}>Open Now</Text>
            </TouchableOpacity>
          </Animated.View>
        </View>
      </Modal>

      {/* Bottle Message Reader */}
      <Modal visible={Boolean(viewing)} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <View style={[styles.backdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <View style={[styles.modalCard, { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderStrong }]}>
            <Text style={[styles.eyebrow, { color: '#7DD3FC' }]}>MESSAGE IN A BOTTLE</Text>
            <Text style={[styles.title, { color: theme.textPrimary, fontSize: 20 }]}>{viewing?.title}</Text>
            {viewing?.body ? (
              <Text style={{ color: theme.textPrimary, fontSize: 15, lineHeight: 22 }}>{viewing.body}</Text>
            ) : null}
            {viewing?.mediaAttachment ? (
              <EncryptedMediaViewer
                attachment={viewing.mediaAttachment}
                kind={viewing.mediaKind === 'voice' ? 'audio' : 'photo'}
                height={180}
              />
            ) : null}
            {viewing?.photoId ? (
              (() => {
                const mem = galleryItems.find((g) => g.id === viewing.photoId);
                return mem ? (
                  <PrivateVaultImage assetId={mem.assetId} style={{ width: '100%', height: 165, borderRadius: 12 }} />
                ) : null;
              })()
            ) : null}
            {viewing?.linkedMemory ? (
              <TouchableOpacity
                onPress={() => {
                  setViewing(null);
                  router.push('/(tabs)/letters' as never);
                }}
                style={[styles.chip, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder, alignSelf: 'flex-start' }]}
              >
                <Ionicons name="book-outline" size={14} color={theme.accentPrimary} />
                <Text style={{ color: theme.accentChipText, fontSize: 12, fontWeight: '800' }}>
                  Linked: {viewing.linkedMemory.label}
                </Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity onPress={() => setViewing(null)} style={[styles.ctaBtn, { backgroundColor: theme.accentGradient[0], width: '100%' }]}>
              <Text style={{ color: theme.textOnAccent, fontWeight: '900' }}>Keep Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Compose Bottle Modal */}
      <Modal visible={composeOpen} transparent animationType="slide" onRequestClose={() => setComposeOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.sheetBackdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <View style={[styles.sheet, { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderStrong }]}>
            <ScrollView contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">
              <Text style={[styles.title, { color: theme.textPrimary, fontSize: 19 }]}>Cast a Bottle Message</Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Label on cork (e.g. For rainy evenings)"
                placeholderTextColor={theme.placeholderText}
                style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
              />
              <TextInput
                value={body}
                onChangeText={setBody}
                placeholder="Write from your heart…"
                placeholderTextColor={theme.placeholderText}
                multiline
                style={[styles.input, { height: 96, paddingTop: 10, backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {BOTTLE_THEMES.map((t) => (
                  <TouchableOpacity
                    key={t.id}
                    onPress={() => setBottleTheme(t.id)}
                    style={[
                      styles.chip,
                      { backgroundColor: bottleTheme === t.id ? `${t.color}24` : theme.surfaceInput, borderColor: bottleTheme === t.id ? t.color : theme.borderSubtle },
                    ]}
                  >
                    <Text style={{ color: bottleTheme === t.id ? t.color : theme.textPrimary, fontSize: 12, fontWeight: '800' }}>
                      {t.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {(
                  [
                    { id: 'now', label: 'Send Now' },
                    { id: 'tonight', label: 'Tonight 9 PM' },
                    { id: 'tomorrow', label: 'Tomorrow' },
                    { id: '3d', label: '+3 Days' },
                  ] as const
                ).map((s) => (
                  <TouchableOpacity
                    key={s.id}
                    onPress={() => setSchedulePreset(s.id)}
                    style={[
                      styles.chip,
                      { backgroundColor: schedulePreset === s.id ? theme.accentSoftBg : theme.surfaceInput, borderColor: schedulePreset === s.id ? theme.accentPrimary : theme.borderSubtle },
                    ]}
                  >
                    <Text style={{ color: schedulePreset === s.id ? theme.accentChipText : theme.textPrimary, fontSize: 12, fontWeight: '700' }}>
                      {s.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <TouchableOpacity
                  onPress={() => void handlePickPhoto()}
                  style={[styles.chip, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}
                >
                  <Ionicons name="image-outline" size={14} color={theme.accentPrimary} />
                  <Text style={{ color: theme.textPrimary, fontSize: 12 }}>Photo</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => void handleToggleVoiceRecord()}
                  style={[
                    styles.chip,
                    { backgroundColor: recState.isRecording ? '#EF444428' : theme.surfaceInput, borderColor: recState.isRecording ? '#EF4444' : theme.borderSubtle },
                  ]}
                >
                  <Ionicons name={recState.isRecording ? 'stop' : 'mic-outline'} size={14} color={recState.isRecording ? '#EF4444' : theme.accentPrimary} />
                  <Text style={{ color: theme.textPrimary, fontSize: 12 }}>
                    {recState.isRecording ? 'Stop Voice' : pickedMedia?.kind === 'voice' ? 'Voice Attached' : 'Record Voice'}
                  </Text>
                </TouchableOpacity>
              </View>
              <TextInput
                value={linkedLetterNo}
                onChangeText={setLinkedLetterNo}
                placeholder="Optional: link Love Letter # (1–1550)"
                placeholderTextColor={theme.placeholderText}
                keyboardType="number-pad"
                maxLength={4}
                style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
              />
              {errMsg ? <Text style={{ color: theme.dangerText, fontSize: 12 }}>{errMsg}</Text> : null}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity disabled={submitting} onPress={() => void handleSendBottle(true)} style={[styles.ctaBtn, { flex: 1, backgroundColor: theme.surfaceInput }]}>
                  <Text style={{ color: theme.textPrimary, fontWeight: '700' }}>Draft</Text>
                </TouchableOpacity>
                <TouchableOpacity disabled={submitting} onPress={() => void handleSendBottle(false)} style={[styles.ctaBtn, { flex: 1.5, backgroundColor: theme.accentGradient[0] }]}>
                  <Text style={{ color: theme.textOnAccent, fontWeight: '900' }}>{submitting ? 'Sending…' : 'Cast Bottle'}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </LinearGradient>
  );
}

export default function MessageBottleScreen() {
  return (
    <PrivateContentGate sectionLabel="Message in a Bottle">
      <MessageBottleContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { fontSize: 22, fontWeight: '900', fontFamily: SERIF },
  addBtn: { height: 38, paddingHorizontal: 13, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 5 },
  toast: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1, alignItems: 'center' },
  card: { padding: 15, borderRadius: 18, borderWidth: 1, gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '800', fontFamily: SERIF },
  pill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  emptyBox: { padding: 24, borderRadius: 20, borderWidth: 1, alignItems: 'center', gap: 10 },
  ctaBtn: { height: 42, paddingHorizontal: 18, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  unsealCard: { alignItems: 'center', gap: 12, padding: 26, borderRadius: 24, backgroundColor: '#120729' },
  modalCard: { width: '100%', maxWidth: 380, borderRadius: 22, padding: 20, borderWidth: 1.5, gap: 12 },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, borderTopWidth: 1.5, maxHeight: '88%' },
  input: { height: 42, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, fontSize: 13.5 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, height: 32, borderRadius: 10, borderWidth: 1 },
});
