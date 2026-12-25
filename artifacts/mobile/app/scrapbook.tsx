import React, { useState } from 'react';
import {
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
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import { usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import { useTwoPersonFeatures } from '@/hooks/useTwoPersonFeatures';
import type { ScrapbookLayout, ScrapbookPage } from '@/services/features/twoPersonStore';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

function ScrapbookContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { galleryItems } = usePrivateContent();
  const { scrapbooks, upsertScrapbook, deleteScrapbook } = useTwoPersonFeatures();

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<ScrapbookPage | null>(null);
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [layout, setLayout] = useState<ScrapbookLayout>('polaroid');
  const [pickedIds, setPickedIds] = useState<number[]>([]);

  const openEditor = (page?: ScrapbookPage) => {
    setEditing(page ?? null);
    setTitle(page?.title ?? '');
    setCaption(page?.caption ?? '');
    setLayout(page?.layout ?? 'polaroid');
    setPickedIds(page?.photoIds ?? galleryItems.slice(0, 2).map((g) => g.id));
    setEditorOpen(true);
  };

  const handleSave = async () => {
    if (!title.trim() || pickedIds.length === 0) {
      Alert.alert('Scrapbook Page', 'Add a title and pick at least one photo from your Gallery.');
      return;
    }
    await upsertScrapbook({
      id: editing?.id,
      title,
      caption,
      dateYmd: editing?.dateYmd ?? new Date().toISOString().slice(0, 10),
      photoIds: pickedIds,
      coverPhotoId: pickedIds[0] ?? null,
      layout,
    });
    setEditorOpen(false);
  };

  return (
    <LinearGradient colors={['#150421', '#2B0939', '#090211']} style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, 12) + 6, paddingBottom: Math.max(insets.bottom, 16) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/gallery' as never))}
            style={styles.iconBtn}
          >
            <Ionicons name="chevron-back" size={21} color="#FFF8ED" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>REFERENCED FROM YOUR GALLERY</Text>
            <Text style={styles.title}>Memory Scrapbook</Text>
          </View>
          <TouchableOpacity onPress={() => openEditor()} style={styles.addBtn}>
            <Ionicons name="add" size={18} color="#1E092C" />
            <Text style={styles.addBtnTxt}>Page</Text>
          </TouchableOpacity>
        </View>

        {scrapbooks.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="albums-outline" size={30} color="#F5D28A" />
            <Text style={styles.emptyTitle}>No Scrapbook Pages Yet</Text>
            <Text style={styles.emptySub}>
              Arrange Gallery memories with captions and polaroid layouts without duplicating files.
            </Text>
            <TouchableOpacity onPress={() => openEditor()} style={styles.emptyCta}>
              <Text style={styles.emptyCtaTxt}>Create First Page</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {scrapbooks.map((page) => (
              <View key={page.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <Text style={styles.layoutBadge}>{page.layout.toUpperCase()} · {page.photoIds.length} PHOTOS</Text>
                  <Text style={styles.dateTxt}>{page.dateYmd}</Text>
                </View>
                <Text style={styles.cardTitle}>{page.title}</Text>
                {page.caption ? <Text style={styles.cardSub}>{page.caption}</Text> : null}
                <View style={styles.photoTagRow}>
                  {page.photoIds.map((pid) => {
                    const g = galleryItems.find((item) => item.id === pid);
                    return (
                      <View key={`${page.id}-${pid}`} style={styles.photoTag}>
                        <Text style={styles.photoTagTxt} numberOfLines={1}>
                          {g ? g.title : `Photo #${pid}`}
                        </Text>
                      </View>
                    );
                  })}
                </View>
                <View style={styles.actionRow}>
                  <TouchableOpacity onPress={() => openEditor(page)} style={styles.smallBtn}>
                    <Text style={styles.smallBtnTxt}>Edit Page</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => router.push('/(tabs)/gallery' as never)} style={styles.smallBtn}>
                    <Text style={styles.smallBtnTxt}>View in Gallery</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() =>
                      Alert.alert(
                        'Delete Scrapbook Page?',
                        'Your original photos in Gallery remain safe and untouched.',
                        [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Delete Page', style: 'destructive', onPress: () => void deleteScrapbook(page.id) },
                        ],
                      )
                    }
                    style={styles.deleteBtn}
                  >
                    <Text style={styles.deleteTxt}>Delete</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      <Modal visible={editorOpen} transparent animationType="fade" onRequestClose={() => setEditorOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{editing ? 'Edit Scrapbook Page' : 'New Scrapbook Page'}</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Page title (e.g. Evening Drives)"
              placeholderTextColor="rgba(255,255,255,0.42)"
              style={styles.input}
            />
            <TextInput
              value={caption}
              onChangeText={setCaption}
              placeholder="Memory caption…"
              placeholderTextColor="rgba(255,255,255,0.42)"
              style={styles.input}
            />
            <View style={{ flexDirection: 'row', gap: 6, width: '100%' }}>
              {(['polaroid', 'grid', 'editorial'] as ScrapbookLayout[]).map((l) => (
                <TouchableOpacity
                  key={l}
                  onPress={() => setLayout(l)}
                  style={[styles.tabPill, layout === l && styles.tabPillActive]}
                >
                  <Text style={styles.smallBtnTxt}>{l}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.photoPickerLabel}>Pick existing Gallery photos ({pickedIds.length}):</Text>
            <ScrollView style={{ maxHeight: 140, width: '100%' }} contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {galleryItems.map((g) => {
                const picked = pickedIds.includes(g.id);
                return (
                  <TouchableOpacity
                    key={g.id}
                    onPress={() =>
                      setPickedIds((prev) =>
                        prev.includes(g.id) ? prev.filter((x) => x !== g.id) : [...prev, g.id],
                      )
                    }
                    style={[styles.photoPickChip, picked && styles.photoPickChipActive]}
                  >
                    <Text style={styles.photoTagTxt}>{picked ? '✓ ' : ''}{g.title}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
              <TouchableOpacity onPress={() => setEditorOpen(false)} style={[styles.modalGhostBtn, { flex: 1 }]}>
                <Text style={styles.modalGhostTxt}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => void handleSave()} style={[styles.modalPrimaryBtn, { flex: 1 }]}>
                <Text style={styles.modalPrimaryTxt}>Save Page</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

export default function ScrapbookScreen() {
  return (
    <PrivateContentGate sectionLabel="Memory Scrapbook">
      <ScrapbookContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { width: 38, height: 38, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(245,210,138,0.28)', alignItems: 'center', justifyContent: 'center' },
  eyebrow: { color: '#F5D28A', fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { color: '#FFF7ED', fontSize: 26, fontWeight: '900', fontFamily: SERIF },
  addBtn: { height: 38, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#F5D28A', flexDirection: 'row', alignItems: 'center', gap: 4 },
  addBtnTxt: { color: '#1E092C', fontSize: 12.5, fontWeight: '900' },
  emptyBox: { padding: 28, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.05)', alignItems: 'center', gap: 8 },
  emptyTitle: { color: '#FFF7ED', fontSize: 17, fontWeight: '800', fontFamily: SERIF },
  emptySub: { color: '#C9A4BC', fontSize: 12.5, textAlign: 'center' },
  emptyCta: { marginTop: 4, height: 38, paddingHorizontal: 18, borderRadius: 12, backgroundColor: '#FF2D95', alignItems: 'center', justifyContent: 'center' },
  emptyCtaTxt: { color: '#FFF', fontSize: 12.5, fontWeight: '800' },
  card: { padding: 15, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(245,210,138,0.22)', gap: 8 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  layoutBadge: { color: '#C084FC', fontSize: 10, fontWeight: '900', letterSpacing: 0.7 },
  dateTxt: { color: '#F5D28A', fontSize: 11.5, fontWeight: '700' },
  cardTitle: { color: '#FFF7FB', fontSize: 16.5, fontWeight: '800', fontFamily: SERIF },
  cardSub: { color: '#E2CBE0', fontSize: 12.5 },
  photoTagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  photoTag: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.08)' },
  photoTagTxt: { color: '#FFF', fontSize: 11, fontWeight: '600' },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  smallBtn: { flex: 1, height: 34, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  smallBtnTxt: { color: '#FFF', fontSize: 11.5, fontWeight: '700' },
  deleteBtn: { paddingHorizontal: 12, height: 34, borderRadius: 10, backgroundColor: 'rgba(239,68,68,0.18)', alignItems: 'center', justifyContent: 'center' },
  deleteTxt: { color: '#FCA5A5', fontSize: 11.5, fontWeight: '700' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 360, borderRadius: 22, padding: 18, backgroundColor: '#1B072B', borderWidth: 1, borderColor: '#F5D28A', gap: 10 },
  modalTitle: { color: '#FFF7ED', fontSize: 18, fontWeight: '800', fontFamily: SERIF },
  input: { width: '100%', height: 42, borderRadius: 12, paddingHorizontal: 12, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', color: '#FFFFFF', fontSize: 13 },
  tabPill: { flex: 1, height: 34, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  tabPillActive: { backgroundColor: 'rgba(245,210,138,0.28)', borderWidth: 1, borderColor: '#F5D28A' },
  photoPickerLabel: { color: '#F5D28A', fontSize: 11.5, fontWeight: '800' },
  photoPickChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'transparent' },
  photoPickChipActive: { backgroundColor: 'rgba(244,114,182,0.28)', borderColor: '#F472B6' },
  modalPrimaryBtn: { height: 42, borderRadius: 12, backgroundColor: '#FF2D95', alignItems: 'center', justifyContent: 'center' },
  modalPrimaryTxt: { color: '#FFF', fontSize: 13, fontWeight: '800' },
  modalGhostBtn: { height: 42, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  modalGhostTxt: { color: '#F3D4E7', fontSize: 13, fontWeight: '700' },
});
