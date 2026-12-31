import React, { useEffect, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import {
  checkPeerSchemaCompatibility,
  UNIVERSAL_SYNC_SCHEMA_VERSION,
} from '@/services/sync/universalSyncEngine';
import {
  DEFAULT_MEDIA_STORAGE_SETTINGS,
  loadMediaStorageSettings,
  saveMediaStorageSettings,
  type MediaPrivacyAndStorageSettings,
} from '@/services/media/sharedMediaManager';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

function DeviceDashboardContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useSanctuaryTheme();
  const { isPrimaryDevice, openDeviceManagement } = usePrivateAccess();
  const privateSpace = useOptionalPrivateSpace();
  const [prefs, setPrefs] = useState<MediaPrivacyAndStorageSettings>(
    DEFAULT_MEDIA_STORAGE_SETTINGS,
  );
  const [wifiIp, setWifiIp] = useState<string | null>(null);

  useEffect(() => {
    void loadMediaStorageSettings().then(setPrefs);
    void AaruAudioSystem.getLocalWifiIpAddress().then(setWifiIp);
  }, []);

  const updatePref = async (patch: Partial<MediaPrivacyAndStorageSettings>) => {
    const next = await saveMediaStorageSettings(patch);
    setPrefs(next);
  };

  const myDeviceId = privateSpace?.identity?.deviceId ?? '';
  const authors = Object.values(privateSpace?.authorsByDeviceId ?? {});
  const partnerAuthor = authors.find((a) => a.deviceId !== myDeviceId) ?? null;
  const partnerOnline = Boolean(partnerAuthor?.isOnline);
  const connLabel = privateSpace?.connectionLabel ?? 'Offline';
  const peerSchemaCompat = checkPeerSchemaCompatibility(privateSpace?.peerSyncSchemaVersion);
  const lastSeenRaw = partnerAuthor?.liveLastSeenAt ?? partnerAuthor?.signalLastSeenAt ?? null;
  const lastSeenLabel = lastSeenRaw ? new Date(lastSeenRaw).toLocaleString() : 'Unknown';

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
            <Text style={[styles.eyebrow, { color: theme.goldAccent }]}>PAIRED TWO-PHONE STATUS</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Devices & Privacy</Text>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderStrong }]}>
          <View style={styles.rowBetween}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Partner Connection</Text>
            <View
              style={[
                styles.dot,
                { backgroundColor: partnerOnline ? '#34D399' : '#94A3B8' },
              ]}
            />
          </View>
          <Text style={[styles.metaTxt, { color: theme.textSecondary }]}>
            State: {connLabel} · Sync Protocol v{UNIVERSAL_SYNC_SCHEMA_VERSION}
            {privateSpace?.peerSyncSchemaVersion ? ` (Partner v${privateSpace.peerSyncSchemaVersion})` : ''}
          </Text>
          {peerSchemaCompat.requiresUpgrade && peerSchemaCompat.message ? (
            <Text style={{ color: '#F59E0B', fontSize: 12, fontWeight: '700' }}>
              {peerSchemaCompat.message}
            </Text>
          ) : null}
          <Text style={[styles.metaTxt, { color: theme.textSecondary }]}>
            Partner Heartbeat: {partnerOnline ? 'Active in foreground recently' : `Last active: ${lastSeenLabel}`}
          </Text>
          <Text style={[styles.metaTxt, { color: theme.textSecondary }]}>
            Local Wi-Fi LAN: {wifiIp ? `Connected (${wifiIp})` : 'Not on private Wi-Fi LAN'}
          </Text>
          <Text style={[styles.noteTxt, { color: theme.textMuted }]}>
            Presence reflects verified app heartbeats only and never reads or shares precise GPS location.
          </Text>
          {authors.length > 0 && (
            <View style={styles.devList}>
              {authors.map((a) => (
                <Text key={a.deviceId} style={[styles.devItem, { color: theme.textPrimary }]}>
                  • {a.displayName || (a.role === 'primary' ? 'Primary' : 'Partner')} ({a.role}) · {a.deviceId === myDeviceId ? 'This Phone' : 'Partner Phone'}
                </Text>
              ))}
            </View>
          )}
          <TouchableOpacity
            onPress={openDeviceManagement}
            style={[styles.btn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
          >
            <Ionicons name="shield-checkmark-outline" size={16} color={theme.accentPrimary} />
            <Text style={[styles.btnTxt, { color: theme.accentPrimary }]}>
              {isPrimaryDevice ? 'Manage / Revoke Paired Devices' : 'Inspect Device Security'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Media & Notification Privacy</Text>
          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>Retain Metadata After Library Remove</Text>
            <Switch
              value={prefs.retainMetadataOnRemove}
              onValueChange={(v) => void updatePref({ retainMetadataOnRemove: v })}
            />
          </View>
          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>Hide Previews in Notifications</Text>
            <Switch
              value={prefs.hideNotificationPreviews}
              onValueChange={(v) => void updatePref({ hideNotificationPreviews: v })}
            />
          </View>
          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>Wi-Fi Only Large Transfers</Text>
            <Switch
              value={prefs.wifiOnlyTransfers}
              onValueChange={(v) => void updatePref({ wifiOnlyTransfers: v })}
            />
          </View>
          <Text style={[styles.noteTxt, { color: theme.textMuted }]}>
            All user files stay private on device until explicitly shared. Revoking a partner blocks new sessions and future transfers; files previously downloaded to a device remain under that user's local storage.
          </Text>
        </View>

        <View style={styles.quickNavRow}>
          <TouchableOpacity
            onPress={() => router.push('/transfer-manager' as never)}
            style={[styles.quickCard, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
          >
            <Ionicons name="swap-vertical-outline" size={18} color={theme.goldAccent} />
            <Text style={[styles.quickTxt, { color: theme.textPrimary }]}>Transfers</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push('/storage-dashboard' as never)}
            style={[styles.quickCard, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
          >
            <Ionicons name="folder-outline" size={18} color={theme.goldAccent} />
            <Text style={[styles.quickTxt, { color: theme.textPrimary }]}>Storage</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

export default function DeviceDashboardScreen() {
  return (
    <PrivateContentGate>
      <DeviceDashboardContent />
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
  card: { padding: 15, borderRadius: 16, borderWidth: 1, gap: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  cardTitle: { fontSize: 15, fontWeight: '800', fontFamily: SERIF },
  metaTxt: { fontSize: 13, lineHeight: 19 },
  noteTxt: { fontSize: 11.5, lineHeight: 16 },
  devList: { marginTop: 4, gap: 3 },
  devItem: { fontSize: 12.5, fontWeight: '600' },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, marginTop: 4 },
  btnTxt: { fontSize: 12.5, fontWeight: '700' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  switchLabel: { fontSize: 13, fontWeight: '700', flex: 1, paddingRight: 10 },
  quickNavRow: { flexDirection: 'row', gap: 10 },
  quickCard: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, borderRadius: 14, borderWidth: 1 },
  quickTxt: { fontSize: 13, fontWeight: '700' },
});
