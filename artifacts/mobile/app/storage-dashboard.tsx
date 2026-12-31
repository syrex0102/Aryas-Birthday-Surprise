import React, { useCallback, useEffect, useState } from 'react';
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
import * as DocumentPicker from 'expo-document-picker';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';
import {
  auditLocalMediaAvailability,
  pickSafCinemaDestinationFolder,
  resolveDestinationStorageOverview,
} from '@/services/transfer/aryaMediaBridge';
import { formatByteSize } from '@/services/transfer/transferProtocol';
import {
  findDuplicateMediaAssets,
  loadMediaRegistry,
  relinkDeviceMediaUri,
  saveMediaStorageSettings,
  upsertMediaAsset,
  type MediaAssetRecord,
} from '@/services/media/sharedMediaManager';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

function StorageDashboardContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useSanctuaryTheme();
  const privateSpace = useOptionalPrivateSpace();
  const deviceId = privateSpace?.identity?.deviceId ?? 'local-device';

  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<{
    internalFreeBytes: number;
    internalTotalBytes: number;
    cacheBytes: number;
    stagingTempBytes: number;
    appMediaVaultBytes: number;
    safAccessible: boolean;
    safFileCount: number;
    settingsLabel: string;
  } | null>(null);
  const [assets, setAssets] = useState<MediaAssetRecord[]>([]);
  const [missingAssets, setMissingAssets] = useState<MediaAssetRecord[]>([]);
  const [dupCount, setDupCount] = useState(0);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, audit, reg] = await Promise.all([
        resolveDestinationStorageOverview(),
        auditLocalMediaAvailability(deviceId),
        loadMediaRegistry(),
      ]);
      const list = Object.values(reg);
      let duplicatePairs = 0;
      const seenHashes = new Set<string>();
      for (const a of list) {
        if (!a.sha256Hex) continue;
        if (seenHashes.has(a.sha256Hex)) duplicatePairs += 1;
        else seenHashes.add(a.sha256Hex);
      }
      setOverview(ov);
      setMissingAssets(audit.missingAssets);
      setAssets(list);
      setDupCount(duplicatePairs);
    } finally {
      setLoading(false);
    }
  }, [deviceId]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const handleChangeFolder = async () => {
    const picked = await pickSafCinemaDestinationFolder();
    if (!picked.granted || !picked.treeUri) return;
    await saveMediaStorageSettings({
      destinationTreeUri: picked.treeUri,
      destinationLabel: picked.label,
    });
    await refreshAll();
  };

  const handleCleanStaging = () => {
    Alert.alert(
      'Clean Temporary Staging Files',
      'Removes abandoned incomplete chunk files. Your original photos, music, and saved Cinema videos in phone storage will NOT be touched.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clean Staging',
          onPress: () => {
            void AaruAudioSystem.cleanupMediaStaging(null).then(() => refreshAll());
          },
        },
      ],
    );
  };

  const handleRelinkMissing = async (asset: MediaAssetRecord) => {
    const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: false });
    if (picked.canceled || !picked.assets[0]) return;
    const f = picked.assets[0];
    const dups = findDuplicateMediaAssets(assets, asset.sha256Hex, f.size ?? 0);
    void dups;
    const updated = relinkDeviceMediaUri(asset, deviceId, f.uri, f.size ?? asset.byteSize);
    await upsertMediaAsset(updated);
    await refreshAll();
  };

  const trackedExternalBytes = assets
    .filter((a) => a.storageDescriptor === 'external_saf')
    .reduce((acc, a) => acc + a.byteSize, 0);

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
            <Text style={[styles.eyebrow, { color: theme.goldAccent }]}>PHONE STORAGE & REFERENCES</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Storage Dashboard</Text>
          </View>
          <TouchableOpacity
            onPress={() => void refreshAll()}
            style={[styles.iconBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
          >
            {loading ? (
              <ActivityIndicator size="small" color={theme.accentPrimary} />
            ) : (
              <Ionicons name="refresh" size={18} color={theme.accentPrimary} />
            )}
          </TouchableOpacity>
        </View>

        <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderStrong }]}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Phone Storage Space</Text>
          <Text style={[styles.metricRow, { color: theme.textSecondary }]}>
            Free Destination Space (Internal):{' '}
            <Text style={{ color: theme.goldAccent, fontWeight: '800' }}>
              {overview ? formatByteSize(overview.internalFreeBytes) : '—'}
            </Text>
            {overview && overview.internalTotalBytes > 0
              ? ` of ${formatByteSize(overview.internalTotalBytes)}`
              : ''}
          </Text>
          <Text style={[styles.metricRow, { color: theme.textSecondary }]}>
            Selected Cinema / Transfer Folder: {overview?.settingsLabel ?? 'Default'}{' '}
            ({overview?.safAccessible ? `SAF Granted · ${overview.safFileCount} files` : 'Folder picker optional'})
          </Text>
          <Text style={[styles.noteTxt, { color: theme.textMuted }]}>
            Android only exposes exact partition totals for internal app storage; external SD/SAF folders report linked entries only.
          </Text>
          <TouchableOpacity
            onPress={() => void handleChangeFolder()}
            style={[styles.btn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
          >
            <Ionicons name="folder-outline" size={16} color={theme.accentPrimary} />
            <Text style={[styles.btnTxt, { color: theme.accentPrimary }]}>Choose Movies/Arya Folder (SAF)</Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>App Cache vs Phone Media Split</Text>
          <Text style={[styles.metricRow, { color: theme.textSecondary }]}>
            Linked Phone-Storage Media ({assets.length} files): {formatByteSize(trackedExternalBytes)}
          </Text>
          <Text style={[styles.metricRow, { color: theme.textSecondary }]}>
            App-Private Vault / Cache: {overview ? formatByteSize(overview.cacheBytes + overview.appMediaVaultBytes) : '—'}
          </Text>
          <Text style={[styles.metricRow, { color: theme.textSecondary }]}>
            Temporary Staging Chunks: {overview ? formatByteSize(overview.stagingTempBytes) : '—'}
          </Text>
          <Text style={[styles.metricRow, { color: theme.textSecondary }]}>
            Duplicate SHA-256 Candidates: {dupCount} · Missing Files: {missingAssets.length}
          </Text>
          <TouchableOpacity
            onPress={handleCleanStaging}
            style={[styles.btn, { borderColor: 'rgba(245,210,138,0.4)' }]}
          >
            <Ionicons name="trash-outline" size={16} color={theme.goldAccent} />
            <Text style={[styles.btnTxt, { color: theme.goldAccent }]}>Clean Temporary Staging Chunks Safely</Text>
          </TouchableOpacity>
        </View>

        {missingAssets.length > 0 && (
          <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: 'rgba(248,113,113,0.45)' }]}>
            <Text style={[styles.cardTitle, { color: '#F87171' }]}>Moved or Missing Phone Files ({missingAssets.length})</Text>
            <Text style={[styles.noteTxt, { color: theme.textSecondary }]}>
              These references could not be read on phone storage (moved, renamed, or permission expired). Tap Relink to reconnect them.
            </Text>
            {missingAssets.map((a) => (
              <View key={a.assetId} style={styles.missingRow}>
                <Text style={[styles.missingName, { color: theme.textPrimary }]} numberOfLines={1}>
                  {a.privateFilename}
                </Text>
                <TouchableOpacity
                  onPress={() => void handleRelinkMissing(a)}
                  style={[styles.relinkBtn, { borderColor: theme.accentBorder }]}
                >
                  <Text style={[styles.btnTxt, { color: theme.accentPrimary }]}>Relink</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </LinearGradient>
  );
}

export default function StorageDashboardScreen() {
  return (
    <PrivateContentGate>
      <StorageDashboardContent />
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
  cardTitle: { fontSize: 15, fontWeight: '800', fontFamily: SERIF },
  metricRow: { fontSize: 13, lineHeight: 19 },
  noteTxt: { fontSize: 11.5, lineHeight: 16 },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, marginTop: 4 },
  btnTxt: { fontSize: 12.5, fontWeight: '700' },
  missingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 4 },
  missingName: { flex: 1, fontSize: 12.5, fontWeight: '600' },
  relinkBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, borderWidth: 1 },
});
