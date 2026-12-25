import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import { PrivateVault } from '@/modules/private-vault/src';
import { bytesToBase64, type LocalDiaryEntry } from '@/services/sync/privateSpaceModel';
import { ensureAppSubdirectory } from '@/services/storage/safeFilePaths';
import PillSegmentedTabs, { SECTION_TAB_PALETTES } from '@/components/ui/PillSegmentedTabs';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

interface DiaryStoryBookModalProps {
  visible: boolean;
  onClose: () => void;
  vaultId: string | null;
  entries: LocalDiaryEntry[];
  resolveAuthorLabel: (entry: LocalDiaryEntry) => string;
}

async function derivePassphraseKey(passphrase: string, salt: string): Promise<string> {
  let digest = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${salt}:${passphrase}`,
  );
  for (let i = 0; i < 64; i += 1) {
    digest = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      `${digest}:${salt}:${i}`,
    );
  }
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) {
    bytes[i] = Number.parseInt(digest.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return bytesToBase64(bytes);
}

export function DiaryStoryBookModal({
  visible,
  onClose,
  vaultId,
  entries,
  resolveAuthorLabel,
}: DiaryStoryBookModalProps) {
  const { runWithExternalActivity } = usePrivateAccess();
  const [sharedOnly, setSharedOnly] = useState(true);
  const [passphrase, setPassphrase] = useState('');
  const [exporting, setExporting] = useState(false);

  const bookPages = useMemo(
    () =>
      entries
        .filter((e) => !e.deletedAt && (!sharedOnly || e.visibility === 'shared'))
        .sort((a, b) => a.entryDate.localeCompare(b.entryDate)),
    [entries, sharedOnly],
  );

  const handleEncryptedExport = async () => {
    const pass = passphrase.trim();
    if (pass.length < 8) {
      Alert.alert('Passphrase Needed', 'Enter at least 8 characters to encrypt your Story Book export.');
      return;
    }
    if (!vaultId) return;
    setExporting(true);
    try {
      const salt = `${Date.now().toString(16)}-${Math.floor(Math.random() * 1e8).toString(16)}`;
      const key = await derivePassphraseKey(pass, salt);
      const aad = `arya-storybook-v1:${vaultId}:${salt}`;
      const plaintext = JSON.stringify({
        exportedAt: new Date().toISOString(),
        pages: bookPages.map((p) => ({
          date: p.entryDate,
          author: resolveAuthorLabel(p),
          visibility: p.visibility ?? 'shared',
          title: p.title,
          body: p.body,
          tags: p.tags ?? [],
          location: p.locationTag?.label ?? null,
          partnerAddition: p.partnerAddition ?? null,
        })),
      });
      const ciphertext = await PrivateVault.encryptTextWithKey(plaintext, key, aad);
      const dir = await ensureAppSubdirectory('story-books', 'cache');
      const fileUri = `${dir}our-story-book-${Date.now()}.aryabook`;
      await FileSystem.writeAsStringAsync(
        fileUri,
        JSON.stringify({ format: 'arya-storybook-encrypted-v1', vaultId, salt, ciphertext }),
      );
      if (!(await Sharing.isAvailableAsync())) {
        throw new Error('Sharing is unavailable on this device.');
      }
      await runWithExternalActivity('share', () =>
        Sharing.shareAsync(fileUri, {
          mimeType: 'application/json',
          dialogTitle: 'Export Encrypted Story Book',
        }),
      );
      Alert.alert('Export Ready', 'Encrypted Story Book shared cleanly.');
      setPassphrase('');
    } catch (err) {
      Alert.alert('Export Error', err instanceof Error ? err.message : 'Could not export Story Book.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>Our Story Book</Text>
              <Text style={styles.subtitle}>
                {bookPages.length} bound chronological page{bookPages.length === 1 ? '' : 's'}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color="#FFEBF6" />
            </TouchableOpacity>
          </View>

          <PillSegmentedTabs
            value={sharedOnly ? 'shared' : 'all'}
            onChange={(id) => setSharedOnly(id === 'shared')}
            palette={SECTION_TAB_PALETTES.diary}
            height={40}
            style={{ marginHorizontal: 16, marginTop: 10 }}
            accessibilityLabel="Story book filter"
            items={[
              { id: 'shared', label: 'Shared Story' },
              { id: 'all', label: 'Include Private' },
            ]}
          />

          <ScrollView contentContainerStyle={styles.bookScroll}>
            {bookPages.length === 0 ? (
              <Text style={styles.emptyTxt}>No pages in this chapter view yet.</Text>
            ) : (
              bookPages.map((p, idx) => (
                <View key={p.id} style={styles.pageBlock}>
                  <Text style={styles.chapterNum}>
                    Chapter {idx + 1} · {p.entryDate} · by {resolveAuthorLabel(p)}
                  </Text>
                  <Text style={styles.pageHeading}>{p.title || 'Untitled Page'}</Text>
                  <Text style={styles.pageBody}>{p.body}</Text>
                  {p.partnerAddition ? (
                    <View style={styles.sideNote}>
                      <Text style={styles.sideAuthor}>{p.partnerAddition.authorName}&apos;s side:</Text>
                      <Text style={styles.pageBody}>{p.partnerAddition.body}</Text>
                    </View>
                  ) : null}
                </View>
              ))
            )}
          </ScrollView>

          <View style={styles.exportBox}>
            <TextInput
              value={passphrase}
              onChangeText={setPassphrase}
              placeholder="Passphrase for encrypted archive (min 8 chars)"
              placeholderTextColor="#956F92"
              secureTextEntry
              style={styles.input}
            />
            <TouchableOpacity
              disabled={exporting || bookPages.length === 0}
              onPress={() => void handleEncryptedExport()}
              style={styles.exportBtn}
            >
              {exporting ? (
                <ActivityIndicator size="small" color="#1E092C" />
              ) : (
                <Text style={styles.exportTxt}>Encrypted Export</Text>
              )}
            </TouchableOpacity>
          </View>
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
    height: '90%',
    backgroundColor: '#160728',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    gap: 12,
    borderTopWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.3)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontFamily: SERIF,
    color: '#FFF8F0',
    fontSize: 20,
    fontWeight: '700',
  },
  subtitle: {
    color: '#C7A3C4',
    fontSize: 12,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  pillActive: {
    backgroundColor: 'rgba(245, 210, 138, 0.24)',
    borderWidth: 1,
    borderColor: '#F5D28A',
  },
  pillTxt: {
    color: '#FFF8F0',
    fontSize: 12,
    fontWeight: '700',
  },
  bookScroll: {
    gap: 16,
    paddingBottom: 20,
  },
  emptyTxt: {
    color: '#B88EB4',
    textAlign: 'center',
    paddingVertical: 32,
  },
  pageBlock: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 16,
    padding: 14,
    gap: 6,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.16)',
  },
  chapterNum: {
    color: '#F5D28A',
    fontSize: 11,
    fontWeight: '700',
  },
  pageHeading: {
    fontFamily: SERIF,
    color: '#FFF8F0',
    fontSize: 18,
    fontWeight: '700',
  },
  pageBody: {
    fontFamily: SERIF,
    color: '#F2E5F1',
    fontSize: 14.5,
    lineHeight: 22,
  },
  sideNote: {
    marginTop: 6,
    paddingLeft: 10,
    borderLeftWidth: 2,
    borderLeftColor: '#FF8CCB',
    gap: 2,
  },
  sideAuthor: {
    color: '#FF9CD0',
    fontSize: 11.5,
    fontWeight: '700',
  },
  exportBox: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  input: {
    flex: 1,
    backgroundColor: '#10031C',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.25)',
    paddingHorizontal: 11,
    paddingVertical: 9,
    color: '#FFFFFF',
    fontSize: 13,
  },
  exportBtn: {
    backgroundColor: '#F5D28A',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  exportTxt: {
    color: '#1E092C',
    fontSize: 12.5,
    fontWeight: '800',
  },
});
