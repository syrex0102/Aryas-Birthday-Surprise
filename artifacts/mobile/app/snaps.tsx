import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { usePrivateSpace } from '@/context/PrivateSpaceContext';
import {
  SNAP_MAX_PHOTO_BYTES,
  SNAP_RECORD_TYPE,
  buildSnapId,
  groupSnapsByDate,
  localDateKey,
  parseSnapMeta,
  validateSnapInput,
  type SnapMeta,
} from '@/services/snaps/snapModel';
import type { ChatAttachmentMeta } from '@/services/sync/privateSpaceModel';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

interface PickedSnap {
  uri: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
}

function formatDateLabel(date: string): string {
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

export default function SnapsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    isLoaded,
    identity,
    sharedRecords,
    upsertSharedFeature,
    deleteSharedFeature,
    uploadEncryptedAttachmentFile,
    downloadEncryptedAttachmentFile,
    syncNow,
  } = usePrivateSpace();

  const [picked, setPicked] = useState<PickedSnap | null>(null);
  const [caption, setCaption] = useState('');
  const [date, setDate] = useState(localDateKey());
  const [saving, setSaving] = useState(false);
  const [photoUris, setPhotoUris] = useState<Record<string, string>>({});
  const loadingIdsRef = useRef(new Set<string>());

  const myDeviceId = identity?.deviceId ?? null;
  const myRole =
    identity?.role === 'primary' || identity?.role === 'paired' ? identity.role : null;

  const snaps = useMemo(() => {
    const list: SnapMeta[] = [];
    for (const rec of sharedRecords) {
      if (rec.recordType !== SNAP_RECORD_TYPE || rec.deletedAt || !rec.data) continue;
      const meta = parseSnapMeta({ ...rec.data, id: rec.id });
      if (meta && !meta.deletedAt) list.push(meta);
    }
    return groupSnapsByDate(list);
  }, [sharedRecords]);

  const allSnaps = useMemo(() => snaps.flatMap((g) => g.snaps), [snaps]);

  // Lazy download and decrypt each snap photo. Cached in memory by attachment id.
  useEffect(() => {
    let cancelled = false;
    for (const snap of allSnaps) {
      const att = snap.attachment;
      if (!att || photoUris[att.attachmentId] || loadingIdsRef.current.has(att.attachmentId)) continue;
      loadingIdsRef.current.add(att.attachmentId);
      const meta: ChatAttachmentMeta = {
        attachmentId: att.attachmentId,
        fileName: att.fileName,
        mimeType: att.mimeType,
        fileExtension: att.fileExtension,
        sizeBytes: att.sizeBytes,
        attachmentKeyBase64: att.attachmentKeyBase64,
        ciphertextSha256: att.ciphertextSha256,
        plaintextSha256: att.plaintextSha256 ?? '',
      };
      void downloadEncryptedAttachmentFile(meta)
        .then((uri) => {
          if (cancelled) return;
          setPhotoUris((prev) => ({ ...prev, [att.attachmentId]: uri }));
        })
        .catch(() => undefined)
        .finally(() => {
          loadingIdsRef.current.delete(att.attachmentId);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [allSnaps, downloadEncryptedAttachmentFile, photoUris]);

  const handlePick = useCallback(async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Photo Permission Needed', 'Allow photo access so you can choose a snap.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
        allowsEditing: false,
      });
      if (result.canceled || !result.assets?.[0]?.uri) return;
      const asset = result.assets[0];
      let sizeBytes = typeof asset.fileSize === 'number' ? asset.fileSize : 0;
      if (!sizeBytes) {
        const info = await FileSystem.getInfoAsync(asset.uri).catch(() => null);
        sizeBytes = info && info.exists && typeof info.size === 'number' ? info.size : 0;
      }
      const validation = validateSnapInput({ sizeBytes });
      if (!validation.ok) {
        Alert.alert('Photo Not Added', validation.error);
        return;
      }
      const ext = asset.uri.split('.').pop()?.toLowerCase() || 'jpg';
      const mimeType = asset.mimeType || (ext === 'png' ? 'image/png' : 'image/jpeg');
      setPicked({
        uri: asset.uri,
        fileName: `snap-${Date.now()}.${ext}`,
        mimeType,
        sizeBytes,
        width: asset.width,
        height: asset.height,
      });
    } catch {
      Alert.alert('Could Not Open Photos', 'Please try again.');
    }
  }, []);

  const handleSave = useCallback(async () => {
    if (saving) return;
    if (!picked) {
      Alert.alert('Add a Photo', 'Choose a photo for your snap first.');
      return;
    }
    const validation = validateSnapInput({ caption, date, sizeBytes: picked.sizeBytes });
    if (!validation.ok) {
      Alert.alert('Snap Not Saved', validation.error);
      return;
    }
    if (!myDeviceId || !myRole) {
      Alert.alert('Vault Locked', 'Unlock your private vault first.');
      return;
    }
    setSaving(true);
    try {
      const attachment = await uploadEncryptedAttachmentFile({
        localUri: picked.uri,
        fileName: picked.fileName,
        mimeType: picked.mimeType,
        isImage: true,
      });
      const id = buildSnapId();
      const meta: SnapMeta = {
        id,
        attachmentId: attachment.attachmentId,
        caption: validation.caption,
        date: validation.date,
        createdAt: new Date().toISOString(),
        ownerDeviceId: myDeviceId,
        ownerRole: myRole,
        width: picked.width,
        height: picked.height,
        mimeType: picked.mimeType,
        attachment: {
          attachmentId: attachment.attachmentId,
          fileName: attachment.fileName,
          mimeType: attachment.mimeType,
          fileExtension: attachment.fileExtension,
          sizeBytes: attachment.sizeBytes,
          attachmentKeyBase64: attachment.attachmentKeyBase64,
          ciphertextSha256: attachment.ciphertextSha256,
          plaintextSha256: attachment.plaintextSha256,
          width: picked.width,
          height: picked.height,
        },
        deletedAt: null,
      };
      setPhotoUris((prev) => ({ ...prev, [attachment.attachmentId]: picked.uri }));
      await upsertSharedFeature(SNAP_RECORD_TYPE, id, meta as unknown as Record<string, unknown>);
      setPicked(null);
      setCaption('');
      setDate(localDateKey());
      Alert.alert('Snap Saved', 'Your encrypted snap is now on both linked phones.');
    } catch (err) {
      Alert.alert(
        'Snap Not Saved',
        err instanceof Error ? err.message : 'Could not save the snap. Check your connection and try again.',
      );
    } finally {
      setSaving(false);
    }
  }, [
    caption,
    date,
    myDeviceId,
    myRole,
    picked,
    saving,
    uploadEncryptedAttachmentFile,
    upsertSharedFeature,
  ]);

  const handleDelete = useCallback(
    (snap: SnapMeta) => {
      Alert.alert('Delete this snap?', 'The encrypted photo is removed for both phones.', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteSharedFeature(SNAP_RECORD_TYPE, snap.id).catch(() => {
              Alert.alert('Could Not Delete', 'Check your connection and try again.');
            });
          },
        },
      ]);
    },
    [deleteSharedFeature],
  );

  const ownerName = (snap: SnapMeta) => {
    if (myDeviceId && snap.ownerDeviceId.toLowerCase() === myDeviceId.toLowerCase()) return 'You';
    return snap.ownerRole === 'primary' ? 'Anup' : 'Arya';
  };

  return (
    <LinearGradient colors={['#120422', '#1D0733', '#0B0116']} style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, 12) + 6, paddingBottom: Math.max(insets.bottom, 16) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="chevron-back" size={22} color="#FFEBF6" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Arya Snaps</Text>
            <Text style={styles.subtitle}>Encrypted photos kept safe on both linked phones</Text>
          </View>
          <TouchableOpacity
            onPress={() => void syncNow({ silent: false })}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel="Sync snaps"
          >
            <Ionicons name="refresh" size={19} color="#FFEBF6" />
          </TouchableOpacity>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>New Snap</Text>
          {picked ? (
            <Image source={{ uri: picked.uri }} style={styles.previewImage} contentFit="cover" />
          ) : (
            <TouchableOpacity
              onPress={() => void handlePick()}
              style={styles.pickBox}
              accessibilityRole="button"
              accessibilityLabel="Choose a photo"
            >
              <Ionicons name="camera-outline" size={30} color="#FF9CD0" />
              <Text style={styles.pickText}>Choose a Photo</Text>
              <Text style={styles.muted}>Photo must be under 4 MB</Text>
            </TouchableOpacity>
          )}
          {picked ? (
            <TouchableOpacity onPress={() => void handlePick()} style={styles.changeBtn}>
              <Text style={styles.changeBtnText}>Change Photo</Text>
            </TouchableOpacity>
          ) : null}
          <TextInput
            value={caption}
            onChangeText={setCaption}
            placeholder="Add a short caption…"
            placeholderTextColor="#9F789B"
            maxLength={200}
            style={styles.input}
          />
          <View style={styles.dateRow}>
            <Text style={styles.muted}>Date (YYYY-MM-DD)</Text>
            <TextInput
              value={date}
              onChangeText={setDate}
              placeholder="2026-12-17"
              placeholderTextColor="#9F789B"
              maxLength={10}
              style={[styles.input, { width: 130, textAlign: 'center', paddingVertical: 6 }]}
            />
          </View>
          <TouchableOpacity
            onPress={() => void handleSave()}
            disabled={saving || !picked}
            style={[styles.primaryBtn, (saving || !picked) && { opacity: 0.55 }]}
          >
            {saving ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
            <Text style={styles.primaryBtnText}>{saving ? 'Saving Snap…' : 'Save Encrypted Snap'}</Text>
          </TouchableOpacity>
          <Text style={styles.muted}>
            Photos are encrypted on this phone before upload. Only your linked partner phone can open them.
            Snaps stay saved until you delete them.
          </Text>
        </View>

        {!isLoaded ? (
          <View style={styles.emptyCard}>
            <ActivityIndicator color="#FF72B6" />
            <Text style={styles.muted}>Unlocking your snaps…</Text>
          </View>
        ) : snaps.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="images-outline" size={26} color="#9F789B" />
            <Text style={styles.emptyTitle}>No Snaps Yet</Text>
            <Text style={styles.muted}>Add a photo above to start your shared snap timeline.</Text>
          </View>
        ) : (
          snaps.map((group) => (
            <View key={group.date} style={styles.dayGroup}>
              <Text style={styles.dayLabel}>{formatDateLabel(group.date)}</Text>
              {group.snaps.map((snap) => {
                const att = snap.attachment;
                const uri = att ? photoUris[att.attachmentId] : undefined;
                const mine = Boolean(myDeviceId && snap.ownerDeviceId.toLowerCase() === myDeviceId.toLowerCase());
                return (
                  <View key={snap.id} style={styles.snapCard}>
                    <View style={styles.snapHeader}>
                      <Text style={styles.snapAuthor}>
                        {ownerName(snap)} · {new Date(snap.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </Text>
                      {mine ? (
                        <TouchableOpacity
                          onPress={() => handleDelete(snap)}
                          accessibilityRole="button"
                          accessibilityLabel="Delete snap"
                        >
                          <Ionicons name="trash-outline" size={17} color="#FCA5A5" />
                        </TouchableOpacity>
                      ) : null}
                    </View>
                    {uri ? (
                      <Image source={{ uri }} style={styles.snapImage} contentFit="cover" />
                    ) : att ? (
                      <View style={[styles.snapImage, styles.snapPlaceholder]}>
                        <ActivityIndicator color="#FF72B6" />
                        <Text style={styles.muted}>Decrypting photo…</Text>
                      </View>
                    ) : (
                      <View style={[styles.snapImage, styles.snapPlaceholder]}>
                        <Text style={styles.muted}>Photo data missing</Text>
                      </View>
                    )}
                    {snap.caption ? <Text style={styles.caption}>{snap.caption}</Text> : null}
                  </View>
                );
              })}
            </View>
          ))
        )}
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,143,199,0.25)',
  },
  title: { color: '#FFF4FA', fontSize: 22, fontWeight: '800', fontFamily: SERIF },
  subtitle: { color: '#C7A3C4', fontSize: 12, marginTop: 2 },
  card: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 18,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.18)',
    marginBottom: 16,
  },
  cardTitle: { color: '#FFF4FA', fontSize: 15, fontWeight: '800' },
  muted: { color: '#B88EB4', fontSize: 12, lineHeight: 17 },
  pickBox: {
    height: 150,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,143,199,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  pickText: { color: '#FFE5F4', fontSize: 14, fontWeight: '700' },
  previewImage: { width: '100%', height: 220, borderRadius: 14 },
  changeBtn: { alignSelf: 'flex-start' },
  changeBtnText: { color: '#FF9CD0', fontSize: 12.5, fontWeight: '700' },
  input: {
    backgroundColor: '#0E031B',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.25)',
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: '#FFFFFF',
    fontSize: 13.5,
  },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#D92D8A',
    borderRadius: 12,
    paddingVertical: 12,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  emptyCard: {
    alignItems: 'center',
    gap: 8,
    padding: 22,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  emptyTitle: { color: '#FFE5F4', fontSize: 14, fontWeight: '800' },
  dayGroup: { marginBottom: 16, gap: 10 },
  dayLabel: { color: '#FF9CD0', fontSize: 12, fontWeight: '800', letterSpacing: 0.4 },
  snapCard: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 16,
    padding: 10,
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.18)',
  },
  snapHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  snapAuthor: { color: '#E8D5EC', fontSize: 12, fontWeight: '700' },
  snapImage: { width: '100%', height: 230, borderRadius: 12 },
  snapPlaceholder: { alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.25)' },
  caption: { color: '#FDECF6', fontSize: 13.5, lineHeight: 19 },
});
