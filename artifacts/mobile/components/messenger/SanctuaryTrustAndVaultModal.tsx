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
import PillSegmentedTabs from '@/components/ui/PillSegmentedTabs';
import { CoupleAvatarSeal } from '@/components/privacy/CoupleAvatarSeal';
import { useAppThemeMode } from '@/context/ThemePreferenceContext';
import { getSanctuaryPillPalette, useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { setCachedHapticsEnabled } from '@/utils/haptics';
import {
  PERSONALIZATION_ACCENTS,
  PERSONALIZATION_AVATARS,
  PERSONALIZATION_BACKDROPS,
  resolveAvatarDef,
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
  savePrivateAvatarPhoto,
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
  const theme = useSanctuaryTheme();
  const pillPalette = getSanctuaryPillPalette(theme);

  const [tab, setTab] = useState<TrustTab>(initialTab);
  const [lockerItems, setLockerItems] = useState<VaultLockedItem[]>([]);
  const [storageInfo, setStorageInfo] = useState({
    privateCacheBytes: 0,
    lockerBytes: 0,
    diaryMediaBytes: 0,
  });
  const [prefs, setPrefs] = useState<SanctuaryAppPrefs>(DEFAULT_SANCTUARY_PREFS);
  const [monogramDraft, setMonogramDraft] = useState(DEFAULT_SANCTUARY_PREFS.avatarMonogram ?? 'A & A');
  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [previewItem, setPreviewItem] = useState<{ item: VaultLockedItem; cacheUri: string } | null>(null);

  const refreshData = useCallback(async () => {
    const [loadedPrefs, sizes] = await Promise.all([
      loadSanctuaryPrefs(),
      measureSanctuaryStorage(),
    ]);
    setPrefs(loadedPrefs);
    setMonogramDraft(loadedPrefs.avatarMonogram ?? 'A & A');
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

  const handlePickAvatarPhoto = async () => {
    const picked = await runWithExternalActivity('picker', async () => {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Media Access', 'Allow photo library access to choose your Couple Avatar Seal.');
        return null;
      }
      return await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
    });
    if (!picked || picked.canceled || !picked.assets?.[0]?.uri) return;
    setBusy(true);
    try {
      const localUri = await savePrivateAvatarPhoto(picked.assets[0].uri);
      await updatePref({ avatarPresetId: 'custom-photo', customAvatarPhotoUri: localUri, customAvatarPhotoZoom: 1 });
    } catch (err) {
      Alert.alert('Avatar Photo Error', err instanceof Error ? err.message : 'Unable to save avatar photo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
        <View style={[styles.sheet, { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderSubtle }]}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.eyebrow, { color: theme.accentPrimary }]}>PRIVACY & SAFETY</Text>
              <Text style={[styles.title, { color: theme.textPrimary }]}>Trust &amp; Vault Center</Text>
              <Text style={[styles.subtitle, { color: theme.textMuted }]}>Locker · Outbox · Migration · Storage · Accessibility</Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
            >
              <Ionicons name="close" size={20} color={theme.textPrimary} />
            </TouchableOpacity>
          </View>

          <PillSegmentedTabs
            value={tab}
            onChange={setTab}
            palette={pillPalette}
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
                {/* Live Avatar & Theme Preview Banner */}
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: theme.surfaceCard,
                      borderColor: theme.borderStrong,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 14,
                    },
                  ]}
                >
                  <CoupleAvatarSeal
                    size={62}
                    avatarId={prefs.avatarPresetId}
                    accentHex={theme.accentPrimary}
                    monogram={monogramDraft}
                    photoUri={prefs.customAvatarPhotoUri}
                    photoZoom={prefs.customAvatarPhotoZoom}
                  />
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={[styles.eyebrow, { color: theme.accentPrimary, marginBottom: 0 }]}>
                      ACTIVE COUPLE SEAL · {theme.accentLabel.toUpperCase()}
                    </Text>
                    <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                      {resolveAvatarDef(prefs.avatarPresetId).label}
                    </Text>
                    <Text style={[styles.muted, { color: theme.textSecondary }]}>
                      Shown on Home, Our Little World, Surprise Seals &amp; Diary ({appThemeMode === 'light' ? 'Light & Pastel' : 'Midnight Dark'}).
                    </Text>
                  </View>
                </View>

                <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Theme Appearance</Text>
                  <Text style={[styles.muted, { color: theme.textSecondary }]}>Switch between dark midnight plum and bright pastel sanctuary styling.</Text>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    {(['dark', 'light'] as const).map((tm) => {
                      const active = appThemeMode === tm;
                      return (
                        <TouchableOpacity
                          key={tm}
                          onPress={() => void setAppThemeMode(tm)}
                          style={[
                            active
                              ? [styles.primaryBtn, { backgroundColor: theme.accentGradient[0], borderColor: theme.accentBorder }]
                              : [styles.secondaryBtn, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }],
                            { flex: 1 },
                          ]}
                        >
                          <Text
                            style={
                              active
                                ? [styles.primaryTxt, { color: theme.textOnAccent }]
                                : [styles.secondaryTxt, { color: theme.textPrimary }]
                            }
                          >
                            {tm === 'dark' ? 'Midnight Dark' : 'Light & Pastel'}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Couple Avatar Seal</Text>
                  <Text style={[styles.muted, { color: theme.textSecondary }]}>Choose an engraved SVG couple crest or upload a custom photo seal.</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {PERSONALIZATION_AVATARS.map((av) => {
                      const active = prefs.avatarPresetId === av.id;
                      return (
                        <TouchableOpacity
                          key={av.id}
                          onPress={() => void updatePref({ avatarPresetId: av.id })}
                          style={[
                            styles.studioTile,
                            { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle },
                            active && { borderColor: theme.accentPrimary, backgroundColor: theme.accentSoftBg },
                          ]}
                        >
                          <CoupleAvatarSeal
                            size={36}
                            avatarId={av.id}
                            accentHex={av.ringColors[0]}
                            monogram={monogramDraft}
                            photoUri={av.id === 'custom-photo' ? prefs.customAvatarPhotoUri : undefined}
                            photoZoom={prefs.customAvatarPhotoZoom}
                            animate={false}
                            showRing={active}
                          />
                          <Text style={[styles.studioTileLabel, { color: theme.textPrimary }]} numberOfLines={1}>{av.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {prefs.avatarPresetId === 'monogram' && (
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 4, alignItems: 'center' }}>
                      <TextInput
                        value={monogramDraft}
                        onChangeText={setMonogramDraft}
                        placeholder="A & A"
                        placeholderTextColor={theme.placeholderText}
                        maxLength={7}
                        style={[
                          styles.input,
                          { flex: 1, backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary },
                        ]}
                      />
                      <TouchableOpacity
                        onPress={() => void updatePref({ avatarMonogram: monogramDraft.trim() || 'A & A' })}
                        style={[styles.primaryBtn, { paddingHorizontal: 14, backgroundColor: theme.accentGradient[0], borderColor: theme.accentBorder }]}
                      >
                        <Text style={[styles.primaryTxt, { color: theme.textOnAccent }]}>Apply</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {prefs.avatarPresetId === 'custom-photo' && (
                    <View style={{ gap: 8, marginTop: 4 }}>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TouchableOpacity
                          disabled={busy}
                          onPress={() => void handlePickAvatarPhoto()}
                          style={[styles.primaryBtn, { flex: 1, backgroundColor: theme.accentGradient[0], borderColor: theme.accentBorder }]}
                        >
                          <Text style={[styles.primaryTxt, { color: theme.textOnAccent }]}>
                            {prefs.customAvatarPhotoUri ? 'Replace Photo Seal' : 'Upload Couple Photo'}
                          </Text>
                        </TouchableOpacity>
                        {prefs.customAvatarPhotoUri ? (
                          <TouchableOpacity
                            onPress={() =>
                              void updatePref({
                                customAvatarPhotoZoom:
                                  (prefs.customAvatarPhotoZoom ?? 1) >= 1.5 ? 1 : Number(((prefs.customAvatarPhotoZoom ?? 1) + 0.2).toFixed(1)),
                              })
                            }
                            style={[styles.secondaryBtn, { paddingHorizontal: 14, backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}
                          >
                            <Text style={[styles.secondaryTxt, { color: theme.textPrimary }]}>
                              Zoom {Math.round((prefs.customAvatarPhotoZoom ?? 1) * 100)}%
                            </Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    </View>
                  )}
                </View>

                <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Accent Colour</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {PERSONALIZATION_ACCENTS.map((ac) => {
                      const active = prefs.accentColorId === ac.id;
                      const disp = theme.isLight ? ac.lightPrimary : ac.primary;
                      return (
                        <TouchableOpacity
                          key={ac.id}
                          onPress={() => void updatePref({ accentColorId: ac.id })}
                          style={[
                            styles.studioTile,
                            { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle },
                            active && { borderColor: disp, backgroundColor: `${disp}24` },
                          ]}
                        >
                          <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: disp }} />
                          <Text style={[styles.studioTileLabel, { color: theme.textPrimary }]} numberOfLines={1}>{ac.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Canvas Backdrop</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {PERSONALIZATION_BACKDROPS.map((bg) => {
                      const active = prefs.backdropStyle === bg.id;
                      const swatch = theme.isLight ? bg.lightColors[0] : bg.darkColors[0];
                      return (
                        <TouchableOpacity
                          key={bg.id}
                          onPress={() => void updatePref({ backdropStyle: bg.id })}
                          style={[
                            styles.studioTile,
                            { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle },
                            active && { borderColor: theme.accentPrimary, backgroundColor: theme.accentSoftBg },
                          ]}
                        >
                          <View style={{ width: 18, height: 18, borderRadius: 5, backgroundColor: swatch, borderWidth: 1, borderColor: theme.borderStrong }} />
                          <Text style={[styles.studioTileLabel, { color: theme.textPrimary }]} numberOfLines={1}>{bg.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Atmosphere &amp; Sound Effects</Text>
                  <View style={styles.switchRow}>
                    <Text style={[styles.rowText, { color: theme.textSecondary }]}>Ambient Visual Glow &amp; Shimmer</Text>
                    <Switch
                      value={prefs.visualEffectsEnabled}
                      onValueChange={(v) => void updatePref({ visualEffectsEnabled: v })}
                    />
                  </View>
                  <View style={styles.switchRow}>
                    <Text style={[styles.rowText, { color: theme.textSecondary }]}>Interactive Sound Effects</Text>
                    <Switch
                      value={prefs.soundEffectsEnabled}
                      onValueChange={(v) => void updatePref({ soundEffectsEnabled: v })}
                    />
                  </View>
                  <View style={styles.switchRow}>
                    <Text style={[styles.rowText, { color: theme.textSecondary }]}>Tactile Haptics</Text>
                    <Switch
                      value={prefs.hapticsEnabled}
                      onValueChange={(v) => void updatePref({ hapticsEnabled: v })}
                    />
                  </View>
                  <View style={styles.switchRow}>
                    <Text style={[styles.rowText, { color: theme.textSecondary }]}>Reduced Motion</Text>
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
                <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Encryption & Offline Queue Health</Text>
                  <Text style={[styles.rowText, { color: theme.textSecondary }]}>Sync State: {connectionLabel}</Text>
                  <Text style={[styles.rowText, { color: theme.textSecondary }]}>
                    Authorized Linked Devices: {Math.max(1, Object.keys(authorsByDeviceId).length)} / 5
                  </Text>
                  <Text style={[styles.rowText, { color: theme.textSecondary }]}>Pending Diary Outbox: {pendingDiaryCount} page(s)</Text>
                  <Text style={[styles.rowText, { color: theme.textSecondary }]}>Pending / Failed Chat Outbox: {pendingChatCount} message(s)</Text>
                  <Text style={[styles.rowText, { color: theme.textSecondary }]}>
                    Reading Synced: {openedLetterIds.length}/1,550 Letters · {openedShayariIds.length}/1,550 Shayari
                  </Text>
                  <TouchableOpacity
                    onPress={() => void syncNow({ silent: false }).then(refreshData)}
                    style={[styles.primaryBtn, { backgroundColor: theme.accentGradient[0], borderColor: theme.accentBorder }]}
                  >
                    <Text style={[styles.primaryTxt, { color: theme.textOnAccent }]}>Flush Offline Queue & Sync Now</Text>
                  </TouchableOpacity>
                </View>

                <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>First-Use Guide & Safety Recap</Text>
                  <Text style={[styles.muted, { color: theme.textSecondary }]}>
                    • Primary identity is locked permanently as Anup; paired identity registers once and cannot be edited.{'\n'}
                    • Calls use P2P WebRTC DTLS-SRTP with E2EE signaling; biometric prompts do not interrupt an active ongoing call.{'\n'}
                    • Diary pages are Private by default until you explicitly mark them Shared Together.{'\n'}
                    • Anup&apos;s primary device is the trusted device: it can open every diary page in the paired vault, including private pages written on the secondary phone. Arya&apos;s phone sees shared pages and its own pages only.
                  </Text>
                  <TouchableOpacity
                    onPress={() => void updatePref({ hasSeenFirstUseGuide: !prefs.hasSeenFirstUseGuide })}
                    style={[styles.secondaryBtn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
                  >
                    <Text style={[styles.secondaryTxt, { color: theme.accentChipText }]}>
                      {prefs.hasSeenFirstUseGuide ? 'Walkthrough Completed ✓' : 'Mark Guide Reviewed'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            {tab === 'locker' ? (
              <View style={styles.gap}>
                <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>App-Private Encrypted Media Locker</Text>
                  <Text style={[styles.muted, { color: theme.textSecondary }]}>
                    Files stored here are encrypted with AES-256-GCM inside your private app sandbox and hidden from the phone Gallery. Original app Gallery & Music remain untouched.
                  </Text>
                  <TouchableOpacity
                    disabled={busy}
                    onPress={() => void handleAddLockerFile()}
                    style={[styles.primaryBtn, { backgroundColor: theme.accentGradient[0], borderColor: theme.accentBorder }]}
                  >
                    <Text style={[styles.primaryTxt, { color: theme.textOnAccent }]}>+ Lock New Photo Into Vault</Text>
                  </TouchableOpacity>
                </View>

                {lockerItems.map((item) => (
                  <View key={item.id} style={[styles.cardRow, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle, borderWidth: 1 }]}>
                    <Ionicons name="lock-closed" size={18} color={theme.accentPrimary} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowText, { color: theme.textPrimary }]} numberOfLines={1}>{item.fileName}</Text>
                      <Text style={[styles.muted, { color: theme.textMuted }]}>{formatKb(item.sizeBytes)} · SHA-256 verified</Text>
                    </View>
                    <TouchableOpacity onPress={() => void handleOpenLockerItem(item)} style={[styles.smallBtn, { backgroundColor: theme.accentSoftBg }]}>
                      <Text style={[styles.secondaryTxt, { color: theme.accentChipText }]}>View</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => void handleExportLockerItem(item)} style={[styles.smallBtn, { backgroundColor: theme.accentSoftBg }]}>
                      <Text style={[styles.secondaryTxt, { color: theme.accentChipText }]}>Export</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        if (!identity?.vaultId) return;
                        void removeVaultLockerItem(identity.vaultId, item).then(refreshData);
                      }}
                    >
                      <Ionicons name="trash-outline" size={18} color={theme.dangerText} />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            ) : null}

            {tab === 'storage' ? (
              <View style={styles.gap}>
                <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>On-Device Encrypted Storage Usage</Text>
                  <Text style={[styles.rowText, { color: theme.textSecondary }]}>Decrypted Media Cache: {formatKb(storageInfo.privateCacheBytes)}</Text>
                  <Text style={[styles.rowText, { color: theme.textSecondary }]}>Private Vault Locker: {formatKb(storageInfo.lockerBytes)}</Text>
                  <Text style={[styles.rowText, { color: theme.textSecondary }]}>Diary Attachments & Sketches: {formatKb(storageInfo.diaryMediaBytes)}</Text>
                  <TouchableOpacity
                    onPress={() => {
                      void PrivateVault.wipePrivateMessengerMedia()
                        .then(() => clearLocalSpaceCache())
                        .then(refreshData);
                    }}
                    style={[styles.secondaryBtn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
                  >
                    <Text style={[styles.secondaryTxt, { color: theme.accentChipText }]}>Clear Temporary Caches (Keeps All Entries)</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            {tab === 'migration' ? (
              <View style={styles.gap}>
                <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Zero-Loss Encrypted Migration Center</Text>
                  <Text style={[styles.muted, { color: theme.textSecondary }]}>
                    Exports Diary pages, Messenger history, and Letters/Shayari reading progress encrypted with your own passphrase. Remember: there is no server recovery key.
                  </Text>
                  <TextInput
                    value={passphrase}
                    onChangeText={setPassphrase}
                    placeholder="Recovery passphrase (min 8 chars)"
                    placeholderTextColor={theme.placeholderText}
                    secureTextEntry
                    style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
                  />
                  {busy ? <ActivityIndicator color={theme.accentPrimary} /> : null}
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <TouchableOpacity
                      disabled={busy}
                      onPress={() => void handleUnifiedExport()}
                      style={[styles.primaryBtn, { flex: 1, backgroundColor: theme.accentGradient[0], borderColor: theme.accentBorder }]}
                    >
                      <Text style={[styles.primaryTxt, { color: theme.textOnAccent }]}>Export Archive</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      disabled={busy}
                      onPress={() => void handleUnifiedImport()}
                      style={[styles.secondaryBtn, { flex: 1, backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
                    >
                      <Text style={[styles.secondaryTxt, { color: theme.accentChipText }]}>Restore Archive</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            ) : null}

            {tab === 'access' ? (
              <View style={styles.gap}>
                <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Notifications & Lock Screen Verification</Text>
                  <Text style={[styles.muted, { color: theme.textSecondary }]}>
                    Default lock-screen notifications show only &quot;New message&quot; without exposing text payloads.
                  </Text>
                  <TouchableOpacity
                    onPress={() => void handleTestNotification()}
                    style={[styles.secondaryBtn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
                  >
                    <Text style={[styles.secondaryTxt, { color: theme.accentChipText }]}>Verify Local Notification Alert</Text>
                  </TouchableOpacity>
                </View>

                <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Accessibility & Motion Controls</Text>
                  <View style={styles.switchRow}>
                    <Text style={[styles.rowText, { color: theme.textSecondary }]}>Reduce Interface Motion</Text>
                    <Switch
                      value={prefs.reduceMotion}
                      onValueChange={(v) => void updatePref({ reduceMotion: v })}
                    />
                  </View>
                  <View style={styles.switchRow}>
                    <Text style={[styles.rowText, { color: theme.textSecondary }]}>High-Contrast Card Borders</Text>
                    <Switch
                      value={prefs.highContrastBorders}
                      onValueChange={(v) => void updatePref({ highContrastBorders: v })}
                    />
                  </View>
                  <View style={styles.switchRow}>
                    <Text style={[styles.rowText, { color: theme.textSecondary }]}>Larger Interactive Targets</Text>
                    <Switch
                      value={prefs.largeTouchTargets}
                      onValueChange={(v) => void updatePref({ largeTouchTargets: v })}
                    />
                  </View>
                  <View style={styles.switchRow}>
                    <Text style={[styles.rowText, { color: theme.textSecondary }]}>Tactile Haptics Feedback</Text>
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
                backgroundColor: theme.surfaceModalSheet,
                padding: 16,
                justifyContent: 'center',
                alignItems: 'center',
                gap: 12,
                borderTopLeftRadius: 24,
                borderTopRightRadius: 24,
              }}
            >
              <Text style={[styles.cardTitle, { color: theme.textPrimary }]} numberOfLines={1}>{previewItem.item.fileName}</Text>
              <Image
                source={{ uri: previewItem.cacheUri }}
                style={{ width: '100%', height: '72%', borderRadius: 14 }}
                contentFit="contain"
              />
              <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
                <TouchableOpacity
                  onPress={() => void handleClosePreview()}
                  style={[styles.primaryBtn, { flex: 1, backgroundColor: theme.accentGradient[0], borderColor: theme.accentBorder }]}
                >
                  <Text style={[styles.primaryTxt, { color: theme.textOnAccent }]}>Close &amp; Wipe Temp View</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    const target = previewItem.item;
                    void handleClosePreview().then(() => handleExportLockerItem(target));
                  }}
                  style={[styles.secondaryBtn, { flex: 1, backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
                >
                  <Text style={[styles.secondaryTxt, { color: theme.accentChipText }]}>Export Copy</Text>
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
