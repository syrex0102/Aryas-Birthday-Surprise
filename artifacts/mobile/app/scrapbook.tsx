import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import PrivateVaultImage from '@/modules/private-vault/PrivateVaultImage';
import { usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { EncryptedMediaViewer } from '@/components/features/EncryptedMediaViewer';
import {
  PaintCanvasRenderer,
  RealPaintStudioModal,
  type PaintDocumentData,
} from '@/components/common/RealPaintStudio';
import PillSegmentedTabs from '@/components/ui/PillSegmentedTabs';
import { useTwoPersonFeatures } from '@/hooks/useTwoPersonFeatures';
import { getSanctuaryPillPalette, useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { triggerGentleHaptic } from '@/utils/haptics';
import type { ChatAttachmentMeta } from '@/services/sync/privateSpaceModel';
import type { ScrapbookLayout, ScrapbookPage } from '@/services/features/twoPersonStore';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const DRAFT_KEY = 'arya_scrapbook_unsaved_draft_v1';

const LAYOUTS: ReadonlyArray<{ id: ScrapbookLayout; label: string; desc: string }> = [
  { id: 'polaroid', label: 'Polaroid', desc: 'Crisp frame & tape ribbon' },
  { id: 'editorial', label: 'Editorial', desc: 'Serif story + hero spread' },
  { id: 'grid', label: 'Memory Grid', desc: 'Balanced 2-up photo quilt' },
  { id: 'collage', label: 'Collage', desc: 'Layered photos & note card' },
];

const STICKERS = ['✦', '♡', '✿', '🌙', '💫', '🌹', '🎀', '📸'] as const;

function renderLayoutPageCard(
  page: Pick<
    ScrapbookPage,
    'id' | 'title' | 'caption' | 'notes' | 'dateYmd' | 'photoIds' | 'mediaAttachments' | 'layout' | 'stickers' | 'sketchJson'
  >,
  galleryItems: Array<{ id: number; assetId: string; title: string }>,
  theme: ReturnType<typeof useSanctuaryTheme>,
  compactList: boolean,
) {
  let parsedSketch: PaintDocumentData | null = null;
  if (page.sketchJson) {
    try {
      parsedSketch = JSON.parse(page.sketchJson) as PaintDocumentData;
    } catch {
      parsedSketch = null;
    }
  }

  const resolvedPhotos = page.photoIds
    .map((pid) => galleryItems.find((g) => g.id === pid))
    .filter((x): x is { id: number; assetId: string; title: string } => Boolean(x));

  return (
    <View style={{ gap: 10 }}>
      <View style={styles.layoutBadgeRow}>
        <Text style={[styles.layoutTag, { color: theme.accentChipText }]}>
          {page.layout.toUpperCase()}
        </Text>
        <Text style={{ color: theme.textMuted, fontSize: 11.5 }}>{page.dateYmd}</Text>
      </View>

      {page.layout === 'polaroid' && (
        <View style={[styles.polaroidMat, { backgroundColor: theme.isLight ? '#FFFDF8' : '#1E0D2E', borderColor: theme.borderStrong }]}>
          <View style={styles.tapeStrip} />
          {resolvedPhotos[0] ? (
            <PrivateVaultImage
              assetId={resolvedPhotos[0].assetId}
              style={{ width: '100%', height: compactList ? 148 : 210, borderRadius: 10 }}
            />
          ) : null}
          {page.caption ? (
            <Text style={[styles.polaroidCaption, { color: theme.textPrimary }]}>{page.caption}</Text>
          ) : null}
        </View>
      )}

      {page.layout === 'editorial' && (
        <View style={{ gap: 8 }}>
          {resolvedPhotos[0] ? (
            <PrivateVaultImage
              assetId={resolvedPhotos[0].assetId}
              style={{ width: '100%', height: compactList ? 130 : 185, borderRadius: 14 }}
            />
          ) : null}
          <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>{page.title}</Text>
          {page.caption ? (
            <Text style={[styles.bodyTxt, { color: theme.textSecondary, fontStyle: 'italic' }]}>
              “{page.caption}”
            </Text>
          ) : null}
        </View>
      )}

      {(page.layout === 'grid' || page.layout === 'collage') && (
        <View style={{ gap: 8 }}>
          {resolvedPhotos.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {(compactList ? resolvedPhotos.slice(0, 4) : resolvedPhotos).map((g, idx) => (
                <PrivateVaultImage
                  key={g.id}
                  assetId={g.assetId}
                  style={{
                    width: page.layout === 'collage' && idx === 0 ? '100%' : '48.5%',
                    height: compactList ? 92 : 124,
                    borderRadius: 12,
                  }}
                />
              ))}
            </View>
          )}
        </View>
      )}

      {!compactList &&
        page.mediaAttachments &&
        page.mediaAttachments.slice(0, 3).map((att) => (
          <EncryptedMediaViewer key={att.attachmentId} attachment={att} height={175} />
        ))}

      {!compactList && parsedSketch ? (
        <View style={[styles.sketchBox, { borderColor: theme.borderSubtle }]}>
          <View style={{ width: '100%', height: 150, overflow: 'hidden', borderRadius: 10 }}>
            <PaintCanvasRenderer data={parsedSketch} showGridOverride={false} patternIdSuffix={`sb-${page.id}`} />
          </View>
        </View>
      ) : null}

      {page.notes ? (
        <View style={[styles.noteCard, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}>
          <Text style={[styles.handwrittenNote, { color: theme.textPrimary }]}>{page.notes}</Text>
        </View>
      ) : null}

      {page.stickers.length > 0 && (
        <Text style={{ fontSize: 16, letterSpacing: 4 }}>{page.stickers.join(' ')}</Text>
      )}
    </View>
  );
}

function ScrapbookContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useSanctuaryTheme();
  const pillPalette = getSanctuaryPillPalette(theme);
  const { galleryItems } = usePrivateContent();
  const privateSpace = useOptionalPrivateSpace();
  const {
    loaded,
    scrapbooks,
    upsertScrapbook,
    reorderScrapbooks,
    deleteScrapbook,
  } = useTwoPersonFeatures();

  const [scope, setScope] = useState<'all' | 'shared' | 'private'>('all');
  const [composeOpen, setComposeOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [sketchModalOpen, setSketchModalOpen] = useState(false);
  const [viewing, setViewing] = useState<ScrapbookPage | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [notes, setNotes] = useState('');
  const [dateYmd, setDateYmd] = useState(() => new Date().toISOString().slice(0, 10));
  const [layout, setLayout] = useState<ScrapbookLayout>('polaroid');
  const [visibility, setVisibility] = useState<'shared' | 'private'>('shared');
  const [photoIds, setPhotoIds] = useState<number[]>([]);
  const [mediaAttachments, setMediaAttachments] = useState<ChatAttachmentMeta[]>([]);
  const [stickers, setStickers] = useState<string[]>(['✦', '♡']);
  const [sketchJson, setSketchJson] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Restore unsaved draft on open so accidental exit never loses work
  useEffect(() => {
    void AsyncStorage.getItem(DRAFT_KEY)
      .then((raw) => {
        if (!raw) return;
        const d = JSON.parse(raw) as Partial<{
          title: string;
          caption: string;
          notes: string;
          dateYmd: string;
          layout: ScrapbookLayout;
          visibility: 'shared' | 'private';
          photoIds: number[];
          stickers: string[];
          sketchJson: string | null;
        }>;
        if (typeof d.title === 'string') setTitle(d.title);
        if (typeof d.caption === 'string') setCaption(d.caption);
        if (typeof d.notes === 'string') setNotes(d.notes);
        if (typeof d.dateYmd === 'string') setDateYmd(d.dateYmd);
        if (d.layout) setLayout(d.layout);
        if (d.visibility) setVisibility(d.visibility);
        if (Array.isArray(d.photoIds)) setPhotoIds(d.photoIds);
        if (Array.isArray(d.stickers)) setStickers(d.stickers);
        if (typeof d.sketchJson === 'string') setSketchJson(d.sketchJson);
      })
      .catch(() => undefined);
  }, []);

  // Save in-progress draft when editing new pages
  useEffect(() => {
    if (!composeOpen || editingId) return;
    const t = setTimeout(() => {
      void AsyncStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ title, caption, notes, dateYmd, layout, visibility, photoIds, stickers, sketchJson }),
      ).catch(() => undefined);
    }, 400);
    return () => clearTimeout(t);
  }, [caption, composeOpen, dateYmd, editingId, layout, notes, photoIds, sketchJson, stickers, title, visibility]);

  const orderedPages = useMemo(() => {
    return scrapbooks
      .filter((s) => (scope === 'all' ? true : (s.visibility ?? 'shared') === scope))
      .sort((a, b) => {
        const oa = typeof a.orderIndex === 'number' ? a.orderIndex : Number.MAX_SAFE_INTEGER;
        const ob = typeof b.orderIndex === 'number' ? b.orderIndex : Number.MAX_SAFE_INTEGER;
        if (oa !== ob) return oa - ob;
        return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
      });
  }, [scope, scrapbooks]);

  const openNewPage = () => {
    setEditingId(null);
    setPreviewMode(false);
    setMediaAttachments([]);
    setComposeOpen(true);
  };

  const openEditPage = (p: ScrapbookPage) => {
    setViewing(null);
    setEditingId(p.id);
    setTitle(p.title);
    setCaption(p.caption);
    setNotes(p.notes ?? '');
    setDateYmd(p.dateYmd);
    setLayout(p.layout);
    setVisibility(p.visibility ?? 'shared');
    setPhotoIds(p.photoIds);
    setMediaAttachments(p.mediaAttachments ?? []);
    setStickers(p.stickers);
    setSketchJson(p.sketchJson ?? null);
    setPreviewMode(false);
    setComposeOpen(true);
  };

  const handleAttachOriginalMedia = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission needed', 'Allow photo library access to add your original photos/videos.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        quality: 1,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      if (!privateSpace?.uploadEncryptedAttachmentFile) {
        Alert.alert('Vault locked', 'Unlock your Private Vault before encrypting scrapbook media.');
        return;
      }
      const isVideo = asset.type === 'video' || (asset.mimeType ?? '').startsWith('video/');
      if ((asset.fileSize ?? 0) > (isVideo ? 45 : 20) * 1024 * 1024) {
        Alert.alert('File too large', isVideo ? 'Video limit is 45 MB.' : 'Photo limit is 20 MB.');
        return;
      }
      setUploadMsg('Uploading original encrypted media…');
      const meta = await privateSpace.uploadEncryptedAttachmentFile({
        localUri: asset.uri,
        fileName: asset.fileName ?? `scrapbook-${Date.now()}.${isVideo ? 'mp4' : 'jpg'}`,
        mimeType: asset.mimeType ?? (isVideo ? 'video/mp4' : 'image/jpeg'),
        isImage: !isVideo,
      });
      setMediaAttachments((prev) => [...prev, meta]);
      setUploadMsg(null);
    } catch (e) {
      setUploadMsg(null);
      Alert.alert('Upload Failed', e instanceof Error ? e.message : 'Unable to upload media right now.');
    }
  };

  const handleSave = async () => {
    if (!title.trim() && !caption.trim() && photoIds.length === 0 && mediaAttachments.length === 0 && !notes.trim()) {
      Alert.alert('Empty Page', 'Add a title, photo, caption, note, or sketch before saving.');
      return;
    }
    setSaving(true);
    try {
      const synced = await upsertScrapbook({
        id: editingId ?? undefined,
        title: title.trim() || 'Our Scrapbook Page',
        caption,
        notes,
        dateYmd: /^\d{4}-\d{2}-\d{2}$/.test(dateYmd.trim())
          ? dateYmd.trim()
          : new Date().toISOString().slice(0, 10),
        layout,
        visibility,
        photoIds,
        mediaAttachments,
        stickers,
        sketchJson,
      });
      if (!editingId) {
        setTitle('');
        setCaption('');
        setNotes('');
        setPhotoIds([]);
        setMediaAttachments([]);
        setSketchJson(null);
        void AsyncStorage.removeItem(DRAFT_KEY).catch(() => undefined);
      }
      triggerGentleHaptic('success');
      setComposeOpen(false);
      setToast(
        visibility === 'private'
          ? 'Saved private scrapbook page ✓'
          : synced
            ? 'Scrapbook page saved & synced ✓'
            : 'Saved offline — will sync when connected',
      );
      setTimeout(() => setToast(null), 2800);
    } finally {
      setSaving(false);
    }
  };

  const movePageOrder = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= orderedPages.length) return;
    const ids = orderedPages.map((p) => p.id);
    const tmp = ids[index];
    ids[index] = ids[nextIdx];
    ids[nextIdx] = tmp;
    void reorderScrapbooks(ids);
  };

  const bg: readonly [string, string, string] = theme.isLight
    ? [theme.backdropColors[0], theme.backdropColors[1], theme.backdropColors[2]]
    : ['#150526', '#25093A', '#0A0213'];

  return (
    <LinearGradient colors={bg} style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, 12) + 6, paddingBottom: Math.max(insets.bottom, 16) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as never))}
            style={[styles.iconBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
          >
            <Ionicons name="chevron-back" size={21} color={theme.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[styles.eyebrow, { color: theme.goldAccent }]}>CURATED MEMORY ALBUMS</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Our Scrapbook</Text>
          </View>
          <TouchableOpacity onPress={openNewPage} style={[styles.addBtn, { backgroundColor: theme.accentGradient[0] }]}>
            <Ionicons name="add" size={18} color={theme.textOnAccent} />
            <Text style={[styles.addBtnTxt, { color: theme.textOnAccent }]}>Page</Text>
          </TouchableOpacity>
        </View>

        <PillSegmentedTabs
          value={scope}
          onChange={setScope}
          palette={pillPalette}
          height={40}
          accessibilityLabel="Scrapbook filter"
          items={[
            { id: 'all', label: 'All Pages' },
            { id: 'shared', label: 'Shared' },
            { id: 'private', label: 'Private' },
          ]}
        />

        {toast ? (
          <View style={[styles.toastBanner, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
            <Text style={{ color: theme.accentChipText, fontSize: 12.5, fontWeight: '800' }}>{toast}</Text>
          </View>
        ) : null}

        {!loaded ? (
          <View style={[styles.emptyBox, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <Text style={{ color: theme.textSecondary }}>Loading your scrapbook pages…</Text>
          </View>
        ) : orderedPages.length === 0 ? (
          <View style={[styles.emptyBox, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <Ionicons name="book-outline" size={34} color={theme.goldAccent} />
            <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>Start Your First Page</Text>
            <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
              Combine Gallery memories, original photos, handwritten notes, and stickers across Polaroid or Collage spreads.
            </Text>
            <TouchableOpacity onPress={openNewPage} style={[styles.ctaBtn, { backgroundColor: theme.accentGradient[0] }]}>
              <Text style={{ color: theme.textOnAccent, fontWeight: '800' }}>Create Scrapbook Page</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            {orderedPages.map((page, index) => (
              <TouchableOpacity
                key={page.id}
                onPress={() => setViewing(page)}
                activeOpacity={0.86}
                style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                  <Text style={[styles.pageTitle, { color: theme.textPrimary, flex: 1 }]} numberOfLines={1}>
                    {page.title}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                    {index > 0 && (
                      <TouchableOpacity onPress={() => movePageOrder(index, -1)} style={styles.miniReorderBtn}>
                        <Ionicons name="arrow-up" size={14} color={theme.accentChipText} />
                      </TouchableOpacity>
                    )}
                    {index < orderedPages.length - 1 && (
                      <TouchableOpacity onPress={() => movePageOrder(index, 1)} style={styles.miniReorderBtn}>
                        <Ionicons name="arrow-down" size={14} color={theme.accentChipText} />
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                {renderLayoutPageCard(page, galleryItems, theme, true)}

                <View style={styles.cardFooter}>
                  <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                    {page.visibility === 'private' ? 'Private Page' : 'Shared With Partner'} · {(page.photoIds.length + (page.mediaAttachments?.length ?? 0))} media
                  </Text>
                  <Text style={{ color: theme.accentChipText, fontSize: 11.5, fontWeight: '800' }}>Open Page →</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Full Page Viewer */}
      <Modal visible={Boolean(viewing)} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <View style={[styles.modalBackdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }} style={{ width: '100%' }}>
            {viewing && (
              <View style={[styles.fullCard, { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderStrong }]}>
                <Text style={[styles.pageTitle, { fontSize: 21, color: theme.textPrimary }]}>{viewing.title}</Text>
                {renderLayoutPageCard(viewing, galleryItems, theme, false)}
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
                  <TouchableOpacity
                    onPress={() => {
                      const target = viewing;
                      Alert.alert(
                        'Delete Scrapbook Page?',
                        'Removes only this scrapbook page. Original Gallery photos stay untouched.',
                        [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Delete Page',
                            style: 'destructive',
                            onPress: () => {
                              setViewing(null);
                              void deleteScrapbook(target.id);
                            },
                          },
                        ],
                      );
                    }}
                    style={[styles.ghostBtn, { backgroundColor: theme.dangerTint, flex: 1 }]}
                  >
                    <Text style={{ color: theme.dangerText, fontWeight: '700' }}>Delete</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => openEditPage(viewing)}
                    style={[styles.ghostBtn, { backgroundColor: theme.accentSoftBg, flex: 1 }]}
                  >
                    <Text style={{ color: theme.accentChipText, fontWeight: '800' }}>Edit Page</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setViewing(null)}
                    style={[styles.ghostBtn, { backgroundColor: theme.accentGradient[0], flex: 1 }]}
                  >
                    <Text style={{ color: theme.textOnAccent, fontWeight: '800' }}>Close</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </ScrollView>
        </View>
      </Modal>

      {/* Page Builder + Live Preview Modal */}
      <Modal visible={composeOpen} transparent animationType="slide" onRequestClose={() => setComposeOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={[styles.modalBackdrop, { backgroundColor: theme.surfaceModalBackdrop, justifyContent: 'flex-end', padding: 0 }]}
        >
          <View style={[styles.sheet, { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderStrong }]}>
            <View style={styles.header}>
              <Text style={[styles.pageTitle, { flex: 1, fontSize: 19, color: theme.textPrimary }]}>
                {previewMode ? 'Page Preview' : editingId ? 'Edit Scrapbook Page' : 'New Scrapbook Page'}
              </Text>
              <TouchableOpacity
                onPress={() => setPreviewMode((v) => !v)}
                style={[styles.chip, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
              >
                <Text style={{ color: theme.accentChipText, fontSize: 12, fontWeight: '800' }}>
                  {previewMode ? 'Edit' : 'Preview'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setComposeOpen(false)} style={[styles.iconBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                <Ionicons name="close" size={19} color={theme.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ gap: 11, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
              {previewMode ? (
                <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderStrong }]}>
                  <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>{title || 'Our Scrapbook Page'}</Text>
                  {renderLayoutPageCard(
                    {
                      id: editingId ?? 'preview',
                      title: title || 'Our Scrapbook Page',
                      caption,
                      notes,
                      dateYmd,
                      photoIds,
                      mediaAttachments,
                      layout,
                      stickers,
                      sketchJson,
                    },
                    galleryItems,
                    theme,
                    false,
                  )}
                </View>
              ) : (
                <>
                  <TextInput
                    value={title}
                    onChangeText={setTitle}
                    placeholder="Page Title (e.g. Rainy Cafe Evening)"
                    placeholderTextColor={theme.placeholderText}
                    maxLength={65}
                    style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
                  />
                  <TextInput
                    value={dateYmd}
                    onChangeText={setDateYmd}
                    placeholder="Date (YYYY-MM-DD)"
                    placeholderTextColor={theme.placeholderText}
                    style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
                  />
                  <TextInput
                    value={caption}
                    onChangeText={setCaption}
                    placeholder="Short caption under photo…"
                    placeholderTextColor={theme.placeholderText}
                    maxLength={140}
                    style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
                  />
                  <TextInput
                    value={notes}
                    onChangeText={setNotes}
                    placeholder="Handwritten-style margin note…"
                    placeholderTextColor={theme.placeholderText}
                    multiline
                    maxLength={400}
                    style={[
                      styles.input,
                      {
                        height: 82,
                        paddingTop: 10,
                        textAlignVertical: 'top',
                        backgroundColor: theme.surfaceInput,
                        borderColor: theme.surfaceInputBorder,
                        color: theme.textPrimary,
                      },
                    ]}
                  />

                  <Text style={[styles.lbl, { color: theme.textSecondary }]}>Page Layout &amp; Privacy</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {LAYOUTS.map((l) => (
                      <TouchableOpacity
                        key={l.id}
                        onPress={() => setLayout(l.id)}
                        style={[styles.chip, { backgroundColor: layout === l.id ? theme.accentSoftBg : theme.surfaceInput, borderColor: layout === l.id ? theme.accentPrimary : theme.borderSubtle }]}
                      >
                        <Text style={{ color: layout === l.id ? theme.accentChipText : theme.textSecondary, fontSize: 12, fontWeight: '800' }}>{l.label}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>

                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {(['shared', 'private'] as const).map((v) => (
                      <TouchableOpacity
                        key={v}
                        onPress={() => setVisibility(v)}
                        style={[styles.chip, { backgroundColor: visibility === v ? theme.accentSoftBg : theme.surfaceInput, borderColor: visibility === v ? theme.accentPrimary : theme.borderSubtle }]}
                      >
                        <Text style={{ color: visibility === v ? theme.accentChipText : theme.textSecondary, fontSize: 12, fontWeight: '800' }}>
                          {v === 'shared' ? 'Shared Page' : 'Private Page'}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <Text style={[styles.lbl, { color: theme.textSecondary }]}>Stickers</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {STICKERS.map((st) => {
                      const on = stickers.includes(st);
                      return (
                        <TouchableOpacity
                          key={st}
                          onPress={() =>
                            setStickers((prev) => (prev.includes(st) ? prev.filter((x) => x !== st) : [...prev, st]))
                          }
                          style={[styles.chip, { backgroundColor: on ? theme.accentSoftBg : theme.surfaceInput, borderColor: on ? theme.accentPrimary : theme.borderSubtle }]}
                        >
                          <Text style={{ fontSize: 15 }}>{st}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={[styles.lbl, { color: theme.textSecondary }]}>Gallery Photos ({photoIds.length} selected)</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {galleryItems.map((g) => {
                      const on = photoIds.includes(g.id);
                      return (
                        <TouchableOpacity
                          key={g.id}
                          onPress={() =>
                            setPhotoIds((prev) => (prev.includes(g.id) ? prev.filter((id) => id !== g.id) : [...prev, g.id]))
                          }
                          style={{
                            width: 56,
                            height: 56,
                            borderRadius: 12,
                            overflow: 'hidden',
                            borderWidth: on ? 2.5 : 1,
                            borderColor: on ? theme.accentPrimary : theme.borderSubtle,
                          }}
                        >
                          <PrivateVaultImage assetId={g.assetId} style={{ width: '100%', height: '100%' }} />
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    <TouchableOpacity
                      onPress={() => void handleAttachOriginalMedia()}
                      style={[styles.chip, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}
                    >
                      <Ionicons name="lock-closed" size={14} color={theme.accentPrimary} />
                      <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '700' }}>
                        {uploadMsg ?? `Add Encrypted Photo/Video (${mediaAttachments.length})`}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => setSketchModalOpen(true)}
                      style={[styles.chip, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}
                    >
                      <Ionicons name="brush-outline" size={14} color={theme.goldAccent} />
                      <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '700' }}>
                        {sketchJson ? 'Edit Handwritten Sketch ✓' : 'Add Handwritten Note'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}

              <TouchableOpacity
                disabled={saving}
                onPress={() => void handleSave()}
                style={[styles.ctaBtn, { backgroundColor: theme.accentGradient[0], opacity: saving ? 0.65 : 1 }]}
              >
                <Text style={{ color: theme.textOnAccent, fontWeight: '800' }}>
                  {saving ? 'Saving Page…' : editingId ? 'Update Scrapbook Page' : 'Save Scrapbook Page'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <RealPaintStudioModal
        visible={sketchModalOpen}
        title="Scrapbook Handwritten Note"
        saveLabel="Attach to Page"
        onClose={() => setSketchModalOpen(false)}
        onSave={(data) => {
          setSketchJson(JSON.stringify(data));
          setSketchModalOpen(false);
        }}
      />
    </LinearGradient>
  );
}

export default function ScrapbookScreen() {
  return (
    <PrivateContentGate sectionLabel="Our Scrapbook">
      <ScrapbookContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { fontSize: 25, fontWeight: '900', fontFamily: SERIF },
  addBtn: { height: 38, paddingHorizontal: 14, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 5 },
  addBtnTxt: { fontSize: 12.5, fontWeight: '900' },
  toastBanner: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1, alignItems: 'center' },
  emptyBox: { padding: 24, borderRadius: 22, borderWidth: 1, alignItems: 'center', gap: 10 },
  emptyTitle: { fontSize: 18, fontWeight: '800', fontFamily: SERIF },
  emptySub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  ctaBtn: { height: 42, paddingHorizontal: 20, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 20, borderWidth: 1, padding: 15, gap: 10 },
  pageTitle: { fontSize: 17, fontWeight: '800', fontFamily: SERIF },
  miniReorderBtn: { width: 26, height: 26, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  layoutBadgeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  layoutTag: { fontSize: 10, fontWeight: '900', letterSpacing: 0.9 },
  polaroidMat: { padding: 10, paddingBottom: 14, borderRadius: 14, borderWidth: 1, gap: 8, position: 'relative' },
  tapeStrip: { alignSelf: 'center', width: 58, height: 14, borderRadius: 4, backgroundColor: 'rgba(244, 114, 182, 0.35)', marginTop: -4 },
  polaroidCaption: { fontSize: 13.5, fontFamily: SERIF, fontStyle: 'italic', textAlign: 'center' },
  bodyTxt: { fontSize: 13.5, lineHeight: 20 },
  noteCard: { padding: 12, borderRadius: 12, borderWidth: 1 },
  handwrittenNote: { fontSize: 13.5, fontFamily: SERIF, fontStyle: 'italic', lineHeight: 20 },
  sketchBox: { padding: 6, borderRadius: 12, borderWidth: 1 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 },
  modalBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 18 },
  fullCard: { width: '100%', maxWidth: 400, alignSelf: 'center', borderRadius: 24, padding: 20, borderWidth: 1.5, gap: 12 },
  ghostBtn: { height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  sheet: { width: '100%', maxHeight: '90%', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, borderTopWidth: 1.5, gap: 12 },
  input: { width: '100%', height: 42, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, fontSize: 13.5 },
  lbl: { fontSize: 11.5, fontWeight: '800' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 11, height: 34, borderRadius: 11, borderWidth: 1 },
});
