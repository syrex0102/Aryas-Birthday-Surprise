import React, { useCallback, useEffect, useRef, useState } from 'react';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import * as Notifications from 'expo-notifications';
import { usePrivateSpace } from '@/context/PrivateSpaceContext';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import {
  ensureAndroidNotificationChannels,
  registerDevicePushToken,
  requestNotificationPermission,
} from '@/services/notifications/pushRegistration';
import {
  BUILT_IN_RINGTONES,
  deleteCustomRingtone,
  getRingtoneDisplayInfo,
  importCustomRingtone,
  resolveRingtonePreviewSource,
  renameCustomRingtone,
  resolveRingtoneTarget,
  selectCallRingtone,
  setCallVibrationEnabled,
  useCallRingtonePrefs,
  type RingtoneTarget,
} from '@/services/calls/ringtoneStore';

const PREVIEW_MAX_MS = 8000;

function CallSettingsScreenContent() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const prefs = useCallRingtonePrefs();
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [renameSaving, setRenameSaving] = useState(false);
  const previewPlayerRef = useRef<AudioPlayer | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [fullScreenBlocked, setFullScreenBlocked] = useState(false);
  const [notificationsBlocked, setNotificationsBlocked] = useState(false);
  const privateSpace = usePrivateSpace();
  const { runWithExternalActivity } = usePrivateAccess();
  const { pause: pauseBackgroundMusic } = useMusicPlayer();

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const check = () => {
      void AaruAudioSystem.canUseFullScreenIntent()
        .then((allowed) => setFullScreenBlocked(!allowed))
        .catch(() => undefined);
    };
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const check = () => {
      void Notifications.getPermissionsAsync()
        .then((permission) => setNotificationsBlocked(!permission.granted))
        .catch(() => undefined);
    };
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => sub.remove();
  }, []);

  const handleAllowNotifications = useCallback(async () => {
    const granted = await requestNotificationPermission();
    setNotificationsBlocked(!granted);
    if (!granted) return;
    await ensureAndroidNotificationChannels();
    const identity = privateSpace.identity;
    if (!identity) return;
    await registerDevicePushToken(identity.vaultId, identity.deviceId, {
      messages: !privateSpace.conversationMuted,
      calls: true,
      preview: privateSpace.notificationPrivacyMode,
      sound: privateSpace.notificationSoundId !== 'silent',
      vibrate: true,
    }).catch(() => undefined);
  }, [privateSpace]);

  const stopPreview = useCallback(() => {
    if (previewTimerRef.current) {
      clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    const player = previewPlayerRef.current;
    previewPlayerRef.current = null;
    if (player) {
      try {
        player.pause();
        player.remove();
      } catch {
        // Ignore preview cleanup errors.
      }
    }
    setPreviewingId(null);
  }, []);

  useEffect(() => {
    return () => {
      if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
      const player = previewPlayerRef.current;
      previewPlayerRef.current = null;
      if (player) {
        try {
          player.pause();
          player.remove();
        } catch {
          // Ignore preview cleanup errors.
        }
      }
    };
  }, []);

  const handlePreview = useCallback(
    (target: RingtoneTarget, id: string) => {
      if (previewingId === id) {
        stopPreview();
        return;
      }
      stopPreview();
      pauseBackgroundMusic();
      try {
        const player = createAudioPlayer(resolveRingtonePreviewSource(target));
        previewPlayerRef.current = player;
        player.play();
        setPreviewingId(id);
        previewTimerRef.current = setTimeout(() => stopPreview(), PREVIEW_MAX_MS);
      } catch {
        Alert.alert('Preview unavailable', 'This ringtone could not be played on this device.');
      }
    },
    [pauseBackgroundMusic, previewingId, stopPreview],
  );

  const handleSelect = useCallback(
    async (id: string) => {
      try {
        await selectCallRingtone(id);
      } catch {
        Alert.alert('Could not save ringtone', 'Please try again.');
      }
    },
    [],
  );

  const handleToggleVibration = useCallback(async (enabled: boolean) => {
    try {
      await setCallVibrationEnabled(enabled);
    } catch {
      Alert.alert('Could not save setting', 'Please try again.');
    }
  }, []);

  const handleImport = useCallback(async () => {
    if (importing) return;
    setImporting(true);
    try {
      const result = await runWithExternalActivity('picker', () => importCustomRingtone());
      if (!result.canceled) {
        stopPreview();
        Alert.alert('Ringtone added', `"${result.ringtone.name}" is now your incoming-call ringtone.`);
      }
    } catch (err) {
      Alert.alert(
        'Import failed',
        err instanceof Error ? err.message : 'The selected audio file could not be imported.',
      );
    } finally {
      setImporting(false);
    }
  }, [importing, runWithExternalActivity, stopPreview]);

  const handleDeleteCustom = useCallback(
    (id: string, name: string) => {
      Alert.alert('Delete ringtone?', `Remove "${name}" from your custom ringtones?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            if (previewingId === id) stopPreview();
            void deleteCustomRingtone(id).catch(() => {
              Alert.alert('Could not delete', 'Please try again.');
            });
          },
        },
      ]);
    },
    [previewingId, stopPreview],
  );

  const handleSaveRename = useCallback(async () => {
    if (!renaming || renameSaving) return;
    const clean = renaming.name.trim();
    if (!clean) {
      Alert.alert('Name needed', 'Enter a name for this ringtone.');
      return;
    }
    setRenameSaving(true);
    try {
      await renameCustomRingtone(renaming.id, clean);
      setRenaming(null);
    } catch {
      Alert.alert('Could not rename', 'Please try again.');
    } finally {
      setRenameSaving(false);
    }
  }, [renaming, renameSaving]);

  const selectedInfo = getRingtoneDisplayInfo(prefs);

  return (
    <LinearGradient colors={['#120422', '#1D0733', '#0B0116']} style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, 14) + 8, paddingBottom: Math.max(insets.bottom, 16) + 32 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/messenger'))}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="chevron-back" size={22} color="#FFEBF6" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>CALLS & RINGTONES</Text>
            <Text style={styles.title}>Call Settings</Text>
            <Text style={styles.subtitle}>Ringtones and vibration for incoming calls</Text>
          </View>
        </View>

        <View style={styles.currentCard}>
          <View style={styles.currentIcon}>
            <Ionicons name="call" size={20} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.currentLbl}>Current ringtone</Text>
            <Text style={styles.currentName}>{selectedInfo.name}</Text>
            <Text style={styles.currentSub}>
              {selectedInfo.subtitle} · {prefs.vibrationEnabled ? 'Vibration on' : 'Vibration off'}
            </Text>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={styles.rowLeft}>
              <View style={styles.iconBubble}>
                <Ionicons name="phone-portrait-outline" size={18} color="#FF8FC7" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>Vibrate on incoming calls</Text>
                <Text style={styles.rowSub}>The phone vibrates while a call is ringing</Text>
              </View>
            </View>
            <Switch
              value={prefs.vibrationEnabled}
              onValueChange={(value) => void handleToggleVibration(value)}
              trackColor={{ false: 'rgba(255,255,255,0.16)', true: '#D92D8A' }}
              thumbColor="#FFF4FA"
            />
          </View>
        </View>

        {notificationsBlocked && (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <View style={styles.rowLeft}>
                <View style={styles.iconBubble}>
                  <Ionicons name="notifications-off-outline" size={18} color="#FF8FC7" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>Call notifications are off</Text>
                  <Text style={styles.rowSub}>
                    Allow notifications so your partner can call you and your phone rings even
                    when the app is closed.
                  </Text>
                </View>
              </View>
            </View>
            <TouchableOpacity
              onPress={() => void handleAllowNotifications()}
              style={styles.fullScreenBtn}
              accessibilityRole="button"
              accessibilityLabel="Allow call notifications"
            >
              <Text style={styles.fullScreenBtnTxt}>Allow Notifications</Text>
            </TouchableOpacity>
          </View>
        )}

        {fullScreenBlocked && (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <View style={styles.rowLeft}>
                <View style={styles.iconBubble}>
                  <Ionicons name="phone-portrait-outline" size={18} color="#FF8FC7" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>Full-screen call alerts</Text>
                  <Text style={styles.rowSub}>
                    Allow this so incoming calls show a full-screen call screen over the lock screen
                    and home screen.
                  </Text>
                </View>
              </View>
            </View>
            <TouchableOpacity
              onPress={() => void AaruAudioSystem.openFullScreenIntentSettings()}
              style={styles.fullScreenBtn}
              accessibilityRole="button"
              accessibilityLabel="Open full-screen alert setting"
            >
              <Text style={styles.fullScreenBtnTxt}>Allow Full-Screen Alerts</Text>
            </TouchableOpacity>
          </View>
        )}

        <Text style={styles.sectionLbl}>BUILT-IN RINGTONES</Text>
        {BUILT_IN_RINGTONES.map((tone) => {
          const selected = prefs.selectedRingtoneId === tone.id;
          const playing = previewingId === tone.id;
          const target: RingtoneTarget = resolveRingtoneTarget(prefs, tone.id);
          return (
            <TouchableOpacity
              key={tone.id}
              activeOpacity={0.85}
              onPress={() => void handleSelect(tone.id)}
              style={[styles.toneCard, selected && styles.toneCardSelected]}
              accessibilityRole="button"
              accessibilityLabel={`${tone.name}${selected ? ', selected' : ''}`}
            >
              <TouchableOpacity
                onPress={() => handlePreview(target, tone.id)}
                style={[styles.playBtn, playing && styles.playBtnActive]}
                accessibilityRole="button"
                accessibilityLabel={playing ? `Stop preview of ${tone.name}` : `Preview ${tone.name}`}
              >
                <Ionicons name={playing ? 'stop' : 'play'} size={18} color="#FFF4FA" />
              </TouchableOpacity>
              <View style={{ flex: 1 }}>
                <Text style={styles.toneName}>{tone.name}</Text>
                <Text style={styles.toneSub}>{tone.subtitle}</Text>
              </View>
              <Ionicons
                name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={selected ? '#5EEAD4' : 'rgba(255,235,246,0.35)'}
              />
            </TouchableOpacity>
          );
        })}

        <Text style={styles.sectionLbl}>CUSTOM RINGTONES</Text>
        {prefs.customRingtones.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTxt}>
              No custom ringtones yet. Import a song or clip from your phone.
            </Text>
          </View>
        ) : (
          prefs.customRingtones.map((tone) => {
            const selected = prefs.selectedRingtoneId === tone.id;
            const playing = previewingId === tone.id;
            const target: RingtoneTarget = { kind: 'custom', id: tone.id, uri: tone.uri };
            return (
              <TouchableOpacity
                key={tone.id}
                activeOpacity={0.85}
                onPress={() => void handleSelect(tone.id)}
                style={[styles.toneCard, selected && styles.toneCardSelected]}
                accessibilityRole="button"
                accessibilityLabel={`${tone.name}${selected ? ', selected' : ''}`}
              >
                <TouchableOpacity
                  onPress={() => handlePreview(target, tone.id)}
                  style={[styles.playBtn, playing && styles.playBtnActive]}
                  accessibilityRole="button"
                  accessibilityLabel={playing ? `Stop preview of ${tone.name}` : `Preview ${tone.name}`}
                >
                  <Ionicons name={playing ? 'stop' : 'play'} size={18} color="#FFF4FA" />
                </TouchableOpacity>
                <View style={{ flex: 1 }}>
                  <Text style={styles.toneName} numberOfLines={1}>
                    {tone.name}
                  </Text>
                  <Text style={styles.toneSub}>Custom ringtone</Text>
                </View>
                <TouchableOpacity
                  onPress={() => setRenaming({ id: tone.id, name: tone.name })}
                  style={styles.deleteBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`Rename ${tone.name}`}
                >
                  <Ionicons name="pencil-outline" size={17} color="#E8D5EC" />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => handleDeleteCustom(tone.id, tone.name)}
                  style={styles.deleteBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${tone.name}`}
                >
                  <Ionicons name="trash-outline" size={18} color="#FCA5A5" />
                </TouchableOpacity>
                <Ionicons
                  name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                  size={22}
                  color={selected ? '#5EEAD4' : 'rgba(255,235,246,0.35)'}
                />
              </TouchableOpacity>
            );
          })
        )}

        <TouchableOpacity
          onPress={() => void handleImport()}
          disabled={importing}
          style={[styles.importBtn, importing && { opacity: 0.6 }]}
          accessibilityRole="button"
          accessibilityLabel="Import custom ringtone"
        >
          {importing ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons name="musical-notes-outline" size={18} color="#FFFFFF" />
          )}
          <Text style={styles.importTxt}>
            {importing ? 'Importing…' : 'Import Ringtone from Phone'}
          </Text>
        </TouchableOpacity>
        <Text style={styles.hint}>
          Supported formats: MP3, M4A, AAC, WAV, OGG (up to 15 MB). On Android, allow full-screen
          notifications for this app so incoming calls can appear on the lock screen. Also allow
          notifications in system settings for background message and call alerts. If alerts are
          delayed, check battery optimization for this app.
        </Text>
      </ScrollView>

      {renaming ? (
        <View style={styles.renameOverlay}>
          <View style={styles.renameCard}>
            <Text style={styles.renameTitle}>Rename Ringtone</Text>
            <TextInput
              value={renaming.name}
              onChangeText={(text) => setRenaming({ ...renaming, name: text })}
              placeholder="Ringtone name"
              placeholderTextColor="#956F92"
              maxLength={40}
              autoFocus
              style={styles.renameInput}
            />
            <View style={styles.renameRow}>
              <TouchableOpacity
                style={[styles.renameBtn, styles.renameCancel]}
                onPress={() => setRenaming(null)}
                disabled={renameSaving}
              >
                <Text style={styles.renameBtnTxt}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.renameBtn, { backgroundColor: '#D92D8A' }]}
                onPress={() => void handleSaveRename()}
                disabled={renameSaving}
              >
                <Text style={styles.renameBtnTxt}>{renameSaving ? 'Saving…' : 'Save'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      ) : null}
    </LinearGradient>
  );
}

export default function CallSettingsScreen() {
  return (
    <PrivateContentGate sectionLabel="Call & Notification Settings">
      <CallSettingsScreenContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  eyebrow: {
    color: '#FFB8D3',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.8,
    marginBottom: 2,
  },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.20)',
  },
  title: {
    color: '#FFF8FB',
    fontSize: 27,
    lineHeight: 32,
    fontWeight: '700',
    fontFamily: 'serif',
    letterSpacing: -0.2,
  },
  subtitle: { color: 'rgba(255, 236, 246, 0.68)', fontSize: 12.5, marginTop: 2 },
  currentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(255, 100, 170, 0.12)',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.22)',
    padding: 15,
    marginBottom: 12,
  },
  currentIcon: {
    width: 44,
    height: 44,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 100, 170, 0.88)',
  },
  currentLbl: { color: '#FFB8D3', fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  currentName: {
    color: '#FFF8FB',
    fontSize: 18,
    fontWeight: '700',
    marginTop: 2,
  },
  currentSub: { color: '#E3C3D6', fontSize: 12, marginTop: 2 },
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.16)',
    padding: 14,
    marginBottom: 6,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  iconBubble: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(217,45,138,0.18)',
  },
  rowTitle: { color: '#FFF4FA', fontSize: 14.5, fontWeight: '700' },
  rowSub: { color: '#C7A3C4', fontSize: 12, marginTop: 2 },
  sectionLbl: {
    color: '#C7A3C4',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
    marginTop: 18,
    marginBottom: 8,
  },
  toneCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    marginBottom: 8,
  },
  toneCardSelected: {
    borderColor: 'rgba(94,234,212,0.45)',
    backgroundColor: 'rgba(94,234,212,0.08)',
  },
  playBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  playBtnActive: { backgroundColor: '#D92D8A' },
  toneName: { color: '#FFF4FA', fontSize: 15, fontWeight: '700' },
  toneSub: { color: '#C7A3C4', fontSize: 12, marginTop: 2 },
  deleteBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(252,165,165,0.10)',
  },
  emptyCard: {
    borderRadius: 14,
    padding: 14,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    marginBottom: 8,
  },
  emptyTxt: { color: '#C7A3C4', fontSize: 12.5, lineHeight: 18 },
  importBtn: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#D92D8A',
    borderRadius: 14,
    paddingVertical: 13,
  },
  importTxt: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  fullScreenBtn: {
    marginTop: 12,
    backgroundColor: '#D92D8A',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  fullScreenBtnTxt: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },
  hint: { color: '#9E86A8', fontSize: 11.5, lineHeight: 17, marginTop: 12 },
  renameOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(5,1,10,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  renameCard: {
    width: '100%',
    borderRadius: 18,
    padding: 16,
    backgroundColor: '#1D0733',
    borderWidth: 1,
    borderColor: 'rgba(255,143,199,0.35)',
    gap: 12,
  },
  renameTitle: { color: '#FFF4FA', fontSize: 16, fontWeight: '800' },
  renameInput: {
    color: '#FFF4FA',
    fontSize: 14.5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(255,255,255,0.06)',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  renameRow: { flexDirection: 'row', gap: 8 },
  renameBtn: { flex: 1, alignItems: 'center', paddingVertical: 11, borderRadius: 12 },
  renameCancel: { backgroundColor: 'rgba(255,255,255,0.10)' },
  renameBtnTxt: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },
});
