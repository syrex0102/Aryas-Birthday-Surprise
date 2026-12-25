import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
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
import Animated, { useAnimatedStyle, useSharedValue, withTiming, Easing } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useGalleryView, type GalleryViewMode } from '@/components/gallery/GalleryViewContext';
import { useScreenFocused } from '@/components/TabScene';
import SectionSoundtrackBar from '@/components/audio/SectionSoundtrackBar';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon, { type AppIconName } from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import {
  PaintCanvasRenderer,
  RealPaintStudioModal,
  type PaintDocumentData,
} from '@/components/common/RealPaintStudio';
import {
  deleteGalleryDrawing,
  loadGalleryDrawings,
  saveGalleryDrawing,
  type SavedGalleryDrawing,
} from '@/services/gallery/galleryDrawingsStore';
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
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useLikes } from '@/context/LikesContext';
import { useTwoPersonFeatures } from '@/hooks/useTwoPersonFeatures';
import type { GalleryItem } from '@/modules/private-vault/types';
import { usePrivateAccess, usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import EmotionalLines from '@/components/gallery/EmotionalLines';
import Collage from '@/components/gallery/Collage';
import Masonry from '@/components/gallery/Masonry';
import Polaroids from '@/components/gallery/Polaroids';
import Slideshow, { SLIDE_MS } from '@/components/gallery/Slideshow';
import Viewer from '@/components/gallery/Viewer';
import {
  MAX_CONTENT_WIDTH,
  PAGE_PADDING,
  SERIF,
  SectionHeading,
  selectionFeedback,
} from '@/components/gallery/shared';

type GalleryFilter = 'All' | GalleryItem['category'] | 'Loved' | 'Memories';

const MODES: { value: GalleryViewMode; label: string; icon: AppIconName }[] = [
  { value: 'slideshow', label: 'Slideshow', icon: 'play' },
  { value: 'collage', label: 'Collage', icon: 'grid' },
  { value: 'masonry', label: 'Masonry', icon: 'image' },
  { value: 'prints', label: 'Prints', icon: 'star' },
];

const MODE_GUTTER = 5;
const MODE_SETTLE_MS = 210;
const MODE_SETTLE_EASING = Easing.out(Easing.cubic);
const HAPTIC_THROTTLE_MS = 35;

const FILTERS: { value: GalleryFilter; label: string }[] = [
  { value: 'All', label: 'All moments' },
  { value: 'Portraits', label: 'Portraits' },
  { value: 'Together', label: 'Together' },
  { value: 'Keepsakes', label: 'Keepsakes' },
  { value: 'Loved', label: 'Loved' },
  { value: 'Memories', label: 'Notes' },
];

const SECTION_COPY: Record<GalleryViewMode, { eyebrow: string; title: string; accent: string; note: string }> = {
  slideshow: {
    eyebrow: 'NOW PLAYING',
    title: 'Her story,',
    accent: 'one by one.',
    note: `Each memory lingers for ${SLIDE_MS / 1000} quiet seconds. Tap any frame for full screen.`,
  },
  collage: {
    eyebrow: 'THE MEMORY BOARD',
    title: 'A gallery',
    accent: 'of us.',
    note: 'One favorite frame, with little moments gathered around it.',
  },
  masonry: {
    eyebrow: 'THE WALL',
    title: 'Little pieces',
    accent: 'of forever.',
    note: 'Two staggered columns that keep every picture as it was taken.',
  },
  prints: {
    eyebrow: 'KEEPSAKE PRINTS',
    title: 'Pinned for',
    accent: 'you, Arya.',
    note: 'Swipe sideways through the little pile of prints.',
  },
};

export default function GalleryExperience() {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { isLiked, toggleLike, likedIds } = useLikes();
  const { mode, setMode } = useGalleryView();
  const { galleryItems } = usePrivateContent();
  const { loadPrivateImage, unlocked } = usePrivateAccess();
  const { setActiveSection } = useMusicPlayer();
  const isFocused = useScreenFocused();
  const { galleryMemories, saveGalleryMemoryMeta } = useTwoPersonFeatures();

  const [filter, setFilter] = useState<GalleryFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'default' | 'title' | 'reverse'>('default');
  const reduceMotion = useReducedMotion();
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [galleryOrg, setGalleryOrg] = useState<GalleryOrganizationState>(createEmptyGalleryOrg);
  const [activeAlbumId, setActiveAlbumId] = useState<string | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState('');
  const [albumModalOpen, setAlbumModalOpen] = useState(false);

  const [memoryModalPhoto, setMemoryModalPhoto] = useState<GalleryItem | null>(null);
  const [memNote, setMemNote] = useState('');
  const [memDate, setMemDate] = useState('');
  const [memTags, setMemTags] = useState('');
  const [memShare, setMemShare] = useState(false);

  // Real Paint Studio inside Gallery
  const [drawings, setDrawings] = useState<SavedGalleryDrawing[]>([]);
  const [paintOpen, setPaintOpen] = useState(false);
  const [editingDrawing, setEditingDrawing] = useState<SavedGalleryDrawing | null>(null);

  useEffect(() => {
    void loadGalleryOrg().then(setGalleryOrg);
    void loadGalleryDrawings().then(setDrawings);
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

  const isShortScreen = screenHeight < 820;
  const [viewer, setViewer] = useState<{ items: GalleryItem[]; index: number } | null>(null);
  const [slideshowIndex, setSlideshowIndex] = useState(0);

  const pageWidth = Math.min(screenWidth, MAX_CONTENT_WIDTH);
  const contentWidth = pageWidth - PAGE_PADDING * 2;
  const barTop = insets.top + (Platform.OS === 'web' ? 12 : 6);
  const barHeight = 60;
  const barWidth = Math.min(contentWidth, 400);

  const initialAvailableWidth = barWidth - MODE_GUTTER * 2;
  const segmentWidth = Math.max(0, initialAvailableWidth / MODES.length);
  const activeModeIndex = Math.max(0, MODES.findIndex((entry) => entry.value === mode));
  const pillTranslateX = useSharedValue(activeModeIndex * segmentWidth);

  useEffect(() => {
    pillTranslateX.value = withTiming(activeModeIndex * segmentWidth, {
      duration: reduceMotion ? 0 : MODE_SETTLE_MS,
      easing: MODE_SETTLE_EASING,
    });
  }, [activeModeIndex, pillTranslateX, reduceMotion, segmentWidth]);

  const activePillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pillTranslateX.value }],
  }));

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
    if (showHidden) {
      const hid = new Set(galleryOrg.hiddenIds);
      list = list.filter((item) => hid.has(item.id));
    } else if (galleryOrg.hiddenIds.length > 0) {
      const hid = new Set(galleryOrg.hiddenIds);
      list = list.filter((item) => !hid.has(item.id));
    }
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((item) => {
        const mem = galleryMemories[item.id];
        return (
          item.title.toLowerCase().includes(q) ||
          item.caption.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          (mem?.captionNote ?? '').toLowerCase().includes(q) ||
          (mem?.tags ?? []).some((t) => t.toLowerCase().includes(q))
        );
      });
    }
    if (sortOrder === 'title') {
      return [...list].sort((a, b) => a.title.localeCompare(b.title));
    }
    if (sortOrder === 'reverse') {
      return [...list].reverse();
    }
    return list;
  }, [activeAlbumId, filter, galleryItems, galleryMemories, galleryOrg.albums, galleryOrg.hiddenIds, likedIds.photo, searchQuery, showHidden, sortOrder]);

  useEffect(() => {
    if (!isFocused || !unlocked || items.length === 0) return;
    const activeIndex = Math.min(Math.max(slideshowIndex, 0), items.length - 1);
    const current = items[activeIndex];
    if (!current) return;
    void loadPrivateImage(current.assetId, mode === 'slideshow' ? 'high' : 'low').catch(() => undefined);
    if (mode !== 'slideshow') return;
    const next = items[(activeIndex + 1) % items.length];
    const prev = items[(activeIndex - 1 + items.length) % items.length];
    if (next) void loadPrivateImage(next.assetId, 'normal').catch(() => undefined);
    if (prev && prev.id !== next?.id) {
      void loadPrivateImage(prev.assetId, 'normal').catch(() => undefined);
    }
  }, [isFocused, items, loadPrivateImage, mode, slideshowIndex, unlocked]);

  const counts = useMemo<Record<GalleryFilter, number>>(
    () => ({
      All: galleryItems.length,
      Portraits: galleryItems.filter((item) => item.category === 'Portraits').length,
      Together: galleryItems.filter((item) => item.category === 'Together').length,
      Keepsakes: galleryItems.filter((item) => item.category === 'Keepsakes').length,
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
    if (typeof lastIndex === 'number') {
      setSlideshowIndex(lastIndex);
    }
    setViewer(null);
  }, []);
  const lastHapticAtRef = useRef(0);
  const setModeRef = useRef(setMode);
  setModeRef.current = setMode;

  const triggerThrottledHaptic = useCallback(() => {
    const now = Date.now();
    if (now - lastHapticAtRef.current < HAPTIC_THROTTLE_MS) return;
    lastHapticAtRef.current = now;
    selectionFeedback();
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

  const handleSaveDrawing = async (data: PaintDocumentData) => {
    const next = await saveGalleryDrawing({
      id: editingDrawing?.id,
      title: editingDrawing?.title,
      data,
    });
    setDrawings(next);
    setEditingDrawing(null);
  };

  const handleDeleteDrawing = (drawing: SavedGalleryDrawing) => {
    Alert.alert('Delete Drawing?', `Remove "${drawing.title}" from your Gallery studio?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void deleteGalleryDrawing(drawing.id).then(setDrawings);
        },
      },
    ]);
  };

  const copy = SECTION_COPY[mode];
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
            paddingTop: barTop + barHeight + (isShortScreen ? 8 : 16),
            paddingBottom: Math.max(insets.bottom, 12) + 124,
            gap: isShortScreen ? 10 : 18,
          },
        ]}
      >
        <View style={[styles.page, { width: pageWidth, gap: isShortScreen ? 10 : 16 }]}>
          <View style={styles.masthead}>
            <View style={styles.mastheadTop}>
              <View style={styles.mastheadBrandRow}>
                <Text style={styles.mastheadStar}>✦</Text>
                <Text style={styles.mastheadBrand}>ANUP × ARYA</Text>
              </View>
              <View style={styles.mastheadCountPill}>
                <View style={styles.mastheadDot} />
                <Text style={styles.mastheadCount}>{galleryItems.length} MOMENTS</Text>
              </View>
            </View>
            <Text style={styles.mastheadTitle}>
              Our story,{isShortScreen ? ' ' : '\n'}
              <Text style={styles.mastheadAccent}>in frames.</Text>
            </Text>
            {!isShortScreen && (
              <View style={styles.mastheadQuoteWrap}>
                <View style={styles.mastheadQuoteAccent} />
                <Text style={styles.mastheadQuote}>
                  “In every little moment, I find my forever with you.”
                </Text>
              </View>
            )}
            <View style={styles.mastheadRule} />
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filters}
            accessibilityLabel="Gallery filters"
          >
            {FILTERS.map((entry) => {
              const selected = !activeAlbumId && entry.value === filter;
              return (
                <Pressable
                  key={entry.value}
                  onPress={() => {
                    selectionFeedback();
                    setActiveAlbumId(null);
                    setSlideshowIndex(0);
                    setFilter(entry.value);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${entry.label}, ${counts[entry.value]} photos`}
                  style={({ pressed }) => [
                    styles.chip,
                    selected && styles.chipSelected,
                    pressed && { opacity: 0.82 },
                  ]}
                >
                  {selected && (
                    <LinearGradient
                      pointerEvents="none"
                      colors={['rgba(255, 150, 202, 0.88)', 'rgba(214, 56, 146, 0.88)']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={[StyleSheet.absoluteFill, { borderRadius: 20 }]}
                    />
                  )}
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]} numberOfLines={1}>
                    {entry.label}
                  </Text>
                  <View style={[styles.chipCountBubble, selected && styles.chipCountBubbleSelected]}>
                    <Text style={[styles.chipCount, selected && styles.chipTextSelected]}>{counts[entry.value]}</Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Clean Unclipped Search & Wrapping Action Row */}
          <View style={styles.toolbarWrap}>
            <View style={styles.searchBox}>
              <AppIcon name="search" size={14} color="#E9BBD4" />
              <TextInput
                value={searchQuery}
                onChangeText={(txt) => {
                  setSlideshowIndex(0);
                  setSearchQuery(txt);
                }}
                placeholder="Search memories by title, caption, or tag…"
                placeholderTextColor="rgba(243,203,223,0.52)"
                style={styles.searchInput}
                accessibilityLabel="Search gallery memories"
              />
              {searchQuery.length > 0 ? (
                <Pressable onPress={() => setSearchQuery('')} accessibilityLabel="Clear gallery search">
                  <AppIcon name="x" size={14} color="#E9BBD4" />
                </Pressable>
              ) : null}
            </View>

            <View style={styles.actionChipRow}>
              <Pressable
                onPress={() => {
                  selectionFeedback();
                  setSlideshowIndex(0);
                  setSortOrder((prev) => (prev === 'default' ? 'title' : prev === 'title' ? 'reverse' : 'default'));
                }}
                style={styles.sortPill}
                accessibilityRole="button"
                accessibilityLabel={`Sort gallery, currently ${sortOrder}`}
              >
                <AppIcon name="list" size={12.5} color="#FFE4F1" />
                <Text style={styles.sortPillText} numberOfLines={1}>
                  {sortOrder === 'default' ? 'Order: Classic' : sortOrder === 'title' ? 'Order: A–Z' : 'Order: Newest'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  selectionFeedback();
                  if (selectMode) {
                    setSelectMode(false);
                    setSelectedIds([]);
                  } else {
                    setSelectMode(true);
                  }
                }}
                style={[styles.sortPill, selectMode && styles.sortPillActive]}
                accessibilityRole="button"
                accessibilityLabel={selectMode ? 'Exit multi-select' : 'Select multiple photos'}
              >
                <AppIcon name="check-circle" size={12.5} color={selectMode ? '#1A0420' : '#FFE4F1'} />
                <Text style={[styles.sortPillText, selectMode && { color: '#1A0420' }]} numberOfLines={1}>
                  {selectMode ? 'Done Selecting' : 'Select'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  selectionFeedback();
                  setEditingDrawing(null);
                  setPaintOpen(true);
                }}
                style={[styles.sortPill, styles.paintActionPill]}
                accessibilityRole="button"
                accessibilityLabel="Open Gallery Paint Studio"
              >
                <AppIcon name="feather" size={12.5} color="#1E092C" />
                <Text style={[styles.sortPillText, { color: '#1E092C' }]} numberOfLines={1}>
                  Paint Studio{drawings.length > 0 ? ` (${drawings.length})` : ''}
                </Text>
              </Pressable>

              {activeItem ? (
                <Pressable
                  onPress={() => openMemoryEditor(activeItem)}
                  style={styles.sortPill}
                  accessibilityRole="button"
                  accessibilityLabel="Edit note for active photo"
                >
                  <AppIcon name="book-open" size={12.5} color="#F5D28A" />
                  <Text style={[styles.sortPillText, { color: '#F5D28A' }]} numberOfLines={1}>
                    Memory Note
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          {selectMode ? (
            <View style={{ gap: 8 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 16 }}>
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
                      style={[
                        styles.sortPill,
                        picked && { backgroundColor: 'rgba(244,114,182,0.34)', borderColor: '#F472B6' },
                      ]}
                    >
                      <Text style={styles.sortPillText} numberOfLines={1}>
                        {picked ? '♥ ' : ''}{it.title}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              {selectedIds.length > 0 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  <Pressable
                    onPress={() => {
                      selectionFeedback();
                      selectedIds.forEach((id) => {
                        if (!isLiked('photo', id)) toggleLike('photo', id);
                      });
                      setSelectedIds([]);
                      setSelectMode(false);
                    }}
                    style={[styles.sortPill, { backgroundColor: '#EC4899', borderColor: '#F9A8D4' }]}
                  >
                    <Text style={[styles.sortPillText, { color: '#FFFFFF' }]}>
                      Love ({selectedIds.length})
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setAlbumModalOpen(true)}
                    style={styles.sortPill}
                  >
                    <Text style={styles.sortPillText}>+ Add to Album</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      selectionFeedback();
                      persistGalleryOrg(
                        showHidden
                          ? restoreHiddenPhotos(galleryOrg, selectedIds)
                          : hidePhotos(galleryOrg, selectedIds),
                      );
                      setSelectedIds([]);
                      setSelectMode(false);
                    }}
                    style={styles.sortPill}
                  >
                    <Text style={styles.sortPillText}>
                      {showHidden ? `Restore (${selectedIds.length})` : `Hide (${selectedIds.length})`}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                <TextInput
                  value={newAlbumName}
                  onChangeText={setNewAlbumName}
                  placeholder="New album name…"
                  placeholderTextColor="rgba(243,203,223,0.52)"
                  style={[styles.searchBox, { paddingVertical: 7, color: '#FFFFFF', fontSize: 12 }]}
                />
                <Pressable
                  onPress={() => {
                    if (!newAlbumName.trim()) return;
                    persistGalleryOrg(createAlbum(galleryOrg, newAlbumName, selectedIds));
                    setNewAlbumName('');
                  }}
                  style={styles.sortPill}
                >
                  <Text style={styles.sortPillText}>+ Create Album</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {galleryOrg.albums.length > 0 || galleryOrg.hiddenIds.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 16 }}>
              {galleryOrg.albums.map((alb) => {
                const active = activeAlbumId === alb.id;
                return (
                  <View key={alb.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Pressable
                      onPress={() => setActiveAlbumId(active ? null : alb.id)}
                      style={[styles.sortPill, active && { backgroundColor: '#F472B6', borderColor: '#FBCFE8' }]}
                    >
                      <Text style={[styles.sortPillText, active && { color: '#1A0420' }]}>
                        {alb.name} ({alb.photoIds.length})
                      </Text>
                    </Pressable>
                    {selectMode ? (
                      <Pressable
                        onPress={() => {
                          persistGalleryOrg(deleteAlbum(galleryOrg, alb.id));
                          if (active) setActiveAlbumId(null);
                        }}
                      >
                        <AppIcon name="x" size={14} color="#FCA5A5" />
                      </Pressable>
                    ) : null}
                  </View>
                );
              })}
              {galleryOrg.hiddenIds.length > 0 ? (
                <Pressable
                  onPress={() => setShowHidden((v) => !v)}
                  style={[styles.sortPill, showHidden && { backgroundColor: '#F59E0B', borderColor: '#FDE68A' }]}
                >
                  <Text style={[styles.sortPillText, showHidden && { color: '#1A0420' }]}>
                    {showHidden ? 'Showing Hidden' : `Hidden (${galleryOrg.hiddenIds.length})`}
                  </Text>
                </Pressable>
              ) : null}
            </ScrollView>
          ) : null}

          {mode !== 'slideshow' && <SectionSoundtrackBar section="gallery" />}

          <SectionHeading
            eyebrow={copy.eyebrow}
            title={copy.title}
            accent={copy.accent}
            note={isShortScreen ? undefined : copy.note}
          />
        </View>

        {items.length === 0 ? (
          <View style={[styles.page, { width: pageWidth }]}>
            <GlassView radius={26} intensity={40} style={styles.empty}>
              <AppIcon name="heart" size={28} color="#FF8AB8" />
              <Text style={styles.emptyTitle}>Your keepsakes start here</Text>
              <Text style={styles.emptyCopy}>Tap the heart on any photo and it will wait for you in Loved.</Text>
              <Pressable
                onPress={() => {
                  setActiveAlbumId(null);
                  setShowHidden(false);
                  setSearchQuery('');
                  setSlideshowIndex(0);
                  setFilter('All');
                }}
                accessibilityRole="button"
                style={styles.browse}
              >
                <Text style={styles.browseText}>Browse all moments</Text>
              </Pressable>
            </GlassView>
          </View>
        ) : mode === 'prints' ? (
          <View style={{ width: pageWidth }}>
            <Polaroids items={items} width={pageWidth} isLiked={checkLiked} onToggleLike={toggle} onOpen={open} />
          </View>
        ) : (
          <View style={[styles.page, { width: pageWidth, gap: isShortScreen ? 10 : 16 }]}>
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

        {/* Real Paint Studio & Drawings Showcase inside Gallery */}
        <View style={[styles.page, { width: pageWidth }]}>
          <GlassView radius={24} intensity={38} style={styles.drawCard}>
            <View style={styles.drawHeader}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.drawEyebrow}>DRAWING STUDIO · FREEHAND PAINT</Text>
                <Text style={styles.drawTitle}>Canvas &amp; Sketches</Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  selectionFeedback();
                  setEditingDrawing(null);
                  setPaintOpen(true);
                }}
                style={styles.drawNewBtn}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={['#F472B6', '#C92A82']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.drawNewGrad}
                >
                  <AppIcon name="feather" size={14} color="#FFFFFF" />
                  <Text style={styles.drawNewTxt}>Paint Now</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>

            {drawings.length === 0 ? (
              <Text style={styles.drawEmptyTxt}>
                Draw freely with smooth brushes, Neon glow, Spray paint, Hearts, Circles &amp; Paper colors.
              </Text>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.drawRail}>
                {drawings.map((drw) => (
                  <View key={drw.id} style={styles.drawThumbWrap}>
                    <TouchableOpacity
                      onPress={() => {
                        setEditingDrawing(drw);
                        setPaintOpen(true);
                      }}
                      activeOpacity={0.88}
                      style={styles.drawThumbCanvas}
                    >
                      <PaintCanvasRenderer data={drw.data} patternIdSuffix={drw.id} />
                    </TouchableOpacity>
                    <View style={styles.drawThumbFooter}>
                      <Text numberOfLines={1} style={styles.drawThumbTitle}>{drw.title}</Text>
                      <TouchableOpacity onPress={() => handleDeleteDrawing(drw)} hitSlop={8}>
                        <AppIcon name="x" size={14} color="#FCA5A5" />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </ScrollView>
            )}
          </GlassView>
        </View>

        <View style={[styles.page, { width: pageWidth }]}>
          <EmotionalLines width={contentWidth} mode={mode} />
        </View>

        <View style={[styles.page, styles.closing, { width: pageWidth }]}>
          <View style={styles.closingDivider}>
            <View style={styles.closingLine} />
            <AppIcon name="heart-filled" size={13} color="#F5D28A" />
            <View style={styles.closingLine} />
          </View>
          <Text style={styles.closingQuote}>Every picture is a little piece of forever.</Text>
          <Text style={styles.closingSignature}>WITH ALL MY LOVE, ANUP</Text>
        </View>
      </ScrollView>

      <LinearGradient
        pointerEvents="none"
        colors={['rgba(18,4,30,0.92)', 'rgba(18,4,30,0.6)', 'rgba(18,4,30,0)']}
        locations={[0, 0.55, 1]}
        style={[styles.topScrim, { height: barTop + barHeight + 28 }]}
      />

      {/* Restored Floating Capsule Mode Bar (Image 3 style) */}
      <View style={[styles.floatingBar, { top: barTop }]} pointerEvents="box-none">
        <View style={[styles.modeBarShell, { width: barWidth, height: barHeight }]}>
          <GlassView
            radius={30}
            intensity={50}
            floating
            tintColor="rgba(24, 6, 40, 0.78)"
            style={StyleSheet.absoluteFill}
          />
          <View collapsable={false} style={styles.modeTrack}>
            <Animated.View
              pointerEvents="none"
              collapsable={false}
              style={[
                styles.activeModePill,
                { width: segmentWidth, height: barHeight - MODE_GUTTER * 2 },
                activePillStyle,
              ]}
            >
              <LinearGradient
                colors={['#F472B6', '#C92A82']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
            {MODES.map((entry) => {
              const selected = entry.value === mode;
              const iconColor = selected ? '#FFFFFF' : '#F3CBDF';
              return (
                <Pressable
                  key={entry.value}
                  collapsable={false}
                  onPress={() => {
                    if (!selected) {
                      triggerThrottledHaptic();
                      setModeRef.current(entry.value);
                    }
                  }}
                  android_disableSound
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${entry.label} view`}
                  style={[styles.modeButton, { width: segmentWidth }]}
                >
                  <View collapsable={false} style={styles.modeButtonContent}>
                    <AppIcon name={entry.icon} size={16} color={iconColor} />
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.modeLabel,
                        selected ? styles.modeLabelSelected : styles.modeLabelUnselected,
                      ]}
                    >
                      {entry.label}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      {/* Album Assignment Modal */}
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
              <Text style={styles.modalPrimaryTxt}>Create &amp; Add</Text>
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

      {/* Interactive Memory Note Modal */}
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

      {paintOpen && (
        <RealPaintStudioModal
          visible={paintOpen}
          title={editingDrawing ? `Edit · ${editingDrawing.title}` : 'Gallery Paint Studio'}
          saveLabel={editingDrawing ? 'Update Painting' : 'Save to Gallery'}
          initialData={editingDrawing?.data}
          onClose={() => {
            setPaintOpen(false);
            setEditingDrawing(null);
          }}
          onSave={handleSaveDrawing}
        />
      )}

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

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scrollContent: {
    alignItems: 'center',
    gap: 18,
  },
  page: {
    paddingHorizontal: PAGE_PADDING,
    gap: 16,
  },
  masthead: {
    paddingHorizontal: 2,
    paddingTop: 2,
    gap: 8,
  },
  mastheadTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  mastheadBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  mastheadStar: {
    color: '#F5D28A',
    fontSize: 9.5,
  },
  mastheadBrand: {
    color: '#F5D28A',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 2.6,
  },
  mastheadCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: 'rgba(245, 210, 138, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.28)',
  },
  mastheadDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#F5D28A',
  },
  mastheadCount: {
    color: '#FFF2E0',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.5,
    fontVariant: ['tabular-nums'],
  },
  mastheadTitle: {
    color: '#FFF8F2',
    fontSize: 38,
    lineHeight: 44,
    fontWeight: '700',
    fontFamily: SERIF,
    letterSpacing: -0.4,
  },
  mastheadAccent: {
    color: '#FF9AC8',
    fontStyle: 'italic',
  },
  mastheadQuoteWrap: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
    marginTop: 2,
  },
  mastheadQuoteAccent: {
    width: 2,
    borderRadius: 2,
    backgroundColor: 'rgba(245, 210, 138, 0.56)',
  },
  mastheadQuote: {
    flex: 1,
    color: 'rgba(255, 236, 245, 0.78)',
    fontSize: 13.5,
    lineHeight: 20,
    fontStyle: 'italic',
    maxWidth: 340,
  },
  mastheadRule: {
    height: 1,
    backgroundColor: 'rgba(245, 210, 138, 0.16)',
    marginTop: 6,
  },
  filters: {
    gap: 8,
    paddingVertical: 2,
    paddingLeft: 1,
    paddingRight: 20,
  },
  chip: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingLeft: 14,
    paddingRight: 9,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 210, 234, 0.18)',
    backgroundColor: 'rgba(255, 255, 255, 0.045)',
    overflow: 'hidden',
  },
  chipSelected: {
    borderColor: 'rgba(255, 210, 238, 0.55)',
  },
  chipText: {
    color: '#FFD9E8',
    fontSize: 12,
    fontWeight: '700',
  },
  chipCountBubble: {
    minWidth: 22,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  chipCountBubbleSelected: {
    backgroundColor: 'rgba(28, 6, 40, 0.32)',
  },
  chipCount: {
    color: 'rgba(255,217,232,0.72)',
    fontSize: 10.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  chipTextSelected: {
    color: '#FFFFFF',
  },
  toolbarWrap: {
    gap: 8,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 13,
    paddingVertical: Platform.OS === 'ios' ? 10 : 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,206,232,0.22)',
  },
  searchInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 12.5,
    paddingVertical: 0,
  },
  actionChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sortPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(255,150,202,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,206,232,0.32)',
  },
  sortPillActive: {
    backgroundColor: '#F472B6',
    borderColor: '#FBCFE8',
  },
  paintActionPill: {
    backgroundColor: '#F5D28A',
    borderColor: '#FEF3C7',
  },
  sortPillText: {
    color: '#FFE4F1',
    fontSize: 11.5,
    fontWeight: '800',
  },
  drawCard: {
    padding: 16,
    gap: 12,
  },
  drawHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  drawEyebrow: {
    color: '#F5D28A',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  drawTitle: {
    color: '#FFF8F2',
    fontSize: 19,
    fontWeight: '800',
    fontFamily: SERIF,
  },
  drawNewBtn: {
    borderRadius: 999,
    overflow: 'hidden',
  },
  drawNewGrad: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  drawNewTxt: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  drawEmptyTxt: {
    color: 'rgba(255, 236, 245, 0.72)',
    fontSize: 12.5,
    lineHeight: 18,
  },
  drawRail: {
    gap: 10,
    paddingRight: 8,
  },
  drawThumbWrap: {
    width: 144,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(245,210,138,0.28)',
  },
  drawThumbCanvas: {
    width: 144,
    height: 116,
    overflow: 'hidden',
  },
  drawThumbFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 7,
    backgroundColor: 'rgba(20, 4, 34, 0.85)',
  },
  drawThumbTitle: {
    flex: 1,
    color: '#FFF4FA',
    fontSize: 11.5,
    fontWeight: '700',
  },
  empty: {
    alignItems: 'center',
    padding: 28,
    gap: 10,
  },
  emptyTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
    fontFamily: SERIF,
    textAlign: 'center',
  },
  emptyCopy: {
    color: 'rgba(255,240,247,0.78)',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  browse: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 22,
    backgroundColor: 'rgba(255,236,245,0.95)',
  },
  browseText: {
    color: '#3B0F2A',
    fontSize: 13,
    fontWeight: '800',
  },
  closing: {
    alignItems: 'center',
    gap: 8,
    paddingTop: 12,
    paddingBottom: 6,
  },
  closingDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    width: 160,
    marginBottom: 4,
  },
  closingLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(245, 210, 138, 0.36)',
  },
  closingQuote: {
    color: '#FFF4EA',
    fontSize: 16,
    fontStyle: 'italic',
    fontFamily: SERIF,
    textAlign: 'center',
  },
  closingSignature: {
    color: '#F5D28A',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 2.2,
  },
  topScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  floatingBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 10,
  },
  modeBarShell: {
    position: 'relative',
    borderRadius: 30,
    justifyContent: 'center',
  },
  modeTrack: {
    flex: 1,
    width: '100%',
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    padding: MODE_GUTTER,
  },
  activeModePill: {
    position: 'absolute',
    left: MODE_GUTTER,
    top: MODE_GUTTER,
    borderRadius: 25,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 206, 232, 0.48)',
  },
  modeButton: {
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  modeButtonContent: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  modeLabel: {
    fontSize: 11,
    fontWeight: '800',
    textShadowColor: 'rgba(20,0,30,0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  modeLabelSelected: {
    color: '#FFFFFF',
  },
  modeLabelUnselected: {
    color: '#F3CBDF',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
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
  modalTitle: {
    color: '#FFF7ED',
    fontSize: 17,
    fontWeight: '800',
    fontFamily: SERIF,
  },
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
  shareToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  modalPrimaryBtn: {
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FF2D95',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalPrimaryTxt: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  modalGhostBtn: {
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.09)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  modalCancelBtn: {
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalGhostTxt: {
    color: '#F3D4E7',
    fontSize: 12.5,
    fontWeight: '700',
  },
});
