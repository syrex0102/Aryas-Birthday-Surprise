import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '@expo/vector-icons';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import { ensureAppSubdirectory } from '@/services/storage/safeFilePaths';
import {
  createFullLocalBackup,
  restoreFromBackupJson,
  validateBackupJson,
  type DiaryEntryBackupItem,
} from '@/services/backup/aryaBackupService';

interface DataBackupModalProps {
  visible: boolean;
  onClose: () => void;
  onRestored?: () => void;
  diaryEntries?: DiaryEntryBackupItem[];
}

export function DataBackupModal({ visible, onClose, onRestored, diaryEntries }: DataBackupModalProps) {
  const { runWithExternalActivity } = usePrivateAccess();
  const [busy, setBusy] = useState(false);
  const opLockRef = useRef(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleExport = async () => {
    if (busy || opLockRef.current) return;
    opLockRef.current = true;
    setBusy(true);
    setStatusMessage(null);
    try {
      const json = await createFullLocalBackup(diaryEntries);
      const dir = await ensureAppSubdirectory('backups', 'cache');
      const dateTag = new Date().toISOString().slice(0, 10);
      const uri = `${dir}project-arya-backup-${dateTag}-${Date.now()}.json`;
      await FileSystem.writeAsStringAsync(uri, json, { encoding: FileSystem.EncodingType.UTF8 });
      if (await Sharing.isAvailableAsync()) {
        await runWithExternalActivity('share', () =>
          Sharing.shareAsync(uri, {
            mimeType: 'application/json',
            dialogTitle: 'Save Project Arya Backup',
          }),
        );
      } else {
        throw new Error('Sharing is unavailable on this device.');
      }
      setStatusMessage(`Backup exported (${(json.length / 1024).toFixed(1)} KB) with integrity checksum.`);
    } catch (err) {
      Alert.alert('Export failed', err instanceof Error ? err.message : 'Could not create backup.');
    } finally {
      opLockRef.current = false;
      setBusy(false);
    }
  };

  const handleImport = async () => {
    if (busy || opLockRef.current) return;
    opLockRef.current = true;
    setBusy(true);
    setStatusMessage(null);
    let awaitingAlertConfirm = false;
    try {
      const picked = await runWithExternalActivity('picker', () =>
        DocumentPicker.getDocumentAsync({
          type: 'application/json',
          copyToCacheDirectory: true,
        }),
      );
      if (picked.canceled || !picked.assets?.[0]?.uri) {
        return;
      }
      const raw = await FileSystem.readAsStringAsync(picked.assets[0].uri, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      const check = validateBackupJson(raw);
      if (!check.valid || !check.payload) {
        Alert.alert('Invalid backup', check.error ?? 'This file cannot be restored.');
        return;
      }
      const preview = check.payload.data;
      awaitingAlertConfirm = true;
      Alert.alert(
        'Restore this backup?',
        `Found ${preview.tournaments.length} tournament(s) and ${preview.diaryThemes.customThemes.length} custom diary theme(s).\n\nMerge mode keeps newer local data and prevents duplicates.`,
        [
          {
            text: 'Cancel',
            style: 'cancel',
            onPress: () => {
              opLockRef.current = false;
              setBusy(false);
            },
          },
          {
            text: 'Merge & Restore',
            onPress: () => {
              void restoreFromBackupJson(raw)
                .then((report) => {
                  const summary = [
                    `Tournaments: +${report.tournamentsAdded} added, ${report.tournamentsSkipped} skipped`,
                    `Custom themes: +${report.customThemesAdded} added`,
                    report.collectionUpdated ? 'Collection updated to newer backup' : 'Kept current collection',
                    report.arcadeStatsUpdated ? 'Game stats restored' : 'Kept local game stats',
                    ...report.warnings,
                  ].join('\n');
                  setStatusMessage(summary);
                  onRestored?.();
                })
                .catch((err) => {
                  Alert.alert('Restore failed', err instanceof Error ? err.message : 'Unknown error.');
                })
                .finally(() => {
                  opLockRef.current = false;
                  setBusy(false);
                });
            },
          },
        ],
        {
          cancelable: true,
          onDismiss: () => {
            opLockRef.current = false;
            setBusy(false);
          },
        },
      );
    } catch (err) {
      Alert.alert('Import failed', err instanceof Error ? err.message : 'Could not read backup file.');
    } finally {
      if (!awaitingAlertConfirm) {
        opLockRef.current = false;
        setBusy(false);
      }
    }
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Backup & Restore</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color="#FFF8ED" />
            </TouchableOpacity>
          </View>
          <Text style={styles.desc}>
            Exports a checksum-verified JSON snapshot of your Tournaments, Game Stats, Collection, and Diary Themes. Photos, videos, voice notes, and E2EE messages stay protected in their existing encrypted storage.
          </Text>

          <TouchableOpacity disabled={busy} onPress={() => void handleExport()} style={styles.primaryBtn}>
            {busy ? <ActivityIndicator color="#0A0614" /> : <Ionicons name="download-outline" size={18} color="#0A0614" />}
            <Text style={styles.primaryTxt}>Export Verified Backup</Text>
          </TouchableOpacity>

          <TouchableOpacity disabled={busy} onPress={() => void handleImport()} style={styles.secondaryBtn}>
            <Ionicons name="push-outline" size={18} color="#FDE68A" />
            <Text style={styles.secondaryTxt}>Import & Merge Backup</Text>
          </TouchableOpacity>

          {statusMessage ? (
            <View style={styles.reportBox}>
              <Text style={styles.reportTxt}>{statusMessage}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(8,2,16,0.84)', justifyContent: 'center', padding: 18 },
  sheet: {
    backgroundColor: '#19072C',
    borderRadius: 22,
    padding: 18,
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(244,201,122,0.32)',
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: '#FFF8ED', fontSize: 18, fontWeight: '800' },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  desc: { color: '#D8CAE6', fontSize: 12.5, lineHeight: 18 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: '#F4C97A',
  },
  primaryTxt: { color: '#0A0614', fontSize: 13.5, fontWeight: '900' },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(244,201,122,0.45)',
    backgroundColor: 'rgba(244,201,122,0.1)',
  },
  secondaryTxt: { color: '#FDE68A', fontSize: 13.5, fontWeight: '800' },
  reportBox: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(74,222,128,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(74,222,128,0.3)',
  },
  reportTxt: { color: '#DCFCE7', fontSize: 12, lineHeight: 17 },
});
