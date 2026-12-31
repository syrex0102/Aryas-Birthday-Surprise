import React, { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import {
  RecordingPresets,
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { pauseActiveForegroundAudio } from '@/context/AudioCoordinator';
import { requestWithPremiumPrompt } from '@/services/permissions/premiumPermissionPrompt';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import { ensureAppSubdirectory } from '@/services/storage/safeFilePaths';
import { formatAudioTime } from '@/services/audio/soundtrackCatalog';
import type {
  ChatContactCardPayload,
  ChatPollPayload,
  ChatPostcardPayload,
  DraftAttachmentItem,
} from '@/services/sync/privateSpaceModel';

export type StagedAttachmentDraft = DraftAttachmentItem;

type ToolView = 'menu' | 'voice' | 'poll' | 'contact' | 'postcard' | 'stickers' | 'capsule';

interface MessengerComposerExtrasModalProps {
  visible: boolean;
  onClose: () => void;
  personalStickers: Array<{ id: string; uri: string; createdAt: string }>;
  onStageAttachments: (items: StagedAttachmentDraft[]) => void;
  onSendVoiceNoteNow: (uri: string, durationSec: number) => Promise<void>;
  onSendPoll: (poll: ChatPollPayload) => Promise<void>;
  onSendContactCard: (card: ChatContactCardPayload) => Promise<void>;
  onSendPostcard: (postcard: ChatPostcardPayload) => Promise<void>;
  onSendSticker: (uri: string) => Promise<void>;
  onSaveSticker: (uri: string) => void;
  onDeleteSticker: (id: string) => void;
  onSendTimeCapsule: (text: string, unlockAtIso: string) => Promise<void>;
  onSendVirtualHug?: () => void;
  onOpenSharedCanvas?: () => void;
  onOpenVoiceVideoKeepsakes?: () => void;
}

export function MessengerComposerExtrasModal({
  visible,
  onClose,
  personalStickers,
  onStageAttachments,
  onSendVoiceNoteNow,
  onSendPoll,
  onSendContactCard,
  onSendPostcard,
  onSendSticker,
  onSaveSticker,
  onDeleteSticker,
  onSendTimeCapsule,
  onSendVirtualHug,
  onOpenSharedCanvas,
  onOpenVoiceVideoKeepsakes,
}: MessengerComposerExtrasModalProps) {
  const { runWithExternalActivity } = usePrivateAccess();
  const [view, setView] = useState<ToolView>('menu');

  // Voice recorder
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder);

  // Poll state
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptionA, setPollOptionA] = useState('');
  const [pollOptionB, setPollOptionB] = useState('');
  const [pollOptionC, setPollOptionC] = useState('');
  const [pollMulti, setPollMulti] = useState(false);

  // Contact Card state
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactNote, setContactNote] = useState('');

  // Postcard state
  const [postcardTitle, setPostcardTitle] = useState('');
  const [postcardBody, setPostcardBody] = useState('');
  const [postcardTheme, setPostcardTheme] = useState<'midnight-rose' | 'velvet-gold' | 'lavender-mist'>('midnight-rose');

  // Capsule state
  const [capsuleMsg, setCapsuleMsg] = useState('');
  const [capsuleHours, setCapsuleHours] = useState('24');

  useEffect(() => {
    if (!visible) {
      if (recState.isRecording) {
        void recorder
          .stop()
          .catch(() => undefined)
          .finally(() => {
            void setAudioModeAsync({
              allowsRecording: false,
              playsInSilentMode: true,
              shouldPlayInBackground: true,
              interruptionMode: 'doNotMix',
            }).catch(() => undefined);
          });
      }
      setView('menu');
    }
  }, [recState.isRecording, recorder, visible]);

  const pickImagesAndVideos = async () => {
    const res = await runWithExternalActivity('picker', async () => {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Media Access Needed', 'Allow library permission to attach encrypted photos or videos.');
        return null;
      }
      return await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: true,
        selectionLimit: 5,
        quality: 0.85,
      });
    });
    if (!res || res.canceled || !res.assets?.length) return;
    const staged: StagedAttachmentDraft[] = res.assets.map((a, idx) => {
      const isVideo = a.type === 'video' || (a.mimeType?.startsWith('video/') ?? false);
      return {
        id: `att-${Date.now()}-${idx}`,
        uri: a.uri,
        fileName: a.fileName || (isVideo ? `video-${Date.now()}.mp4` : `photo-${Date.now()}.jpg`),
        mimeType: a.mimeType || (isVideo ? 'video/mp4' : 'image/jpeg'),
        isImage: !isVideo,
        messageKind: isVideo ? 'video' : 'media',
        width: a.width,
        height: a.height,
      };
    });
    onStageAttachments(staged);
    onClose();
  };

  const captureCamera = async () => {
    const res = await runWithExternalActivity('picker', async () => {
      const cameraGranted = await requestWithPremiumPrompt(
        'camera',
        async () => (await ImagePicker.getCameraPermissionsAsync()).granted,
        async () => (await ImagePicker.requestCameraPermissionsAsync()).granted,
      );
      if (!cameraGranted) {
        Alert.alert('Camera Permission Needed', 'Allow camera permission to capture a private photo.');
        return null;
      }
      return await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.85 });
    });
    if (!res || res.canceled || !res.assets?.[0]) return;
    const a = res.assets[0];
    onStageAttachments([
      {
        id: `cam-${Date.now()}`,
        uri: a.uri,
        fileName: a.fileName || `photo-${Date.now()}.jpg`,
        mimeType: a.mimeType || 'image/jpeg',
        isImage: true,
        messageKind: 'media',
        width: a.width,
        height: a.height,
      },
    ]);
    onClose();
  };

  const pickDocumentFile = async () => {
    const res = await runWithExternalActivity('picker', () =>
      DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true }),
    );
    if (res.canceled || !res.assets?.[0]) return;
    const doc = res.assets[0];
    const mime = doc.mimeType || 'application/octet-stream';
    const isImg = mime.startsWith('image/');
    const isVid = mime.startsWith('video/');
    onStageAttachments([
      {
        id: `doc-${Date.now()}`,
        uri: doc.uri,
        fileName: doc.name || `document-${Date.now()}`,
        mimeType: mime,
        isImage: isImg,
        messageKind: isImg ? 'media' : isVid ? 'video' : 'file',
      },
    ]);
    onClose();
  };

  const handleStartVoice = async () => {
    const granted = await runWithExternalActivity('permission', () =>
      requestWithPremiumPrompt(
        'microphone',
        async () => (await getRecordingPermissionsAsync()).granted,
        async () => (await requestRecordingPermissionsAsync()).granted,
      ),
    );
    if (!granted) {
      Alert.alert('Microphone Permission Needed', 'Allow microphone permission to record voice notes.');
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

  const handleFinishVoice = async (sendNow: boolean) => {
    const durSec = Math.max(1, Math.round((recState.durationMillis ?? 0) / 1000));
    await recorder.stop();
    const uri = recorder.uri;
    await setAudioModeAsync({
      allowsRecording: false,
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    }).catch(() => undefined);

    if (!uri) return;
    if (!sendNow) {
      await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
      onClose();
      return;
    }
    await onSendVoiceNoteNow(uri, durSec);
    onClose();
  };

  const handleCreateStickerFromPhoto = async () => {
    const res = await runWithExternalActivity('picker', async () => {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return null;
      return await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
      });
    });
    if (!res || res.canceled || !res.assets?.[0]?.uri) return;
    const dir = await ensureAppSubdirectory('private-stickers', 'document');
    const dest = `${dir}sticker-${Date.now()}.jpg`;
    await FileSystem.copyAsync({ from: res.assets[0].uri, to: dest });
    onSaveSticker(dest);
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            {view !== 'menu' ? (
              <TouchableOpacity onPress={() => setView('menu')} style={styles.backBtn}>
                <Ionicons name="chevron-back" size={20} color="#FFEBF6" />
              </TouchableOpacity>
            ) : null}
            <Text style={styles.title}>
              {view === 'menu'
                ? 'Private Composer Tools'
                : view === 'voice'
                  ? 'Encrypted Voice Note'
                  : view === 'poll'
                    ? 'Create Encrypted Poll'
                    : view === 'contact'
                      ? 'Share Contact Card'
                      : view === 'postcard'
                        ? 'Digital Postcard'
                        : view === 'stickers'
                          ? 'Personal Sticker Studio'
                          : 'Future Time Capsule'}
            </Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color="#FFEBF6" />
            </TouchableOpacity>
          </View>

          {view === 'menu' ? (
            <ScrollView contentContainerStyle={styles.grid}>
              {[
                { label: 'Photos & Video', icon: 'images-outline', onPress: () => void pickImagesAndVideos() },
                { label: 'Private Camera', icon: 'camera-outline', onPress: () => void captureCamera() },
                { label: 'Files & Docs', icon: 'document-lock-outline', onPress: () => void pickDocumentFile() },
                { label: 'Voice Note', icon: 'mic-outline', onPress: () => setView('voice') },
                { label: 'Polls', icon: 'bar-chart-outline', onPress: () => setView('poll') },
                { label: 'Postcard', icon: 'mail-open-outline', onPress: () => setView('postcard') },
                { label: 'Contact Card', icon: 'person-add-outline', onPress: () => setView('contact') },
                { label: 'Sticker Studio', icon: 'happy-outline', onPress: () => setView('stickers') },
                { label: 'Time Capsule', icon: 'hourglass-outline', onPress: () => setView('capsule') },
                ...(onSendVirtualHug
                  ? [{ label: 'Virtual Hug', icon: 'heart-circle-outline', onPress: () => { onClose(); onSendVirtualHug(); } }]
                  : []),
                ...(onOpenSharedCanvas
                  ? [{ label: 'Shared Canvas', icon: 'brush-outline', onPress: () => { onClose(); onOpenSharedCanvas(); } }]
                  : []),
                ...(onOpenVoiceVideoKeepsakes
                  ? [{ label: 'Voice & Video', icon: 'videocam-outline', onPress: () => { onClose(); onOpenVoiceVideoKeepsakes(); } }]
                  : []),
              ].map((item) => (
                <TouchableOpacity key={item.label} onPress={item.onPress} style={styles.tile}>
                  <Ionicons name={item.icon as React.ComponentProps<typeof Ionicons>['name']} size={24} color="#FF9CD0" />
                  <Text style={styles.tileLabel}>{item.label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          ) : null}

          {view === 'voice' ? (
            <View style={styles.formGap}>
              <Text style={styles.muted}>
                Audio is recorded into private cache and encrypted per-attachment with AES-256-GCM before upload.
              </Text>
              <View style={styles.recBox}>
                <Text style={styles.recClock}>
                  {formatAudioTime((recState.durationMillis ?? 0) / 1000)}
                </Text>
                <Text style={styles.muted}>
                  {recState.isRecording ? 'Recording encrypted voice note…' : 'Tap Start to record'}
                </Text>
              </View>
              {!recState.isRecording ? (
                <TouchableOpacity onPress={() => void handleStartVoice()} style={styles.primaryBtn}>
                  <Text style={styles.primaryTxt}>Start Recording</Text>
                </TouchableOpacity>
              ) : (
                <View style={styles.rowGap}>
                  <TouchableOpacity
                    onPress={() => void handleFinishVoice(false)}
                    style={[styles.secondaryBtn, { flex: 1 }]}
                  >
                    <Text style={styles.secondaryTxt}>Cancel & Discard</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => void handleFinishVoice(true)}
                    style={[styles.primaryBtn, { flex: 1 }]}
                  >
                    <Text style={styles.primaryTxt}>Stop & Send</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ) : null}

          {view === 'poll' ? (
            <View style={styles.formGap}>
              <TextInput
                value={pollQuestion}
                onChangeText={setPollQuestion}
                placeholder="Ask a question…"
                placeholderTextColor="#9F789B"
                style={styles.input}
              />
              <TextInput
                value={pollOptionA}
                onChangeText={setPollOptionA}
                placeholder="Option 1"
                placeholderTextColor="#9F789B"
                style={styles.input}
              />
              <TextInput
                value={pollOptionB}
                onChangeText={setPollOptionB}
                placeholder="Option 2"
                placeholderTextColor="#9F789B"
                style={styles.input}
              />
              <TextInput
                value={pollOptionC}
                onChangeText={setPollOptionC}
                placeholder="Option 3 (optional)"
                placeholderTextColor="#9F789B"
                style={styles.input}
              />
              <View style={styles.switchRow}>
                <Text style={styles.muted}>Allow choosing multiple options</Text>
                <Switch value={pollMulti} onValueChange={setPollMulti} />
              </View>
              <TouchableOpacity
                onPress={() => {
                  const q = pollQuestion.trim();
                  const opts = [pollOptionA, pollOptionB, pollOptionC].map((s) => s.trim()).filter(Boolean);
                  if (!q || opts.length < 2) {
                    Alert.alert('Poll', 'Enter a question and at least 2 choices.');
                    return;
                  }
                  void onSendPoll({
                    id: `poll-${Date.now()}`,
                    question: q,
                    options: opts,
                    allowMultiple: pollMulti,
                  }).then(onClose);
                }}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryTxt}>Send Poll</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {view === 'contact' ? (
            <View style={styles.formGap}>
              <TextInput
                value={contactName}
                onChangeText={setContactName}
                placeholder="Contact Name"
                placeholderTextColor="#9F789B"
                style={styles.input}
              />
              <TextInput
                value={contactPhone}
                onChangeText={setContactPhone}
                placeholder="Phone Number (optional)"
                placeholderTextColor="#9F789B"
                keyboardType="phone-pad"
                style={styles.input}
              />
              <TextInput
                value={contactNote}
                onChangeText={setContactNote}
                placeholder="Note (optional)"
                placeholderTextColor="#9F789B"
                style={styles.input}
              />
              <TouchableOpacity
                onPress={() => {
                  if (!contactName.trim()) {
                    Alert.alert('Contact Card', 'Enter a contact name.');
                    return;
                  }
                  void onSendContactCard({
                    name: contactName.trim(),
                    phone: contactPhone.trim() || undefined,
                    note: contactNote.trim() || undefined,
                  }).then(onClose);
                }}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryTxt}>Send Encrypted Contact</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {view === 'postcard' ? (
            <View style={styles.formGap}>
              <TextInput
                value={postcardTitle}
                onChangeText={setPostcardTitle}
                placeholder="Postcard Greeting (e.g. Wishes From Tonight)"
                placeholderTextColor="#9F789B"
                style={styles.input}
              />
              <TextInput
                value={postcardBody}
                onChangeText={setPostcardBody}
                placeholder="Write a postcard message…"
                placeholderTextColor="#9F789B"
                multiline
                style={[styles.input, { minHeight: 90, textAlignVertical: 'top' }]}
              />
              <View style={styles.rowGap}>
                {(['midnight-rose', 'velvet-gold', 'lavender-mist'] as const).map((t) => (
                  <TouchableOpacity
                    key={t}
                    onPress={() => setPostcardTheme(t)}
                    style={[styles.themeChip, postcardTheme === t && styles.themeChipActive]}
                  >
                    <Text style={styles.secondaryTxt}>{t.replace('-', ' ')}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity
                onPress={() => {
                  if (!postcardTitle.trim() || !postcardBody.trim()) {
                    Alert.alert('Postcard', 'Add both title and message.');
                    return;
                  }
                  void onSendPostcard({
                    templateId: postcardTheme,
                    title: postcardTitle.trim(),
                    body: postcardBody.trim(),
                  }).then(onClose);
                }}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryTxt}>Send Digital Postcard</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {view === 'stickers' ? (
            <View style={styles.formGap}>
              <TouchableOpacity onPress={() => void handleCreateStickerFromPhoto()} style={styles.secondaryBtn}>
                <Text style={styles.secondaryTxt}>+ Create Personal Sticker From Photo</Text>
              </TouchableOpacity>
              <ScrollView contentContainerStyle={styles.stickerGrid}>
                {personalStickers.length === 0 ? (
                  <Text style={styles.muted}>No personal stickers created yet.</Text>
                ) : (
                  personalStickers.map((stk) => (
                    <View key={stk.id} style={styles.stickerCard}>
                      <TouchableOpacity onPress={() => void onSendSticker(stk.uri).then(onClose)}>
                        <Image source={{ uri: stk.uri }} style={styles.stickerImg} contentFit="cover" />
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => onDeleteSticker(stk.id)} style={styles.stickerDel}>
                        <Ionicons name="close-circle" size={18} color="#FCA5A5" />
                      </TouchableOpacity>
                    </View>
                  ))
                )}
              </ScrollView>
            </View>
          ) : null}

          {view === 'capsule' ? (
            <View style={styles.formGap}>
              <TextInput
                value={capsuleMsg}
                onChangeText={setCapsuleMsg}
                placeholder="Write a time-locked future message…"
                placeholderTextColor="#9F789B"
                multiline
                style={[styles.input, { minHeight: 84, textAlignVertical: 'top' }]}
              />
              <View style={styles.switchRow}>
                <Text style={styles.muted}>Deliver/Unlock after hours:</Text>
                <TextInput
                  value={capsuleHours}
                  onChangeText={setCapsuleHours}
                  keyboardType="number-pad"
                  style={[styles.input, { width: 72, textAlign: 'center', paddingVertical: 6 }]}
                />
              </View>
              <TouchableOpacity
                onPress={() => {
                  const txt = capsuleMsg.trim();
                  if (!txt) return;
                  const hrs = Math.max(1, Math.min(24 * 365, Number.parseInt(capsuleHours, 10) || 24));
                  const unlockAt = new Date(Date.now() + hrs * 3600 * 1000).toISOString();
                  void onSendTimeCapsule(txt, unlockAt).then(onClose);
                }}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryTxt}>Send Locked Time Capsule</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 2, 14, 0.84)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '82%',
    backgroundColor: '#16062A',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    gap: 14,
    borderTopWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.28)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    color: '#FFF4FA',
    fontSize: 17,
    fontWeight: '800',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingBottom: 20,
  },
  tile: {
    width: '31%',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.16)',
  },
  tileLabel: {
    color: '#FFE5F4',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  formGap: {
    gap: 10,
    paddingBottom: 16,
  },
  muted: {
    color: '#C79EC4',
    fontSize: 12,
    lineHeight: 17,
  },
  input: {
    backgroundColor: '#0E031B',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.25)',
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#FFFFFF',
    fontSize: 14,
  },
  recBox: {
    alignItems: 'center',
    paddingVertical: 20,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 16,
    gap: 6,
  },
  recClock: {
    color: '#FF72B6',
    fontSize: 28,
    fontWeight: '800',
  },
  rowGap: {
    flexDirection: 'row',
    gap: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  primaryBtn: {
    backgroundColor: '#D92D8A',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryTxt: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
  secondaryBtn: {
    backgroundColor: 'rgba(94, 234, 212, 0.16)',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(94, 234, 212, 0.3)',
  },
  secondaryTxt: {
    color: '#5EEAD4',
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  themeChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
  },
  themeChipActive: {
    borderWidth: 1,
    borderColor: '#FF72B6',
  },
  stickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingBottom: 16,
  },
  stickerCard: {
    position: 'relative',
  },
  stickerImg: {
    width: 82,
    height: 82,
    borderRadius: 16,
  },
  stickerDel: {
    position: 'absolute',
    top: -6,
    right: -6,
  },
});
