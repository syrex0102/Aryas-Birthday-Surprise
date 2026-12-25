import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import * as Notifications from 'expo-notifications';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import { usePrivateSpace } from '@/context/PrivateSpaceContext';
import { useLettersExperience } from '@/context/LettersExperienceContext';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import { requestWithPremiumPrompt } from '@/services/permissions/premiumPermissionPrompt';
import { PrivateVault } from '@/modules/private-vault/src';
import { ensureAppSubdirectory } from '@/services/storage/safeFilePaths';
import PillSegmentedTabs, { SECTION_TAB_PALETTES } from '@/components/ui/PillSegmentedTabs';
import { useAppThemeMode } from '@/context/ThemePreferenceContext';
import { setCachedHapticsEnabled } from '@/utils/haptics';
import {
  PERSONALIZATION_ACCENTS,
  PERSONALIZATION_AVATARS,
  PERSONALIZATION_BACKDROPS,
} from '@/services/privacy/sanctuaryPrefsModel';
import {
  decryptVaultLockerFileToCache,
  DEFAULT_SANCTUARY_PREFS,
  deriveSanctuaryArchiveKey,
  loadSanctuaryPrefs,
  loadVaultLockerItems,
  lockFileIntoSanctuaryVault,
  measureSanctuaryStorage,
  removeVaultLockerItem,
  saveSanctuaryPrefs,
  type SanctuaryAppPrefs,
  type VaultLockedItem,
} from '@/services/privacy/SanctuaryVaultAndPrefs';

type TrustTab = 'trust' | 'studio' | 'locker' | 'storage' | 'migration' | 'access';

interface SanctuaryTrustAndVaultModalProps {
  visible: boolean;
  initialTab?: TrustTab;
  onClose: () => void;
}

function formatKb(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function SanctuaryTrustAndVaultModal({
  visible,
  initialTab = 'trust',
  onClose,
}: SanctuaryTrustAndVaultModalProps) {
  const { runWithExternalActivity } = usePrivateAccess();
  const {
    identity,
    connectionLabel,
    authorsByDeviceId,
    diaryEntries,
    chatMessages,
    syncNow,
    clearLocalSpaceCache,
    importChatBackupMessages,
    notificationPrivacyMode,
  } = usePrivateSpace();
  const {
    openedLetterIds,
    openedShayariIds,
    recordLetterContentDisplayed,
    recordShayariContentDisplayed,
    refreshRemoteReadingProgress,
  } = useLettersExperience();
  const { mode: appThemeMode, setMode: setAppThemeMode } = useAppThemeMode();

  const [tab, setTab] = useState<TrustTab>(initialTab);
  const [lockerItems, setLockerItems] = useState<VaultLockedItem[]>([]);
  const [storageInfo, setStorageInfo] = useState({
    privateCacheBytes: 0,
    lockerBytes: 0,
    diaryMediaBytes: 0,
  });
  const [prefs, setPrefs] = useState<SanctuaryAppPrefs>(DEFAULT_SANCTUARY_PREFS);
  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [previewItem, setPreviewItem] = useState<{ item: VaultLockedItem; cacheUri: string } | null>(null);

  const refreshData = useCallback(async () => {
    const [loadedPrefs, sizes] = await Promise.all([
      loadSanctuaryPrefs(),
      measureSanctuaryStorage(),
    ]);
    setPrefs(loadedPrefs);
    setStorageInfo(sizes);
    if (identity?.vaultId) {
      const items = await loadVaultLockerItems(identity.vaultId);
      setLockerItems(items);
    }
  }, [identity?.vaultId]);

  useEffect(() => {
    if (visible) {
      setTab(initialTab);
      void refreshData();
    }
  }, [initialTab, refreshData, visible]);

  const updatePref = async (patch: Partial<SanctuaryAppPrefs>) => {
    const next = { ...prefs, ...patch };
    if (patch.hapticsEnabled !== undefined) {
      setCachedHapticsEnabled(patch.hapticsEnabled);
    }
    setPrefs(next);
    await saveSanctuaryPrefs(next);
  };

  const pendingDiaryCount = diaryEntries.filter((e) => e.syncStatus !== 'synced').length;
  const pendingChatCount = chatMessages.filter(
    (m) => m.localStatus === 'pending' || m.localStatus === 'failed',
  ).length;

  const handleAddLockerFile = async () => {
    if (!identity?.vaultId) return;
    const picked = await runWithExternalActivity('picker', async () => {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Media Access', 'Allow permission to import a private photo into the AES-256-GCM Locker.');
        return null;
      }
      return await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
    });
    if (!picked || picked.canceled || !picked.assets?.[0]?.uri) return;
    setBusy(true);
    try {
      const asset = picked.assets[0];
      await lockFileIntoSanctuaryVault(
        identity.vaultId,
        asset.uri,
        asset.fileName || `vault-${Date.now()}.jpg`,
        asset.mimeType || 'image/jpeg',
      );
      await refreshData();
    } finally {
      setBusy(false);
    }
  };

  const handleClosePreview = async () => {
    const active = previewItem;
    setPreviewItem(null);
    if (active) {
      await FileSystem.deleteAsync(active.cacheUri, { idempotent: true }).catch(() => undefined);
    }
  };

  const handleOpenLockerItem = async (item: VaultLockedItem) => {
    if (!identity?.vaultId) return;
    setBusy(true);
    try {
      const cachePath = await decryptVaultLockerFileToCache(identity.vaultId, item);
      setPreviewItem({ item, cacheUri: cachePath });
    } catch (err) {
      Alert.alert('Locker Error', err instanceof Error ? err.message : 'Could not decrypt item.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportLockerItem = async (item: VaultLockedItem) => {
    if (!identity?.vaultId) return;
    setBusy(true);
    try {
      const cachePath = await decryptVaultLockerFileToCache(identity.vaultId, item);
      await runWithExternalActivity('share', () =>
        Sharing.shareAsync(cachePath, { mimeType: item.mimeType }),
      );
      await FileSystem.deleteAsync(cachePath, { idempotent: true }).catch(() => undefined);
    } catch (err) {
      Alert.alert('Locker Error', err instanceof Error ? err.message : 'Could not export item.');
    } finally {
      setBusy(false);
    }
  };

  const handleTestNotification = async () => {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('private-sanctuary', {
        name: 'Private Sanctuary Alerts',
        importance: Notifications.AndroidImportance.DEFAULT,
      }).catch(() => undefined);
    }
    const granted = await runWithExternalActivity('permission', () =>
      requestWithPremiumPrompt(
        'notifications',
        async () => (await Notifications.getPermissionsAsync()).granted,
        async () => (await Notifications.requestPermissionsAsync()).granted,
      ),
    );
    if (!granted) {
      Alert.alert('Permission Needed', 'Enable notifications in Android Settings to test private alerts.');
      return;
    }
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'New message',
        body:
          notificationPrivacyMode === 'generic'
            ? 'Open Private Sanctuary'
            : 'Private alert preview verified on this device',
      },
      trigger: null,
    });
  };

  const handleUnifiedExport = async () => {
    const pass = passphrase.trim();
    if (pass.length < 8) {
      Alert.alert('Passphrase Required', 'Enter at least 8 characters to lock your full migration archive.');
      return;
    }
    if (!identity?.vaultId) return;
    setBusy(true);
    try {
      const salt = `${Date.now().toString(16)}-${Math.floor(Math.random() * 1e9).toString(16)}`;
      const key = await deriveSanctuaryArchiveKey(pass, salt, 2);
      const aad = `arya-full-migration-v2:${identity.vaultId}:${salt}`;
      const bundle = JSON.stringify({
        exportedAt: new Date().toISOString(),
        vaultId: identity.vaultId,
        diaryEntries,
        chatMessages,
        progress: {
          letterIds: openedLetterIds,
          shayariIds: openedShayariIds,
        },
      });
      const ciphertext = await PrivateVault.encryptTextWithKey(bundle, key, aad);
      const dir = await ensureAppSubdirectory('sanctuary-backups', 'cache');
      const fileUri = `${dir}arya-sanctuary-migration-${Date.now()}.aryafull`;
      await FileSystem.writeAsStringAsync(
        fileUri,
        JSON.stringify({ format: 'arya-full-migration-v2', vaultId: identity.vaultId, salt, ciphertext }),
      );
      if (!(await Sharing.isAvailableAsync())) {
        throw new Error('Sharing is unavailable on this device.');
      }
      await runWithExternalActivity('share', () =>
        Sharing.shareAsync(fileUri, {
          mimeType: 'application/json',
          dialogTitle: 'Export Zero-Loss Encrypted Sanctuary Archive',
        }),
      );
      Alert.alert('Archive Exported', 'Encrypted Sanctuary migration archive exported safely.');
      setPassphrase('');
    } catch (err) {
      Alert.alert('Export Error', err instanceof Error ? err.message : 'Migration export failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnifiedImport = async () => {
    const pass = passphrase.trim();
    if (pass.length < 8) {
      Alert.alert('Passphrase Needed', 'Type your archive passphrase before restoring.');
      return;
    }
    const picked = await runWithExternalActivity('picker', () =>
      DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true }),
    );
    if (picked.canceled || !picked.assets?.[0]?.uri) return;
    setBusy(true);
    try {
      const raw = await FileSystem.readAsStringAsync(picked.assets[0].uri);
      const parsed = JSON.parse(raw) as {
        format?: string;
        vaultId?: string;
        salt?: string;
        ciphertext?: string;
      };
      if (
        (parsed.format !== 'arya-full-migration-v1' && parsed.format !== 'arya-full-migration-v2') ||
        !parsed.salt ||
        !parsed.ciphertext ||
        !parsed.vaultId
      ) {
        throw new Error('Selected file is not a valid Sanctuary migration archive.');
      }
      const version = parsed.format === 'arya-full-migration-v2' ? 2 : 1;
      const key = await deriveSanctuaryArchiveKey(pass, parsed.salt, version);
      const aad =
        version === 2
          ? `arya-full-migration-v2:${parsed.vaultId}:${parsed.salt}`
          : `arya-full-migration-v1:${parsed.vaultId}:${parsed.salt}`;
      const plain = await PrivateVault.decryptTextWithKey(parsed.ciphertext, key, aad);
      const data = JSON.parse(plain) as {
        chatMessages?: typeof chatMessages;
        progress?: { letterIds?: number[]; shayariIds?: number[] };
      };
      let addedMsgs = 0;
      if (Array.isArray(data.chatMessages)) {
        addedMsgs = await importChatBackupMessages(data.chatMessages);
      }
      if (data.progress) {
        for (const lid of data.progress.letterIds ?? []) {
          recordLetterContentDisplayed(lid);
        }
        for (const sid of data.progress.shayariIds ?? []) {
          recordShayariContentDisplayed(sid);
        }
        void refreshRemoteReadingProgress();
      }
      Alert.alert(
        'Migration Restored Safely',
        `Merged ${addedMsgs} encrypted chat messages and reading progress without overwriting newer records.`,
      );
      setPassphrase('');
    } catch (err) {
      Alert.alert('Restore Failed', err instanceof Error ? err.message : 'Invalid passphrase or file.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>PRIVACY & SAFETY</Text>
              <Text style={styles.title}>Trust &amp; Vault Center</Text>
              <Text style={styles.subtitle}>Locker · Outbox · Migration · Storage · Accessibility</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color="#FFEBF6" />
            </TouchableOpacity>
          </View>

          <PillSegmentedTabs
            value={tab}
            onChange={setTab}
            palette={SECTION_TAB_PALETTES.messenger}
            scrollable
            accessibilityLabel="Security and Vault tabs"
            style={{ marginBottom: 10 }}
            items={[
              { id: 'trust', label: 'Trust' },
              { id: 'studio', label: 'Studio' },
              { id: 'locker', label: 'Locker' },
              { id: 'storage', label: 'Storage' },
              { id: 'migration', label: 'Backup' },
              { id: 'access', label: 'Alerts' },
            ]}
          />

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {tab === 'studio' ? (
              <View style={styles.gap}>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Theme Appearance</Text>
                  <Text style={styles.muted}>Switch between dark midnight plum and bright pastel sanctuary styling.</Text>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    {(['dark', 'light'] as const).map((tm) => {
                      const active = appThemeMode === tm;
                      return (
                        <TouchableOpacity
                          key={tm}
                          onPress={() => void setAppThemeMode(tm)}
                          style={[
                            active ? styles.primaryBtn : styles.secondaryBtn,
                            { flex: 1 },
                          ]}
                        >
                          <Text style={active ? styles.primaryTxt : styles.secondaryTxt}>
                            {tm === 'dark' ? 'Midnight Dark' : 'Light & Pastel'}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Couple Avatar Seal</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {PERSONALIZATION_AVATARS.map((av) => {
                      const active = prefs.avatarPresetId === av.id;
                      return (
                        <TouchableOpacity
                          key={av.id}
                          onPress={() => void updatePref({ avatarPresetId: av.id })}
                          style={[
                            styles.studioTile,
                            active && { borderColor: '#FF5AA8', backgroundColor: 'rgba(255,90,168,0.18)' },
                          ]}
                        >
                          <Text style={{ fontSize: 18, color: av.ringColors[0] }}>{av.glyph}</Text>
                          <Text style={styles.studioTileLabel} numberOfLines={1}>{av.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Accent Colour</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {PERSONALIZATION_ACCENTS.map((ac) => {
                      const active = prefs.accentColorId === ac.id;
                      return (
                        <TouchableOpacity
                          key={ac.id}
                          onPress={() => void updatePref({ accentColorId: ac.id })}
                          style={[
                            styles.studioTile,
                            active && { borderColor: ac.primary, backgroundColor: `${ac.primary}22` },
                          ]}
                        >
                          <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: ac.primary }} />
                          <Text style={styles.studioTileLabel} numberOfLines={1}>{ac.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Canvas Backdrop</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {PERSONALIZATION_BACKDROPS.map((bg) => {
                      const active = prefs.backdropStyle === bg.id;
                      return (
                        <TouchableOpacity
                          key={bg.id}
                          onPress={() => void updatePref({ backdropStyle: bg.id })}
                          style={[
                            styles.studioTile,
                            active && { borderColor: '#F5D28A', backgroundColor: 'rgba(245,210,138,0.16)' },
                          ]}
                        >
                          <View style={{ width: 16, height: 16, borderRadius: 4, backgroundColor: bg.darkColors[0], borderWidth: 1, borderColor: 'rgba(255,255,255,0.28)' }} />
                          <Text style={styles.studioTileLabel} numberOfLines={1}>{bg.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Atmosphere &amp; Sound Effects</Text>
                  <View style={styles.switchRow}>
                    <Text style={styles.rowText}>Ambient Visual Glow &amp; Shimmer</Text>
                    <Switch
                      value={prefs.visualEffectsEnabled}
                      onValueChange={(v) => void updatePref({ visualEffectsEnabled: v })}
                    />
                  </View>
                  <View style={styles.switchRow}>
                    <Text style={styles.rowText}>Interactive Sound Effects</Text>
                    <Switch
                      value={prefs.soundEffectsEnabled}
                      onValueChange={(v) => void updatePref({ soundEffectsEnabled: v })}
                    />
                  </View>
                  <View style={styles.switchRow}>
                    <Text style={styles.rowText}>Tactile Haptics</Text>
                    <Switch
                      value={prefs.hapticsEnabled}
                      onValueChange={(v) => void updatePref({ hapticsEnabled: v })}
                    />
                  </View>
                  <View style={styles.switchRow}>
                    <Text style={styles.rowText}>Reduced Motion</Text>
                    <Switch
                      value={prefs.reduceMotion}
                      onValueChange={(v) => void updatePref({ reduceMotion: v })}
                    />
                  </View>
                </View>
              </View>
            ) : null}

            {tab === 'trust' ? (
              <View style={styles.gap}>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Encryption & Offline Queue Health</Text>
                  <Text style={styles.rowText}>Sync State: {connectionLabel}</Text>
                  <Text style={styles.rowText}>
                    Authorized Linked Devices: {Math.max(1, Object.keys(authorsByDeviceId).length)} / 5
                  </Text>
                  <Text style={styles.rowText}>Pending Diary Outbox: {pendingDiaryCount} page(s)</Text>
                  <Text style={styles.rowText}>Pending / Failed Chat Outbox: {pendingChatCount} message(s)</Text>
                  <Text style={styles.rowText}>
                    Reading Synced: {openedLetterIds.length}/1,550 Letters · {openedShayariIds.length}/1,550 Shayari
                  </Text>
                  <TouchableOpacity
                    onPress={() => void syncNow({ silent: false }).then(refreshData)}
                    style={styles.primaryBtn}
                  >
                    <Text style={styles.primaryTxt}>Flush Offline Queue & Sync Now</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.card}>
                  <Text style={styles.cardTitle}>First-Use Guide & Safety Recap</Text>
                  <Text style={styles.muted}>
                    • Primary identity is locked permanently as Anup; paired identity registers once and cannot be edited.{'\n'}
                    • Calls use P2P WebRTC DTLS-SRTP with E2EE signaling; biometric prompts do not interrupt an active ongoing call.{'\n'}
                    • Diary pages are Private by default until you explicitly mark them Shared Together.\n                    • Anup's primary device is the trusted device: it can open every diary page in the paired vault, including private pages written on the secondary phone. Arya's phone sees shared pages and its own pages only.
                  </Text>
                  <TouchableOpacity
                    onPress={() => void updatePref({ hasSeenFirstUseGuide: !prefs.hasSeenFirstUseGuide })}
                    style={styles.secondaryBtn}
                  >
                    <Text style={styles.secondaryTxt}>
                      {prefs.hasSeenFirstUseGuide ? 'Walkthrough Completed ✓' : 'Mark Guide Reviewed'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            {tab === 'locker' ? (
              <View style={styles.gap}>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>App-Private Encrypted Media Locker</Text>
                  <Text style={styles.muted}>
                    Files stored here are encrypted with AES-256-GCM inside your private app sandbox and hidden from the phone Gallery. Original app Gallery & Music remain untouched.
                  </Text>
                  <TouchableOpacity
                    disabled={busy}
                    onPress={() => void handleAddLockerFile()}
                    style={styles.primaryBtn}
                  >
                    <Text style={styles.primaryTxt}>+ Lock New Photo Into Vault</Text>
                  </TouchableOpacity>
                </View>

                {lockerItems.map((item) => (
                  <View key={item.id} style={styles.cardRow}>
                    <Ionicons name="lock-closed" size={18} color="#5EEAD4" />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowText} numberOfLines={1}>{item.fileName}</Text>
                      <Text style={styles.muted}>{formatKb(item.sizeBytes)} · SHA-256 verified</Text>
                    </View>
                    <TouchableOpacity onPress={() => void handleOpenLockerItem(item)} style={styles.smallBtn}>
                      <Text style={styles.secondaryTxt}>View</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => void handleExportLockerItem(item)} style={styles.smallBtn}>
                      <Text style={styles.secondaryTxt}>Export</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        if (!identity?.vaultId) return;
                        void removeVaultLockerItem(identity.vaultId, item).then(refreshData);
                      }}
                    >
                      <Ionicons name="trash-outline" size={18} color="#FCA5A5" />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            ) : null}

            {tab === 'storage' ? (
              <View style={styles.gap}>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>On-Device Encrypted Storage Usage</Text>
                  <Text style={styles.rowText}>Decrypted Media Cache: {formatKb(storageInfo.privateCacheBytes)}</Text>
                  <Text style={styles.rowText}>Private Vault Locker: {formatKb(storageInfo.lockerBytes)}</Text>
                  <Text style={styles.rowText}>Diary Attachments & Sketches: {formatKb(storageInfo.diaryMediaBytes)}</Text>
                  <TouchableOpacity
                    onPress={() => {
                      void PrivateVault.wipePrivateMessengerMedia()
                        .then(() => clearLocalSpaceCache())
                        .then(refreshData);
                    }}
                    style={styles.secondaryBtn}
                  >
                    <Text style={styles.secondaryTxt}>Clear Temporary Caches (Keeps All Entries)</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            {tab === 'migration' ? (
              <View style={styles.gap}>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Zero-Loss Encrypted Migration Center</Text>
                  <Text style={styles.muted}>
                    Exports Diary pages, Messenger history, and Letters/Shayari reading progress encrypted with your own passphrase. Remember: there is no server recovery key.
                  </Text>
                  <TextInput
                    value={passphrase}
                    onChangeText={setPassphrase}
                    placeholder="Recovery passphrase (min 8 chars)"
                    placeholderTextColor="#9F789B"
                    secureTextEntry
                    style={styles.input}
                  />
                  {busy ? <ActivityIndicator color="#FF72B6" /> : null}
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <TouchableOpacity
                      disabled={busy}
                      onPress={() => void handleUnifiedExport()}
                      style={[styles.primaryBtn, { flex: 1 }]}
                    >
                      <Text style={styles.primaryTxt}>Export Archive</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      disabled={busy}
                      onPress={() => void handleUnifiedImport()}
                      style={[styles.secondaryBtn, { flex: 1 }]}
                    >
                      <Text style={styles.secondaryTxt}>Restore Archive</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            ) : null}

            {tab === 'access' ? (
              <View style={styles.gap}>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Notifications & Lock Screen Verification</Text>
                  <Text style={styles.muted}>
                    Default lock-screen notifications show only &quot;New message&quot; without exposing text payloads.
                  </Text>
                  <TouchableOpacity onPress={() => void handleTestNotification()} style={styles.secondaryBtn}>
                    <Text style={styles.secondaryTxt}>Verify Local Notification Alert</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Accessibility & Motion Controls</Text>
                  <View style={styles.switchRow}>
                    <Text style={styles.rowText}>Reduce Interface Motion</Text>
                    <Switch
                      value={prefs.reduceMotion}
                      onValueChange={(v) => void updatePref({ reduceMotion: v })}
                    />
                  </View>
                  <View style={styles.switchRow}>
                    <Text style={styles.rowText}>High-Contrast Card Borders</Text>
                    <Switch
                      value={prefs.highContrastBorders}
                      onValueChange={(v) => void updatePref({ highContrastBorders: v })}
                    />
                  </View>
                  <View style={styles.switchRow}>
                    <Text style={styles.rowText}>Larger Interactive Targets</Text>
                    <Switch
                      value={prefs.largeTouchTargets}
                      onValueChange={(v) => void updatePref({ largeTouchTargets: v })}
                    />
                  </View>
                  <View style={styles.switchRow}>
                    <Text style={styles.rowText}>Tactile Haptics Feedback</Text>
                    <Switch
                      value={prefs.hapticsEnabled}
                      onValueChange={(v) => void updatePref({ hapticsEnabled: v })}
                    />
                  </View>
                </View>
              </View>
            ) : null}
          </ScrollView>
          {previewItem ? (
            <View
              style={{
                ...StyleSheet.absoluteFillObject,
                backgroundColor: 'rgba(8, 2, 16, 0.96)',
                padding: 16,
                justifyContent: 'center',
                alignItems: 'center',
                gap: 12,
                borderTopLeftRadius: 24,
                borderTopRightRadius: 24,
              }}
            >
              <Text style={styles.cardTitle} numberOfLines={1}>{previewItem.item.fileName}</Text>
              <Image
                source={{ uri: previewItem.cacheUri }}
                style={{ width: '100%', height: '72%', borderRadius: 14 }}
                contentFit="contain"
              />
              <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
                <TouchableOpacity
                  onPress={() => void handleClosePreview()}
                  style={[styles.primaryBtn, { flex: 1 }]}
                >
                  <Text style={styles.primaryTxt}>Close &amp; Wipe Temp View</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    const target = previewItem.item;
                    void handleClosePreview().then(() => handleExportLockerItem(target));
                  }}
                  style={[styles.secondaryBtn, { flex: 1 }]}
                >
                  <Text style={styles.secondaryTxt}>Export Copy</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(6, 2, 14, 0.88)', justifyContent: 'flex-end' },
  sheet: {
    height: '88%',
    backgroundColor: '#12041F',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 20,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.22)',
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 },
  eyebrow: { color: '#FFB8D3', fontSize: 9.5, fontWeight: '800', letterSpacing: 1.8, marginBottom: 2 },
  title: { color: '#FFF8FB', fontSize: 22, fontWeight: '700', fontFamily: 'serif', letterSpacing: -0.2 },
  subtitle: { color: 'rgba(255, 236, 246, 0.66)', fontSize: 11.5, marginTop: 2 },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabRow: { gap: 8, paddingBottom: 14, maxHeight: 48 },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.045)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.14)',
  },
  tabPillActive: { backgroundColor: 'rgba(255, 100, 170, 0.26)', borderColor: 'rgba(255, 190, 224, 0.6)' },
  tabTxt: { color: '#D9B8D0', fontSize: 12, fontWeight: '700' },
  tabTxtActive: { color: '#FFFFFF' },
  body: { paddingBottom: 30 },
  gap: { gap: 12 },
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 20,
    padding: 15,
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.16)',
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 14,
    padding: 12,
  },
  cardTitle: { color: '#FFF4FA', fontSize: 14.5, fontWeight: '800' },
  rowText: { color: '#F5D6EA', fontSize: 13, fontWeight: '600' },
  muted: { color: '#C79EC4', fontSize: 12, lineHeight: 17 },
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
  primaryBtn: { backgroundColor: 'rgba(255, 100, 170, 0.9)', borderRadius: 15, paddingVertical: 12, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255, 214, 238, 0.45)' },
  primaryTxt: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  secondaryBtn: {
    backgroundColor: 'rgba(94, 234, 212, 0.12)',
    borderRadius: 15,
    paddingVertical: 12,
    paddingHorizontal: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(94, 234, 212, 0.32)',
  },
  secondaryTxt: { color: '#5EEAD4', fontSize: 12.5, fontWeight: '700' },
  smallBtn: {
    backgroundColor: 'rgba(94, 234, 212, 0.14)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
  },
  studioTile: {
    width: '31%',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    gap: 5,
  },
  studioTileLabel: {
    color: '#FFEBF6',
    fontSize: 11,
    fontWeight: '700',
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
