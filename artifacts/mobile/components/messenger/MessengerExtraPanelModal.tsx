import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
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
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import { PrivateVault } from '@/modules/private-vault/src';
import { deriveSanctuaryArchiveKey } from '@/services/privacy/SanctuaryVaultAndPrefs';
import type { LocalChatMessage, NotificationPrivacyMode } from '@/services/sync/privateSpaceModel';
import {
  CHAT_WALLPAPERS,
  extractDistinctMessageDates,
  filterMessagesLocally,
  HONEST_TRANSLATION_NOTE,
  HONEST_VOICE_TRANSCRIPTION_NOTE,
  NOTIFICATION_SOUNDS,
  type ChatFilterKind,
} from './MessengerHelpers';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

type ExtraTab = 'gallery' | 'saved' | 'timeline' | 'customize' | 'backup';

interface MessengerExtraPanelModalProps {
  visible: boolean;
  initialTab?: ExtraTab;
  onClose: () => void;
  vaultId: string | null;
  messages: LocalChatMessage[];
  savedMessageIds: string[];
  chatWallpaperId: string;
  customWallpaperUri: string | null;
  notificationSoundId: string;
  notificationPrivacyMode: NotificationPrivacyMode;
  sendConfirmationEnabled: boolean;
  presenceVisible: boolean;
  readReceiptsEnabled: boolean;
  quietHours: { enabled: boolean; startHour: number; endHour: number };
  onSetWallpaper: (id: string, customUri?: string | null) => void;
  onSetNotificationSound: (id: string) => void;
  onSetNotificationPrivacyMode: (mode: NotificationPrivacyMode) => void;
  onSetSendConfirmation: (enabled: boolean) => void;
  onSetPresenceVisible: (enabled: boolean) => void;
  onSetReadReceipts: (enabled: boolean) => void;
  onSetQuietHours: (hours: { enabled: boolean; startHour: number; endHour: number }) => void;
  onJumpToMessage: (messageId: string) => void;
  onDecryptAttachment: (messageId: string) => Promise<string | null>;
  onOpenImagePreview: (uri: string, caption: string) => void;
  onImportBackupMessages: (restoredMessages: LocalChatMessage[]) => Promise<void>;
}

export function MessengerExtraPanelModal({
  visible,
  initialTab = 'gallery',
  onClose,
  vaultId,
  messages,
  savedMessageIds,
  chatWallpaperId,
  customWallpaperUri,
  notificationSoundId,
  notificationPrivacyMode,
  sendConfirmationEnabled,
  presenceVisible,
  readReceiptsEnabled,
  quietHours,
  onSetWallpaper,
  onSetNotificationSound,
  onSetNotificationPrivacyMode,
  onSetSendConfirmation,
  onSetPresenceVisible,
  onSetReadReceipts,
  onSetQuietHours,
  onJumpToMessage,
  onDecryptAttachment,
  onOpenImagePreview,
  onImportBackupMessages,
}: MessengerExtraPanelModalProps) {
  const { runWithExternalActivity } = usePrivateAccess();
  const [tab, setTab] = useState<ExtraTab>(initialTab);
  useEffect(() => {
    if (visible) setTab(initialTab);
  }, [initialTab, visible]);
  const [mediaFilter, setMediaFilter] = useState<'all' | 'photos' | 'voice' | 'files' | 'links'>('all');
  const [savedQuery, setSavedQuery] = useState('');
  const [timelineDate, setTimelineDate] = useState<string | null>(null);
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);

  const savedSet = useMemo(() => new Set(savedMessageIds), [savedMessageIds]);
  const dates = useMemo(() => extractDistinctMessageDates(messages), [messages]);

  const savedList = useMemo(() => {
    const base = filterMessagesLocally(messages, {
      filterKind: 'saved',
      savedIds: savedSet,
    }).reverse();
    const q = savedQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((m) =>
      `${m.text}\n${m.attachment?.fileName ?? ''}\n${m.senderRole ?? ''}`.toLowerCase().includes(q),
    );
  }, [messages, savedQuery, savedSet]);

  const galleryItems = useMemo(() => {
    const kindMap: Record<typeof mediaFilter, ChatFilterKind> = {
      all: 'all',
      photos: 'media',
      voice: 'voice',
      files: 'files',
      links: 'links',
    };
    return filterMessagesLocally(messages, {
      filterKind: kindMap[mediaFilter],
    })
      .filter((m) => m.attachment || /https?:\/\//i.test(m.text))
      .reverse();
  }, [mediaFilter, messages]);

  const timelineItems = useMemo(() => {
    if (!timelineDate) return [];
    return filterMessagesLocally(messages, { dateYmd: timelineDate });
  }, [messages, timelineDate]);

  const handlePickCustomWallpaper = async () => {
    const res = await runWithExternalActivity('picker', async () => {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Photo Access', 'Allow gallery permission to pick a private chat background.');
        return null;
      }
      return await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    });
    if (!res || res.canceled || !res.assets?.[0]?.uri) return;
    const targetDir = `${FileSystem.documentDirectory ?? ''}private-chat-wallpaper/`;
    await FileSystem.makeDirectoryAsync(targetDir, { intermediates: true });
    const dest = `${targetDir}wallpaper-${Date.now()}.jpg`;
    await FileSystem.copyAsync({ from: res.assets[0].uri, to: dest });
    onSetWallpaper('custom', dest);
  };

  const handleExportBackup = async () => {
    const pass = backupPassphrase.trim();
    if (pass.length < 8) {
      Alert.alert('Backup Passphrase Required', 'Choose at least 8 characters to protect your offline backup.');
      return;
    }
    if (!vaultId) return;
    setBackupBusy(true);
    try {
      const salt = `${Date.now().toString(16)}-${Math.floor(Math.random() * 1e9).toString(16)}`;
      const keyBase64 = await deriveSanctuaryArchiveKey(pass, salt, 2);
      const aad = `arya-chat-backup-v2:${vaultId}:${salt}`;
      const payload = JSON.stringify({
        exportedAt: new Date().toISOString(),
        vaultId,
        messageCount: messages.length,
        messages,
      });
      const ciphertext = await PrivateVault.encryptTextWithKey(payload, keyBase64, aad);
      const outJson = JSON.stringify({ format: 'arya-e2ee-chat-backup-v2', vaultId, salt, ciphertext });
      const fileUri = `${FileSystem.cacheDirectory ?? ''}arya-encrypted-chat-backup-${Date.now()}.aryabak`;
      await FileSystem.writeAsStringAsync(fileUri, outJson);
      await runWithExternalActivity('share', () =>
        Sharing.shareAsync(fileUri, {
          mimeType: 'application/json',
          dialogTitle: 'Save Encrypted Chat Backup',
        }),
      );
      setBackupPassphrase('');
    } catch (err) {
      Alert.alert('Backup Export Failed', err instanceof Error ? err.message : 'Could not seal chat backup.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreBackup = async () => {
    const pass = backupPassphrase.trim();
    if (pass.length < 8) {
      Alert.alert('Enter Backup Passphrase', 'Type the recovery passphrase used when creating the backup.');
      return;
    }
    const picked = await runWithExternalActivity('picker', () =>
      DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true }),
    );
    if (picked.canceled || !picked.assets?.[0]?.uri) return;
    setBackupBusy(true);
    try {
      const raw = await FileSystem.readAsStringAsync(picked.assets[0].uri);
      const parsed = JSON.parse(raw) as {
        format?: string;
        vaultId?: string;
        salt?: string;
        ciphertext?: string;
      };
      if (
        (parsed.format !== 'arya-e2ee-chat-backup-v1' && parsed.format !== 'arya-e2ee-chat-backup-v2') ||
        !parsed.salt ||
        !parsed.ciphertext ||
        !parsed.vaultId
      ) {
        throw new Error('Selected file is not a valid Project Arya encrypted backup.');
      }
      const version = parsed.format === 'arya-e2ee-chat-backup-v2' ? 2 : 1;
      const keyBase64 = await deriveSanctuaryArchiveKey(pass, parsed.salt, version);
      const aad =
        version === 2
          ? `arya-chat-backup-v2:${parsed.vaultId}:${parsed.salt}`
          : `arya-chat-backup-v1:${parsed.vaultId}:${parsed.salt}`;
      const decryptedJson = await PrivateVault.decryptTextWithKey(parsed.ciphertext, keyBase64, aad);
      const payload = JSON.parse(decryptedJson) as { messages?: LocalChatMessage[] };
      if (!Array.isArray(payload.messages)) {
        throw new Error('Decrypted backup contains no valid message list.');
      }
      await onImportBackupMessages(payload.messages);
      Alert.alert('Backup Restored', `${payload.messages.length} encrypted chat messages merged locally.`);
      setBackupPassphrase('');
    } catch (err) {
      Alert.alert(
        'Restore Failed',
        err instanceof Error ? err.message : 'Incorrect passphrase or corrupted backup file.',
      );
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>Sanctuary Tools & Settings</Text>
              <Text style={styles.subtitle}>Media gallery · Saved notes · Wallpapers · Encrypted backup</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color="#FFEBF6" />
            </TouchableOpacity>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabRow}>
            {(
              [
                ['gallery', 'Shared Media'],
                ['saved', `Saved (${savedList.length})`],
                ['timeline', 'Timeline'],
                ['customize', 'Appearance'],
                ['backup', 'Encrypted Backup'],
              ] as const
            ).map(([k, label]) => (
              <TouchableOpacity
                key={k}
                onPress={() => setTab(k)}
                style={[styles.tabPill, tab === k && styles.tabPillActive]}
              >
                <Text style={[styles.tabTxt, tab === k && styles.tabTxtActive]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {tab === 'gallery' ? (
            <View style={{ flex: 1 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                {(['all', 'photos', 'voice', 'files', 'links'] as const).map((f) => (
                  <TouchableOpacity
                    key={f}
                    onPress={() => setMediaFilter(f)}
                    style={[styles.filterPill, mediaFilter === f && styles.filterPillActive]}
                  >
                    <Text style={styles.filterTxt}>{f}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <FlatList
                data={galleryItems}
                keyExtractor={(item) => item.id}
                contentContainerStyle={{ gap: 8, paddingBottom: 24 }}
                ListEmptyComponent={<Text style={styles.emptyTxt}>No matching items in local encrypted history.</Text>}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    onPress={() => {
                      if (item.attachment?.localUri && item.attachment.mimeType.startsWith('image/')) {
                        onOpenImagePreview(item.attachment.localUri, item.text);
                      } else if (item.attachment) {
                        void onDecryptAttachment(item.id).then((uri) => {
                          if (uri && item.attachment?.mimeType.startsWith('image/')) {
                            onOpenImagePreview(uri, item.text);
                          } else {
                            onClose();
                            onJumpToMessage(item.id);
                          }
                        });
                      } else {
                        onClose();
                        onJumpToMessage(item.id);
                      }
                    }}
                    style={styles.itemCard}
                  >
                    {item.attachment?.localUri && item.attachment.mimeType.startsWith('image/') ? (
                      <Image source={{ uri: item.attachment.localUri }} style={styles.thumb} contentFit="cover" />
                    ) : (
                      <View style={styles.thumbIcon}>
                        <Ionicons
                          name={
                            item.messageKind === 'voice'
                              ? 'mic-outline'
                              : item.attachment
                                ? 'document-lock-outline'
                                : 'link-outline'
                          }
                          size={20}
                          color="#FF9CD0"
                        />
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={styles.itemTitle}>
                        {item.attachment?.fileName || item.text || 'Shared item'}
                      </Text>
                      <Text style={styles.itemSub}>
                        {new Date(item.clientCreatedAt).toLocaleDateString()}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color="#9F789B" />
                  </TouchableOpacity>
                )}
              />
            </View>
          ) : null}

          {tab === 'saved' ? (
            <View style={{ flex: 1, gap: 10 }}>
              <TextInput
                value={savedQuery}
                onChangeText={setSavedQuery}
                placeholder="Search saved messages..."
                placeholderTextColor="#9F789B"
                style={styles.input}
              />
              <FlatList
                data={savedList}
                keyExtractor={(item) => item.id}
                contentContainerStyle={{ gap: 8, paddingBottom: 24 }}
                ListEmptyComponent={
                  <Text style={styles.emptyTxt}>
                    {savedQuery.trim()
                      ? 'No saved messages matched that search.'
                      : 'Long-press any message to bookmark it here privately.'}
                  </Text>
                }
                renderItem={({ item }) => (
                  <TouchableOpacity
                    onPress={() => {
                      onClose();
                      onJumpToMessage(item.id);
                    }}
                    style={styles.itemCard}
                  >
                    <Ionicons name="bookmark" size={18} color="#FDE68A" />
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={2} style={styles.itemTitle}>
                        {item.text || item.attachment?.fileName || 'Encrypted attachment'}
                      </Text>
                      <Text style={styles.itemSub}>
                        {new Date(item.clientCreatedAt).toLocaleString()}
                      </Text>
                    </View>
                  </TouchableOpacity>
                )}
              />
            </View>
          ) : null}

          {tab === 'timeline' ? (
            <View style={{ flex: 1, gap: 10 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 40 }} contentContainerStyle={styles.filterRow}>
                {dates.map((d) => (
                  <TouchableOpacity
                    key={d}
                    onPress={() => setTimelineDate(d === timelineDate ? null : d)}
                    style={[styles.filterPill, timelineDate === d && styles.filterPillActive]}
                  >
                    <Text style={styles.filterTxt}>{d}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <FlatList
                data={timelineItems}
                keyExtractor={(item) => item.id}
                contentContainerStyle={{ gap: 8, paddingBottom: 24 }}
                ListEmptyComponent={
                  <Text style={styles.emptyTxt}>
                    {dates.length === 0 ? 'No dates in chat history yet.' : 'Tap any date above to jump to messages from that day.'}
                  </Text>
                }
                renderItem={({ item }) => (
                  <TouchableOpacity
                    onPress={() => {
                      onClose();
                      onJumpToMessage(item.id);
                    }}
                    style={styles.itemCard}
                  >
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={2} style={styles.itemTitle}>
                        {item.text || item.attachment?.fileName || 'Attachment'}
                      </Text>
                      <Text style={styles.itemSub}>
                        {new Date(item.clientCreatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </Text>
                    </View>
                  </TouchableOpacity>
                )}
              />
            </View>
          ) : null}

          {tab === 'customize' ? (
            <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 28 }}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Chat Themes (Telegram Style)</Text>
                <Text style={styles.muted}>
                  Changes chat wallpaper, message bubbles, accents, and checkmarks right away.
                </Text>
                <View style={styles.swatchRow}>
                  {CHAT_WALLPAPERS.map((wp) => {
                    const selected = chatWallpaperId === wp.id;
                    return (
                      <TouchableOpacity
                        key={wp.id}
                        activeOpacity={0.85}
                        onPress={() => onSetWallpaper(wp.id)}
                        style={[
                          styles.themeCard,
                          {
                            borderColor: selected ? wp.accent : 'rgba(255,255,255,0.14)',
                            borderWidth: selected ? 2 : 1,
                          },
                        ]}
                      >
                        <LinearGradient
                          colors={wp.colors}
                          style={styles.themePreviewBox}
                        >
                          <View
                            style={[
                              styles.miniBubblePartner,
                              { backgroundColor: wp.partnerBubbleColors[0] },
                            ]}
                          />
                          <LinearGradient
                            colors={wp.myBubbleColors}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                            style={styles.miniBubbleMe}
                          />
                        </LinearGradient>
                        <View style={styles.themeLabelRow}>
                          <View style={[styles.themeDot, { backgroundColor: wp.swatch }]} />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.swatchTxt} numberOfLines={1}>{wp.label}</Text>
                            <Text style={styles.themeSubTxt} numberOfLines={1}>{wp.subtitle}</Text>
                          </View>
                          {selected ? (
                            <Ionicons name="checkmark-circle" size={16} color={wp.accent} />
                          ) : null}
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                  <TouchableOpacity
                    onPress={() => void handlePickCustomWallpaper()}
                    style={[
                      styles.themeCard,
                      {
                        borderColor:
                          chatWallpaperId === 'custom' && customWallpaperUri
                            ? '#FF72B6'
                            : 'rgba(255,255,255,0.14)',
                        justifyContent: 'center',
                        alignItems: 'center',
                        paddingVertical: 18,
                      },
                    ]}
                  >
                    <Ionicons name="image-outline" size={22} color="#FF9CD0" />
                    <Text style={[styles.swatchTxt, { marginTop: 6 }]}>
                      {chatWallpaperId === 'custom' && customWallpaperUri ? 'Custom Photo ✓' : 'Custom Photo…'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Notification Sound & Lock Screen Privacy</Text>
                {NOTIFICATION_SOUNDS.map((snd) => (
                  <TouchableOpacity
                    key={snd.id}
                    onPress={() => onSetNotificationSound(snd.id)}
                    style={[styles.choiceRow, notificationSoundId === snd.id && styles.choiceRowActive]}
                  >
                    <Text style={styles.choiceTxt}>{snd.label}</Text>
                    <Ionicons
                      name={notificationSoundId === snd.id ? 'checkmark-circle' : 'ellipse-outline'}
                      size={18}
                      color="#FF8CCB"
                    />
                  </TouchableOpacity>
                ))}
                {(['generic', 'sender_only', 'preview'] as const).map((m) => (
                  <TouchableOpacity
                    key={m}
                    onPress={() => onSetNotificationPrivacyMode(m)}
                    style={[styles.choiceRow, notificationPrivacyMode === m && styles.choiceRowActive]}
                  >
                    <Text style={styles.choiceTxt}>
                      {m === 'generic'
                        ? 'Generic Lock Screen ("New message")'
                        : m === 'sender_only'
                          ? 'Show Permanent Name Only'
                          : 'On-Device Decrypted Preview'}
                    </Text>
                    <Ionicons
                      name={notificationPrivacyMode === m ? 'checkmark-circle' : 'ellipse-outline'}
                      size={18}
                      color="#5EEAD4"
                    />
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.card}>
                <View style={styles.switchRow}>
                  <Text style={styles.choiceTxt}>Confirm before sending messages</Text>
                  <Switch value={sendConfirmationEnabled} onValueChange={onSetSendConfirmation} />
                </View>
                <View style={styles.switchRow}>
                  <Text style={styles.choiceTxt}>Share online/last-seen heartbeat</Text>
                  <Switch value={presenceVisible} onValueChange={onSetPresenceVisible} />
                </View>
                <View style={styles.switchRow}>
                  <Text style={styles.choiceTxt}>Send Read (Seen) receipts</Text>
                  <Switch value={readReceiptsEnabled} onValueChange={onSetReadReceipts} />
                </View>
                <View style={styles.switchRow}>
                  <Text style={styles.choiceTxt}>Quiet Hours (11 PM – 7 AM)</Text>
                  <Switch
                    value={quietHours.enabled}
                    onValueChange={(val) => onSetQuietHours({ ...quietHours, enabled: val })}
                  />
                </View>
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Privacy & Honest Offline Disclosures</Text>
                <Text style={styles.muted}>{HONEST_VOICE_TRANSCRIPTION_NOTE}</Text>
                <Text style={styles.muted}>{HONEST_TRANSLATION_NOTE}</Text>
              </View>
            </ScrollView>
          ) : null}

          {tab === 'backup' ? (
            <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 28 }}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Opt-In User-Controlled Encrypted Backup</Text>
                <Text style={styles.muted}>
                  Backups are encrypted locally with AES-256-GCM using a key derived from your passphrase. There is no universal recovery key or server-stored copy. If you lose your passphrase, this backup cannot be decrypted.
                </Text>
                <TextInput
                  value={backupPassphrase}
                  onChangeText={setBackupPassphrase}
                  placeholder="Enter recovery passphrase (min 8 chars)"
                  placeholderTextColor="#9F789B"
                  secureTextEntry
                  style={styles.input}
                />
                {backupBusy ? <ActivityIndicator color="#FF72B6" /> : null}
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <TouchableOpacity
                    disabled={backupBusy}
                    onPress={() => void handleExportBackup()}
                    style={styles.primaryBtn}
                  >
                    <Text style={styles.primaryBtnTxt}>Export Encrypted File</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    disabled={backupBusy}
                    onPress={() => void handleRestoreBackup()}
                    style={styles.secondaryBtn}
                  >
                    <Text style={styles.secondaryBtnTxt}>Restore From File</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </ScrollView>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 2, 14, 0.88)',
    justifyContent: 'flex-end',
  },
  sheet: {
    height: '88%',
    backgroundColor: '#150628',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 18,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.28)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  title: {
    fontFamily: SERIF,
    color: '#FFF4FA',
    fontSize: 19,
    fontWeight: '800',
  },
  subtitle: {
    color: '#C79EC4',
    fontSize: 11.5,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabRow: {
    gap: 8,
    paddingBottom: 12,
    maxHeight: 48,
  },
  tabPill: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  tabPillActive: {
    backgroundColor: 'rgba(217, 45, 138, 0.3)',
    borderColor: '#FF72B6',
  },
  tabTxt: {
    color: '#BA96B7',
    fontSize: 12.5,
    fontWeight: '700',
  },
  tabTxtActive: {
    color: '#FFFFFF',
  },
  filterRow: {
    gap: 8,
    paddingBottom: 10,
  },
  filterPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  filterPillActive: {
    backgroundColor: 'rgba(94, 234, 212, 0.2)',
  },
  filterTxt: {
    color: '#FFE5F4',
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  emptyTxt: {
    color: '#B88EB4',
    textAlign: 'center',
    paddingVertical: 32,
    fontSize: 13,
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  thumb: {
    width: 44,
    height: 44,
    borderRadius: 10,
  },
  thumbIcon: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.07)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTitle: {
    color: '#FFF4FA',
    fontSize: 13.5,
    fontWeight: '700',
  },
  itemSub: {
    color: '#B88EB4',
    fontSize: 11,
    marginTop: 2,
  },
  card: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 16,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.18)',
  },
  cardTitle: {
    color: '#FFF4FA',
    fontSize: 14.5,
    fontWeight: '800',
  },
  muted: {
    color: '#C79EC4',
    fontSize: 12,
    lineHeight: 17,
  },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  themeCard: {
    width: '48%',
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: 'rgba(13, 3, 24, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  themePreviewBox: {
    height: 62,
    padding: 8,
    justifyContent: 'space-between',
  },
  miniBubblePartner: {
    width: '58%',
    height: 16,
    borderRadius: 8,
    borderBottomLeftRadius: 3,
    alignSelf: 'flex-start',
    borderWidth: 0.75,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  miniBubbleMe: {
    width: '62%',
    height: 18,
    borderRadius: 8,
    borderBottomRightRadius: 3,
    alignSelf: 'flex-end',
  },
  themeLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 9,
    paddingVertical: 8,
  },
  themeDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  themeSubTxt: {
    color: '#A988AD',
    fontSize: 9.5,
    marginTop: 1,
  },
  swatchTxt: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  choiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  choiceRowActive: {
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  choiceTxt: {
    color: '#F5D6EA',
    fontSize: 13,
    fontWeight: '600',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  input: {
    backgroundColor: '#0E031B',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.25)',
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#FFFFFF',
    fontSize: 13.5,
  },
  primaryBtn: {
    flex: 1,
    backgroundColor: '#D92D8A',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  primaryBtnTxt: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: 'rgba(94, 234, 212, 0.16)',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(94, 234, 212, 0.35)',
  },
  secondaryBtnTxt: {
    color: '#5EEAD4',
    fontSize: 13,
    fontWeight: '800',
  },
});
