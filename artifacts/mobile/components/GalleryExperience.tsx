import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon, { type AppIconName } from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import { useGalleryView, type GalleryViewMode } from '@/components/gallery/GalleryViewContext';
import { useScreenFocused } from '@/components/TabScene';
import SectionSoundtrackBar from '@/components/audio/SectionSoundtrackBar';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { useLikes } from '@/context/LikesContext';
import { usePrivateAccess, usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import type { GalleryItem } from '@/modules/private-vault/types';
import { useTwoPersonFeatures } from '@/hooks/useTwoPersonFeatures';
import {
  addPhotosToAlbum,
  createAlbum,
  createEmptyGalleryOrg,
  deleteAlbum,
  hidePhotos,
  loadGalleryOrg,
  restoreHiddenPhotos,
  saveGalleryOrg,
  type GalleryOrganizationState,
} from '@/services/gallery/galleryAlbums';
import Collage from '@/components/gallery/Collage';
import Masonry from '@/components/gallery/Masonry';
import Polaroids from '@/components/gallery/Polaroids';
import Slideshow from '@/components/gallery/Slideshow';
import Viewer from '@/components/gallery/Viewer';
import { MAX_CONTENT_WIDTH, PAGE_PADDING, SERIF, selectionFeedback } from '@/components/gallery/shared';

type GalleryFilter = 'All' | GalleryItem['category'] | 'Loved' | 'Memories';

const MODES: { value: GalleryViewMode; label: string; icon: AppIconName }[] = [
  { value: 'slideshow', label: 'Slideshow', icon: 'play' },
  { value: 'collage', label: 'Collage', icon: 'grid' },
  { value: 'masonry', label: 'Wall', icon: 'image' },
  { value: 'prints', label: 'Prints', icon: 'star' },
];

const FILTERS: { value: GalleryFilter; label: string }[] = [
  { value: 'All', label: 'All' },
  { value: 'Portraits', label: 'Portraits' },
  { value: 'Together', label: 'Together' },
  { value: 'Keepsakes', label: 'Keepsakes' },
  { value: 'Loved', label: 'Loved' },
  { value: 'Memories', label: 'Memories' },
];

/**
 * Redesigned Existing Gallery UI (in-place inside `/(tabs)/gallery`).
 * Preserves existing Vault biometric gate, thumbnails, Viewer, Collage, Masonry,
 * Polaroids, Slideshow, and Custom Albums, while adding Interactive Gallery Memories
 * and a balanced, non-overlapping responsive control hierarchy.
 */
export default function GalleryExperience() {
  const router = useRouter();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { isLiked, toggleLike, likedIds } = useLikes();
  const { mode, setMode } = useGalleryView();
  const { galleryItems } = usePrivateContent();
  const { loadPrivateImage, unlocked } = usePrivateAccess();
  const { setActiveSection } = useMusicPlayer();
  const isFocused = useScreenFocused();
  const { galleryMemories, saveGalleryMemoryMeta, upsertScrapbook } = useTwoPersonFeatures();

  const [filter, setFilter] = useState<GalleryFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'default' | 'title' | 'reverse'>('default');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [galleryOrg, setGalleryOrg] = useState<GalleryOrganizationState>(createEmptyGalleryOrg);
  const [activeAlbumId, setActiveAlbumId] = useState<string | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [albumModalOpen, setAlbumModalOpen] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState('');
  const [memoryModalPhoto, setMemoryModalPhoto] = useState<GalleryItem | null>(null);
  const [memNote, setMemNote] = useState('');
  const [memDate, setMemDate] = useState('');
  const [memTags, setMemTags] = useState('');
  const [memShare, setMemShare] = useState(false);
  const [viewer, setViewer] = useState<{ items: GalleryItem[]; index: number } | null>(null);
  const [slideshowIndex, setSlideshowIndex] = useState(0);

  useEffect(() => {
    void loadGalleryOrg().then(setGalleryOrg);
  }, []);

  const persistGalleryOrg = useCallback((next: GalleryOrganizationState) => {
    setGalleryOrg(next);
    void saveGalleryOrg(next);
  }, []);

  useEffect(() => {
    if (isFocused) {
      setActiveSection(mode === 'slideshow' ? 'slideshow' : 'gallery');
    }
  }, [isFocused, mode, setActiveSection]);

  const items = useMemo(() => {
    let list =
      filter === 'All'
        ? galleryItems
        : filter === 'Loved'
          ? galleryItems.filter((item) => likedIds.photo.includes(item.id))
          : filter === 'Memories'
            ? galleryItems.filter((item) => Boolean(galleryMemories[item.id]?.captionNote))
            : galleryItems.filter((item) => item.category === filter);

    if (activeAlbumId) {
      const alb = galleryOrg.albums.find((a) => a.id === activeAlbumId);
      if (alb) {
        const set = new Set(alb.photoIds);
        list = list.filter((item) => set.has(item.id));
      }
    }
    const hid = new Set(galleryOrg.hiddenIds);
    list = showHidden ? list.filter((i) => hid.has(i.id)) : list.filter((i) => !hid.has(i.id));

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((item) => {
        const mem = galleryMemories[item.id];
        return (
          item.title.toLowerCase().includes(q) ||
          item.caption.toLowerCase().includes(q) ||
          (mem?.captionNote ?? '').toLowerCase().includes(q) ||
          (mem?.tags ?? []).some((t) => t.toLowerCase().includes(q))
        );
      });
    }
    if (sortOrder === 'title') return [...list].sort((a, b) => a.title.localeCompare(b.title));
    if (sortOrder === 'reverse') return [...list].reverse();
    return list;
  }, [activeAlbumId, filter, galleryItems, galleryMemories, galleryOrg.albums, galleryOrg.hiddenIds, likedIds.photo, searchQuery, showHidden, sortOrder]);

  useEffect(() => {
    if (!isFocused || !unlocked || items.length === 0) return;
    const idx = Math.min(Math.max(slideshowIndex, 0), items.length - 1);
    const cur = items[idx];
    if (cur) void loadPrivateImage(cur.assetId, mode === 'slideshow' ? 'high' : 'low').catch(() => undefined);
  }, [isFocused, items, loadPrivateImage, mode, slideshowIndex, unlocked]);

  const counts = useMemo<Record<GalleryFilter, number>>(
    () => ({
      All: galleryItems.length,
      Portraits: galleryItems.filter((i) => i.category === 'Portraits').length,
      Together: galleryItems.filter((i) => i.category === 'Together').length,
      Keepsakes: galleryItems.filter((i) => i.category === 'Keepsakes').length,
      Loved: likedIds.photo.length,
      Memories: Object.values(galleryMemories).filter((m) => Boolean(m.captionNote)).length,
    }),
    [galleryItems, galleryMemories, likedIds.photo],
  );

  const checkLiked = useCallback((id: number) => isLiked('photo', id), [isLiked]);
  const toggle = useCallback((id: number) => toggleLike('photo', id), [toggleLike]);
  const open = useCallback((index: number) => {
    setSlideshowIndex(index);
    setViewer({ items, index });
  }, [items]);
  const closeViewer = useCallback((lastIndex?: number) => {
    if (typeof lastIndex === 'number') setSlideshowIndex(lastIndex);
    setViewer(null);
  }, []);

  const openMemoryEditor = (item: GalleryItem) => {
    const existing = galleryMemories[item.id];
    setMemoryModalPhoto(item);
    setMemNote(existing?.captionNote ?? item.caption ?? '');
    setMemDate(existing?.dateYmd ?? new Date().toISOString().slice(0, 10));
    setMemTags((existing?.tags ?? []).join(', '));
    setMemShare(existing?.sharedWithPartner ?? false);
  };

  const handleSaveMemoryModal = async () => {
    if (!memoryModalPhoto) return;
    await saveGalleryMemoryMeta({
      photoId: memoryModalPhoto.id,
      captionNote: memNote.trim(),
      dateYmd: memDate.trim() || new Date().toISOString().slice(0, 10),
      tags: memTags.split(',').map((s) => s.trim()).filter(Boolean),
      sharedWithPartner: memShare,
    });
    setMemoryModalPhoto(null);
  };

  const pageWidth = Math.min(screenWidth, MAX_CONTENT_WIDTH);
  const contentWidth = pageWidth - PAGE_PADDING * 2;
  const activeItem = items[Math.min(Math.max(slideshowIndex, 0), Math.max(0, items.length - 1))];

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" />

      <ScrollView
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top, 10) + 8,
            paddingBottom: Math.max(insets.bottom, 14) + (selectMode ? 168 : 112),
          },
        ]}
      >
        <View style={[styles.page, { width: pageWidth }]}>
          {/* Redesigned Aligned Header */}
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>OUR PRIVATE VAULT · {items.length} FRAMES</Text>
              <Text style={styles.screenTitle}>Gallery</Text>
            </View>
            <View style={styles.headerActions}>
              <TouchableOpacity
                onPress={() => router.push('/scrapbook' as never)}
                style={styles.headerBtn}
                accessibilityRole="button"
                accessibilityLabel="Open Memory Scrapbook"
              >
                <AppIcon name="book-open" size={16} color="#F5D28A" />
              </TouchableOpacity>
              {galleryOrg.hiddenIds.length > 0 && (
                <TouchableOpacity
                  onPress={() => setShowHidden((v) => !v)}
                  style={[styles.headerBtn, showHidden && styles.headerBtnWarn]}
                  accessibilityRole="button"
                  accessibilityLabel={showHidden ? 'Show visible photos' : 'Show hidden photos'}
                >
                  <AppIcon name="star" size={16} color={showHidden ? '#1A0420' : '#FDE68A'} />
                </TouchableOpacity>
              )}
              <TouchableOpacity
                onPress={() => {
                  selectionFeedback();
                  if (selectMode) {
                    setSelectMode(false);
                    setSelectedIds([]);
                  } else {
                    setSelectMode(true);
                  }
                }}
                style={[styles.selectPill, selectMode && styles.selectPillActive]}
                accessibilityRole="button"
                accessibilityLabel={selectMode ? 'Finish selection' : 'Select multiple'}
              >
                <Text style={[styles.selectPillTxt, selectMode && { color: '#1A0420' }]}>
                  {selectMode ? 'Done' : 'Select'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Symmetric 4-Segment View Mode Strip */}
          <View style={styles.modeRail}>
            {MODES.map((entry) => {
              const active = entry.value === mode;
              return (
                <Pressable
                  key={entry.value}
                  onPress={() => {
                    selectionFeedback();
                    setMode(entry.value);
                  }}
                  style={[styles.modeBtn, active && styles.modeBtnActive]}
                >
                  <AppIcon name={entry.icon} size={14} color={active ? '#FFFFFF' : '#E2BFD4'} />
                  <Text numberOfLines={1} style={[styles.modeTxt, active && styles.modeTxtActive]}>
                    {entry.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Search & Sort Row (Uniform 40px Height) */}
          <View style={styles.searchSortRow}>
            <View style={styles.searchBox}>
              <AppIcon name="search" size={15} color="#E9BBD4" />
              <TextInput
                value={searchQuery}
                onChangeText={(txt) => {
                  setSlideshowIndex(0);
                  setSearchQuery(txt);
                }}
                placeholder="Search title, caption, or memory tags…"
                placeholderTextColor="rgba(243,203,223,0.48)"
                style={styles.searchInput}
              />
              {searchQuery.length > 0 && (
                <Pressable onPress={() => setSearchQuery('')}>
                  <AppIcon name="x" size={15} color="#E9BBD4" />
                </Pressable>
              )}
            </View>
            <TouchableOpacity
              onPress={() => {
                selectionFeedback();
                setSlideshowIndex(0);
                setSortOrder((prev) => (prev === 'default' ? 'title' : prev === 'title' ? 'reverse' : 'default'));
              }}
              style={styles.sortBtn}
            >
              <Text style={styles.sortBtnTxt}>
                {sortOrder === 'default' ? 'Order' : sortOrder === 'title' ? 'A–Z' : 'Newest'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Single-Height Category & Custom Album Filter Strip */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRail}>
            {FILTERS.map((entry) => {
              const active = !activeAlbumId && filter === entry.value;
              return (
                <TouchableOpacity
                  key={entry.value}
                  onPress={() => {
                    selectionFeedback();
                    setActiveAlbumId(null);
                    setSlideshowIndex(0);
                    setFilter(entry.value);
                  }}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                >
                  <Text style={[styles.filterTxt, active && styles.filterTxtActive]}>
                    {entry.label} ({counts[entry.value]})
                  </Text>
                </TouchableOpacity>
              );
            })}
            {galleryOrg.albums.map((alb) => {
              const active = activeAlbumId === alb.id;
              return (
                <TouchableOpacity
                  key={alb.id}
                  onPress={() => {
                    selectionFeedback();
                    setActiveAlbumId(active ? null : alb.id);
                    setSlideshowIndex(0);
                  }}
                  onLongPress={() => {
                    if (selectMode) {
                      persistGalleryOrg(deleteAlbum(galleryOrg, alb.id));
                      if (active) setActiveAlbumId(null);
                    }
                  }}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                >
                  <Text style={[styles.filterTxt, active && styles.filterTxtActive]}>
                    {alb.name} ({alb.photoIds.length})
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Interactive Memory Caption Ribbon for active/first visible photo */}
          {activeItem && (
            <TouchableOpacity
              onPress={() => openMemoryEditor(activeItem)}
              activeOpacity={0.85}
              style={styles.memoryStrip}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.memoryEyebrow}>
                  {galleryMemories[activeItem.id]?.sharedWithPartner ? 'SHARED MEMORY NOTE' : 'INTERACTIVE MEMORY CAPTION'}
                </Text>
                <Text numberOfLines={1} style={styles.memoryCaption}>
                  {galleryMemories[activeItem.id]?.captionNote ||
                    activeItem.caption ||
                    'Tap to write a caption, date & tags for this memory'}
                </Text>
              </View>
              <Text style={styles.memoryEditBtn}>Edit Note</Text>
            </TouchableOpacity>
          )}

          {selectMode && (
            <View style={styles.selectChipWrap}>
              <Text style={styles.selectHint}>Tap frames below to include them:</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {items.map((it) => {
                  const picked = selectedIds.includes(it.id);
                  return (
                    <Pressable
                      key={`sel-${it.id}`}
                      onPress={() => {
                        selectionFeedback();
                        setSelectedIds((prev) =>
                          prev.includes(it.id) ? prev.filter((x) => x !== it.id) : [...prev, it.id],
                        );
                      }}
                      style={[styles.filterPill, picked && styles.filterPillActive]}
                    >
                      <Text style={[styles.filterTxt, picked && styles.filterTxtActive]} numberOfLines={1}>
                        {picked ? '♥ ' : ''}{it.title}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {mode !== 'slideshow' && <SectionSoundtrackBar section="gallery" />}
        </View>

        {items.length === 0 ? (
          <View style={[styles.page, { width: pageWidth }]}>
            <GlassView radius={24} intensity={40} style={styles.emptyCard}>
              <AppIcon name="heart" size={28} color="#FF8AB8" />
              <Text style={styles.emptyTitle}>No memories here yet</Text>
              <Text style={styles.emptyCopy}>
                {showHidden
                  ? 'No hidden photos. Tap All to return to your gallery.'
                  : 'Try clearing filters or heart photos to build Loved & Memory albums.'}
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setActiveAlbumId(null);
                  setShowHidden(false);
                  setSearchQuery('');
                  setFilter('All');
                }}
                style={styles.resetBtn}
              >
                <Text style={styles.resetBtnTxt}>Show All Moments</Text>
              </TouchableOpacity>
            </GlassView>
          </View>
        ) : mode === 'prints' ? (
          <View style={{ width: pageWidth }}>
            <Polaroids items={items} width={pageWidth} isLiked={checkLiked} onToggleLike={toggle} onOpen={open} />
          </View>
        ) : (
          <View style={[styles.page, { width: pageWidth }]}>
            {mode === 'slideshow' && (
              <Slideshow
                key={`${filter}-${activeAlbumId ?? 'none'}`}
                items={items}
                width={contentWidth}
                isLiked={checkLiked}
                onToggleLike={toggle}
                onOpen={open}
                isViewerOpen={viewer !== null}
                currentSlideIndex={slideshowIndex}
                onSlideChange={setSlideshowIndex}
              />
            )}
            {mode === 'collage' && (
              <Collage items={items} width={contentWidth} isLiked={checkLiked} onToggleLike={toggle} onOpen={open} />
            )}
            {mode === 'masonry' && (
              <Masonry items={items} width={contentWidth} isLiked={checkLiked} onToggleLike={toggle} onOpen={open} />
            )}
          </View>
        )}

        <View style={[styles.page, { width: pageWidth }]}>
          <EmotionalLinesFallback mode={mode} heightShort={screenHeight < 760} />
        </View>
      </ScrollView>

      {/* Aligned Multi-Select Bottom Action Dock */}
      {selectMode && selectedIds.length > 0 && (
        <View style={[styles.selectionDock, { bottom: Math.max(insets.bottom, 10) + 74 }]}>
          <TouchableOpacity
            onPress={() => {
              selectedIds.forEach((id) => {
                if (!isLiked('photo', id)) toggleLike('photo', id);
              });
              setSelectedIds([]);
              setSelectMode(false);
            }}
            style={[styles.dockBtn, { backgroundColor: '#EC4899' }]}
          >
            <Text style={styles.dockBtnTxt}>Love ({selectedIds.length})</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setAlbumModalOpen(true)} style={styles.dockBtn}>
            <Text style={styles.dockBtnTxt}>+ Album</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => {
              void upsertScrapbook({
                title: `Memory Page (${selectedIds.length})`,
                caption: 'Gathered from our Gallery',
                dateYmd: new Date().toISOString().slice(0, 10),
                photoIds: selectedIds,
              }).then(() => {
                setSelectedIds([]);
                setSelectMode(false);
                router.push('/scrapbook' as never);
              });
            }}
            style={styles.dockBtn}
          >
            <Text style={styles.dockBtnTxt}>+ Scrapbook</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => {
              persistGalleryOrg(
                showHidden
                  ? restoreHiddenPhotos(galleryOrg, selectedIds)
                  : hidePhotos(galleryOrg, selectedIds),
              );
              setSelectedIds([]);
              setSelectMode(false);
            }}
            style={styles.dockBtn}
          >
            <Text style={styles.dockBtnTxt}>{showHidden ? 'Restore' : 'Hide'}</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Create / Assign Custom Album Modal */}
      <Modal visible={albumModalOpen} transparent animationType="fade" onRequestClose={() => setAlbumModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Add {selectedIds.length} to Album</Text>
            <TextInput
              value={newAlbumName}
              onChangeText={setNewAlbumName}
              placeholder="New album name…"
              placeholderTextColor="rgba(255,255,255,0.45)"
              style={styles.modalInput}
            />
            <TouchableOpacity
              onPress={() => {
                if (!newAlbumName.trim()) return;
                persistGalleryOrg(createAlbum(galleryOrg, newAlbumName, selectedIds));
                setNewAlbumName('');
                setSelectedIds([]);
                setSelectMode(false);
                setAlbumModalOpen(false);
              }}
              style={styles.modalPrimaryBtn}
            >
              <Text style={styles.modalPrimaryTxt}>Create & Add</Text>
            </TouchableOpacity>
            {galleryOrg.albums.map((alb) => (
              <TouchableOpacity
                key={`pick-${alb.id}`}
                onPress={() => {
                  persistGalleryOrg(addPhotosToAlbum(galleryOrg, alb.id, selectedIds));
                  setSelectedIds([]);
                  setSelectMode(false);
                  setAlbumModalOpen(false);
                }}
                style={styles.modalGhostBtn}
              >
                <Text style={styles.modalGhostTxt}>Add to &quot;{alb.name}&quot; ({alb.photoIds.length})</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity onPress={() => setAlbumModalOpen(false)} style={styles.modalCancelBtn}>
              <Text style={styles.modalGhostTxt}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Interactive Gallery Memory Modal */}
      <Modal visible={Boolean(memoryModalPhoto)} transparent animationType="fade" onRequestClose={() => setMemoryModalPhoto(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Memory Note · {memoryModalPhoto?.title}</Text>
            <TextInput
              value={memNote}
              onChangeText={setMemNote}
              placeholder="Write what happened in this moment…"
              placeholderTextColor="rgba(255,255,255,0.45)"
              multiline
              style={[styles.modalInput, { height: 84, textAlignVertical: 'top', paddingTop: 10 }]}
            />
            <TextInput
              value={memDate}
              onChangeText={setMemDate}
              placeholder="Date YYYY-MM-DD"
              placeholderTextColor="rgba(255,255,255,0.45)"
              style={styles.modalInput}
            />
            <TextInput
              value={memTags}
              onChangeText={setMemTags}
              placeholder="Tags (comma-separated, e.g. dinner, rain)"
              placeholderTextColor="rgba(255,255,255,0.45)"
              style={styles.modalInput}
            />
            <View style={styles.shareToggleRow}>
              <Text style={styles.modalGhostTxt}>Include in Shared Journey Timeline</Text>
              <Switch value={memShare} onValueChange={setMemShare} />
            </View>
            <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
              <TouchableOpacity onPress={() => setMemoryModalPhoto(null)} style={[styles.modalGhostBtn, { flex: 1 }]}>
                <Text style={styles.modalGhostTxt}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => void handleSaveMemoryModal()} style={[styles.modalPrimaryBtn, { flex: 1 }]}>
                <Text style={styles.modalPrimaryTxt}>Save Note</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {viewer && (
        <Viewer
          items={viewer.items}
          initialIndex={viewer.index}
          isLiked={checkLiked}
          onToggleLike={toggle}
          onClose={closeViewer}
          allowAutoplay={mode === 'slideshow'}
          initialPlaying={mode === 'slideshow'}
        />
      )}
    </View>
  );
}

function EmotionalLinesFallback({ mode, heightShort }: { mode: GalleryViewMode; heightShort: boolean }) {
  if (heightShort) return null;
  const note =
    mode === 'slideshow'
      ? 'Every picture lingers gently — tap any frame to inspect full-screen.'
      : 'Every picture is a little piece of forever.';
  return (
    <View style={styles.closingBlock}>
      <Text style={styles.closingQuote}>{note}</Text>
      <Text style={styles.closingSig}>ANUP × ARYA</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scrollContent: { alignItems: 'center', gap: 14 },
  page: { paddingHorizontal: PAGE_PADDING, gap: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  eyebrow: { color: '#F5D28A', fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  screenTitle: { color: '#FFF8F4', fontSize: 30, fontWeight: '900', fontFamily: SERIF },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(245,210,138,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBtnWarn: { backgroundColor: '#F59E0B', borderColor: '#FDE68A' },
  selectPill: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(255,150,202,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255,206,232,0.34)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectPillActive: { backgroundColor: '#F472B6', borderColor: '#FBCFE8' },
  selectPillTxt: { color: '#FFE4F1', fontSize: 12, fontWeight: '800' },
  modeRail: {
    flexDirection: 'row',
    gap: 6,
    padding: 4,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,210,234,0.18)',
  },
  modeBtn: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  modeBtnActive: {
    backgroundColor: '#C92A82',
    borderWidth: 1,
    borderColor: 'rgba(255,206,232,0.5)',
  },
  modeTxt: { color: '#E2BFD4', fontSize: 11.5, fontWeight: '700' },
  modeTxtActive: { color: '#FFFFFF', fontWeight: '800' },
  searchSortRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchBox: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,206,232,0.2)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: { flex: 1, color: '#FFFFFF', fontSize: 13 },
  sortBtn: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,206,232,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sortBtnTxt: { color: '#FFE4F1', fontSize: 12, fontWeight: '800' },
  filterRail: { gap: 8 },
  filterPill: {
    height: 34,
    paddingHorizontal: 13,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,210,234,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPillActive: {
    backgroundColor: 'rgba(244,114,182,0.28)',
    borderColor: '#F472B6',
  },
  filterTxt: { color: '#E2BFD4', fontSize: 11.5, fontWeight: '700' },
  filterTxtActive: { color: '#FFFFFF', fontWeight: '800' },
  memoryStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(245,210,138,0.09)',
    borderWidth: 1,
    borderColor: 'rgba(245,210,138,0.26)',
  },
  memoryEyebrow: { color: '#F5D28A', fontSize: 9.5, fontWeight: '900', letterSpacing: 1 },
  memoryCaption: { color: '#FFF4FA', fontSize: 12.5, fontWeight: '600' },
  memoryEditBtn: { color: '#FDE68A', fontSize: 11.5, fontWeight: '800' },
  selectChipWrap: { gap: 6 },
  selectHint: { color: '#E2BFD4', fontSize: 11.5, fontWeight: '700' },
  emptyCard: { padding: 26, alignItems: 'center', gap: 10 },
  emptyTitle: { color: '#FFF8F4', fontSize: 17, fontWeight: '800', fontFamily: SERIF },
  emptyCopy: { color: '#E2BFD4', fontSize: 12.5, textAlign: 'center' },
  resetBtn: {
    marginTop: 4,
    height: 38,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: '#FF2D95',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetBtnTxt: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
  closingBlock: { alignItems: 'center', paddingVertical: 14, gap: 4 },
  closingQuote: { color: '#EAD0DE', fontSize: 13.5, fontStyle: 'italic', fontFamily: SERIF, textAlign: 'center' },
  closingSig: { color: '#F5D28A', fontSize: 10, fontWeight: '800', letterSpacing: 2 },
  selectionDock: {
    position: 'absolute',
    left: 14,
    right: 14,
    flexDirection: 'row',
    gap: 8,
    padding: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(20, 4, 34, 0.96)',
    borderWidth: 1,
    borderColor: '#F472B6',
  },
  dockBtn: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockBtnTxt: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 22,
    padding: 18,
    backgroundColor: '#1B072B',
    borderWidth: 1,
    borderColor: '#F5D28A',
    gap: 10,
  },
  modalTitle: { color: '#FFF7ED', fontSize: 17, fontWeight: '800', fontFamily: SERIF },
  modalInput: {
    width: '100%',
    height: 42,
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    color: '#FFFFFF',
    fontSize: 13,
  },
  shareToggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  modalPrimaryBtn: {
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FF2D95',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalPrimaryTxt: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  modalGhostBtn: {
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.09)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  modalCancelBtn: { height: 36, alignItems: 'center', justifyContent: 'center' },
  modalGhostTxt: { color: '#F3D4E7', fontSize: 12.5, fontWeight: '700' },
});
