import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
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
import {
  cancelAndCleanupTransfer,
  pickSafCinemaDestinationFolder,
  subscribeTransferSessions,
  updateTransferState,
} from '@/services/transfer/aryaMediaBridge';
import { kickMediaBridgeQueue } from '@/services/transfer/transferCoordinator';
import {
  formatByteSize,
  isTerminalTransferState,
  type TransferSessionRecord,
  type TransferTransportKind,
} from '@/services/transfer/transferProtocol';
import {
  DEFAULT_MEDIA_STORAGE_SETTINGS,
  loadMediaStorageSettings,
  saveMediaStorageSettings,
  type MediaPrivacyAndStorageSettings,
} from '@/services/media/sharedMediaManager';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

function transportLabel(t: TransferTransportKind): string {
  switch (t) {
    case 'local_wifi_direct':
      return 'Local Wi-Fi Direct (Encrypted LAN)';
    case 'webrtc_datachannel_p2p':
      return 'Internet Peer-to-Peer (WebRTC)';
    case 'webrtc_turn_relay':
      return 'Encrypted Relay (TURN)';
    case 'encrypted_vault_relay':
      return 'Encrypted Vault Chunk Relay';
    default:
      return 'Waiting for Reachable Route';
  }
}

function TransferManagerContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useSanctuaryTheme();
  const [sessions, setSessions] = useState<TransferSessionRecord[]>([]);
  const [settings, setSettings] = useState<MediaPrivacyAndStorageSettings>(
    DEFAULT_MEDIA_STORAGE_SETTINGS,
  );
  const [wifiIp, setWifiIp] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeTransferSessions(setSessions);
    void loadMediaStorageSettings().then(setSettings);
    void AaruAudioSystem.getLocalWifiIpAddress().then(setWifiIp);
    void kickMediaBridgeQueue();
    return unsub;
  }, []);

  const handlePickFolder = useCallback(async () => {
    const picked = await pickSafCinemaDestinationFolder();
    if (!picked.granted || !picked.treeUri) return;
    const next = await saveMediaStorageSettings({
      destinationTreeUri: picked.treeUri,
      destinationLabel: picked.label,
    });
    setSettings(next);
  }, []);

  const handleToggleWifiOnly = useCallback(async (val: boolean) => {
    const next = await saveMediaStorageSettings({ wifiOnlyTransfers: val });
    setSettings(next);
  }, []);

  const handlePauseResume = useCallback(async (s: TransferSessionRecord) => {
    if (s.state === 'Paused' || s.state === 'Interrupted' || s.state === 'WaitingForNetwork') {
      await updateTransferState(s.transferId, 'Queued', {
        errorCode: null,
        errorMessage: null,
        recommendedAction: 'Ready to continue from verified chunk checkpoint.',
      });
      void kickMediaBridgeQueue(s.transferId);
    } else if (!isTerminalTransferState(s.state)) {
      await updateTransferState(s.transferId, 'Paused', {
        recommendedAction: 'Paused by user; verified chunks preserved.',
      });
    }
  }, []);

  const handleRetry = useCallback(async (s: TransferSessionRecord) => {
    await updateTransferState(s.transferId, 'Queued', {
      retryCount: s.retryCount + 1,
      errorCode: null,
      errorMessage: null,
      recommendedAction: 'Queued for retry.',
    });
    void kickMediaBridgeQueue(s.transferId);
  }, []);

  const handleCancel = useCallback((s: TransferSessionRecord) => {
    Alert.alert(
      'Cancel Transfer',
      `Cancel transferring "${s.fileName}" and remove temporary partial chunks? Your original source file stays untouched.`,
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: 'Cancel & Clean Staging',
          style: 'destructive',
          onPress: () => void cancelAndCleanupTransfer(s.transferId),
        },
      ],
    );
  }, []);

  const active = sessions.filter((s) => !isTerminalTransferState(s.state));
  const history = sessions.filter((s) => isTerminalTransferState(s.state));
  const bgColors: readonly [string, string, string] = theme.isLight
    ? ['#FFF9FC', '#F8EEF8', '#F2E4F4']
    : ['#120420', '#23083A', '#090212'];

  const renderCard = (s: TransferSessionRecord) => {
    const pct =
      s.byteSize > 0 ? Math.min(100, Math.round((s.bytesTransferred / s.byteSize) * 100)) : 0;
    const verified = s.state === 'Completed';
    return (
      <View
        key={s.transferId}
        style={[
          styles.card,
          { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
        ]}
      >
        <View style={styles.rowTop}>
          <Text style={[styles.fileName, { color: theme.textPrimary }]} numberOfLines={1}>
            {s.fileName}
          </Text>
          <View style={[styles.badge, { backgroundColor: theme.accentSoftBg }]}>
            <Text style={[styles.badgeTxt, { color: theme.accentPrimary }]}>{s.state}</Text>
          </View>
        </View>
        <Text style={[styles.metaTxt, { color: theme.textSecondary }]}>
          {s.direction === 'sending' ? 'Sending to partner' : 'Receiving on this phone'} ·{' '}
          {formatByteSize(s.bytesTransferred)} / {formatByteSize(s.byteSize)} ({pct}%)
        </Text>
        <Text style={[styles.routeTxt, { color: theme.goldAccent }]}>
          Route: {transportLabel(s.transport)}
          {s.measuredBytesPerSec > 0 ? ` · ${formatByteSize(s.measuredBytesPerSec)}/s` : ''}
          {s.etaSeconds !== null && s.state === 'Transferring' ? ` · ~${s.etaSeconds}s left` : ''}
        </Text>
        <Text style={[styles.metaTxt, { color: theme.textSecondary }]}>
          Destination: {s.destinationLabel} · Chunks: {s.verifiedChunks.length}/{s.totalChunks}
          {verified ? ' · SHA-256 Verified ✓' : ''}
        </Text>
        {s.errorMessage && (
          <Text style={styles.errTxt}>
            {s.errorMessage}
            {s.recommendedAction ? ` (${s.recommendedAction})` : ''}
          </Text>
        )}

        <View style={[styles.track, { backgroundColor: theme.divider }]}>
          <View
            style={[
              styles.fill,
              { width: `${pct}%`, backgroundColor: verified ? '#34D399' : theme.accentPrimary },
            ]}
          />
        </View>

        {!isTerminalTransferState(s.state) && (
          <View style={styles.actionsRow}>
            <TouchableOpacity
              onPress={() => void handlePauseResume(s)}
              style={[styles.actionBtn, { borderColor: theme.accentBorder }]}
            >
              <Text style={[styles.actionTxt, { color: theme.accentPrimary }]}>
                {s.state === 'Paused' || s.state === 'Interrupted' || s.state === 'WaitingForNetwork'
                  ? 'Resume'
                  : 'Pause'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => handleCancel(s)}
              style={[styles.actionBtn, { borderColor: 'rgba(248,113,113,0.45)' }]}
            >
              <Text style={[styles.actionTxt, { color: '#F87171' }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        )}
        {s.state === 'Failed' && (
          <View style={styles.actionsRow}>
            <TouchableOpacity
              onPress={() => void handleRetry(s)}
              style={[styles.actionBtn, { borderColor: theme.accentBorder }]}
            >
              <Text style={[styles.actionTxt, { color: theme.accentPrimary }]}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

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
            <Text style={[styles.eyebrow, { color: theme.goldAccent }]}>ARYA MEDIA BRIDGE</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Transfer Manager</Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push('/storage-dashboard' as never)}
            style={[styles.iconBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
            accessibilityLabel="Storage Dashboard"
          >
            <Ionicons name="folder-open-outline" size={18} color={theme.goldAccent} />
          </TouchableOpacity>
        </View>

        <View style={[styles.prefCard, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
          <Text style={[styles.prefTitle, { color: theme.textPrimary }]}>Automatic Route & Storage Policy</Text>
          <Text style={[styles.metaTxt, { color: theme.textSecondary }]}>
            {wifiIp ? `Wi-Fi Ready (${wifiIp}) · Picks LAN → WebRTC P2P → Relay automatically.` : 'On Cellular / Offline · Will prefer Wi-Fi Direct when paired on the same network.'}
          </Text>
          <Text style={[styles.metaTxt, { color: theme.textSecondary }]}>
            Android may pause long transfers in background Doze or on force-stop.
          </Text>
          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>Wi-Fi Only Transfers</Text>
            <Switch value={settings.wifiOnlyTransfers} onValueChange={handleToggleWifiOnly} />
          </View>
          <TouchableOpacity
            onPress={() => void handlePickFolder()}
            style={[styles.folderBtn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
          >
            <Ionicons name="folder-outline" size={16} color={theme.accentPrimary} />
            <Text style={[styles.folderTxt, { color: theme.accentPrimary }]} numberOfLines={1}>
              Folder: {settings.destinationLabel}
            </Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.sectionTitle, { color: theme.goldAccent }]}>ACTIVE & QUEUED ({active.length})</Text>
        {active.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <Text style={[styles.metaTxt, { color: theme.textSecondary }]}>
              No active transfers. Movies from Private Cinema, Voice Memories, and Photo Studio appear here.
            </Text>
          </View>
        ) : (
          active.map(renderCard)
        )}

        <Text style={[styles.sectionTitle, { color: theme.goldAccent }]}>HISTORY ({history.length})</Text>
        {history.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <Text style={[styles.metaTxt, { color: theme.textSecondary }]}>Completed or cancelled transfers will show here.</Text>
          </View>
        ) : (
          history.map(renderCard)
        )}
      </ScrollView>
    </LinearGradient>
  );
}

export default function TransferManagerScreen() {
  return (
    <PrivateContentGate>
      <TransferManagerContent />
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
  prefCard: { padding: 14, borderRadius: 16, borderWidth: 1, gap: 8 },
  prefTitle: { fontSize: 14.5, fontWeight: '800', fontFamily: SERIF },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  switchLabel: { fontSize: 13.5, fontWeight: '700' },
  folderBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12, borderWidth: 1 },
  folderTxt: { fontSize: 12.5, fontWeight: '700', flex: 1 },
  sectionTitle: { fontSize: 11, fontWeight: '800', letterSpacing: 1.3, marginTop: 6 },
  card: { padding: 14, borderRadius: 16, borderWidth: 1, gap: 6 },
  emptyCard: { padding: 16, borderRadius: 14, borderWidth: 1 },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  fileName: { fontSize: 14.5, fontWeight: '700', flex: 1 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  badgeTxt: { fontSize: 11, fontWeight: '800' },
  metaTxt: { fontSize: 12, lineHeight: 17 },
  routeTxt: { fontSize: 11.5, fontWeight: '700' },
  errTxt: { fontSize: 11.5, color: '#F87171', fontWeight: '600' },
  track: { height: 5, borderRadius: 4, overflow: 'hidden', marginTop: 4 },
  fill: { height: '100%', borderRadius: 4 },
  actionsRow: { flexDirection: 'row', gap: 10, marginTop: 6 },
  actionBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, borderWidth: 1 },
  actionTxt: { fontSize: 12, fontWeight: '700' },
});
