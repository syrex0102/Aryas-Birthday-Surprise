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
import { useFlowerGifts } from '@/hooks/useFlowerGifts';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import type { GalleryItem } from '@/modules/private-vault/types';
import { usePrivateAccess, usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import {
  filterGalleryFlowerGifts,
  type GalleryBouquetFilter,
} from '@/services/flowers/flowerBouquetStore';
import { summarizeBouquetLabel, type FlowerGiftRecord } from '@/services/flowers/flowerBouquetModel';
import { getFlowerTheme } from '@/services/flowers/flowerCatalog';
import { FlowerThumbSvg } from '@/components/flowers/FlowerSpeciesSvg';
import { BouquetStageCanvas } from '@/components/flowers/BouquetStageCanvas';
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

type GalleryFilter = 'All' | GalleryItem['category'] | 'Loved' | 'Memories' | 'Bouquets';

const MODES: { value: GalleryViewMode; label: string; icon: AppIconName }[] = [
  { value: 'slideshow', label: 'Slideshow', icon: 'play' },
  { value: 'collage', label: 'Collage', icon: 'grid' },
  { value: 'masonry', label: 'Masonry', icon: 'image' },
  { value: 'prints', label: 'Prints', icon: 'star' },
];

const MODE_GUTTER = 5;
const MODE_SETTLE_MS = 160;
const MODE_SETTLE_EASING = Easing.out(Easing.cubic);
const HAPTIC_THROTTLE_MS = 35;

const FILTERS: { value: GalleryFilter; label: string }[] = [
  { value: 'All', label: 'All moments' },
  { value: 'Portraits', label: 'Portraits' },
  { value: 'Together', label: 'Together' },
  { value: 'Keepsakes', label: 'Keepsakes' },
  { value: 'Loved', label: 'Loved' },
  { value: 'Memories', label: 'Notes' },
  { value: 'Bouquets', label: 'Bouquets' },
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
  const {
    myRole: flowerRole,
    gallerySavedGifts,
    deleteSavedBouquet,
  } = useFlowerGifts();
  const [bouquetFilter, setBouquetFilter] = useState<GalleryBouquetFilter>('all');
  const [activeBouquetGift, setActiveBouquetGift] = useState<FlowerGiftRecord | null>(null);
  const [bouquetReplayKey, setBouquetReplayKey] = useState(1);
  const [bouquetPaused, setBouquetPaused] = useState(false);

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

  const isShortScreen = screenHeight < 820;
  const [viewer, setViewer] = useState<{ items: GalleryItem[]; index: number } | null>(null);
  const [slideshowIndex, setSlideshowIndex] = useState(0);

  const pageWidth = Math.min(screenWidth, MAX_CONTENT_WIDTH);
  const contentWidth = pageWidth - PAGE_PADDING * 2;
  const barTop = Math.max(insets.top, Platform.OS === 'android' ? 28 : 0) + (Platform.OS === 'web' ? 16 : 14);
  const barHeight = 62;
  const barWidth = Math.floor(Math.min(contentWidth, 404));
  const [measuredBarWidth, setMeasuredBarWidth] = useState(0);

  const effectiveBarWidth = measuredBarWidth > 0 ? measuredBarWidth : barWidth;
  const initialAvailableWidth = Math.max(0, effectiveBarWidth - MODE_GUTTER * 2);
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
      Bouquets: gallerySavedGifts.length,
    }),
    [galleryItems, galleryMemories, gallerySavedGifts.length, likedIds.photo],
  );

  const filteredSavedBouquets = useMemo(
    () => filterGalleryFlowerGifts(gallerySavedGifts, flowerRole, bouquetFilter),
    [bouquetFilter, flowerRole, gallerySavedGifts],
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

  const copy = SECTION_COPY[mode];
  const activeItem = items[Math.min(Math.max(slideshowIndex, 0), Math.max(0, items.length - 1))];
  const theme = useSanctuaryTheme();
  const isLight = theme.isLight;
  const eyebrowColor = isLight ? theme.goldAccent : '#F5D28A';
  const countPillBg = isLight ? theme.badgeBg : 'rgba(245, 210, 138, 0.08)';
  const countPillBorder = isLight ? theme.badgeBorder : 'rgba(245, 210, 138, 0.28)';
  const countTextColor = isLight ? theme.badgeText : '#FFF2E0';
  const headingPrimaryColor = isLight ? theme.textPrimary : '#FFF8F2';
  const headingAccentColor = isLight ? theme.accentSecondary : '#FF9AC8';
  const quoteColor = isLight ? theme.textSecondary : 'rgba(255, 236, 245, 0.78)';
  const ruleColor = isLight ? theme.divider : 'rgba(245, 210, 138, 0.16)';
  const inactiveChipBg = isLight ? theme.surfaceCard : 'rgba(255, 255, 255, 0.045)';
  const inactiveChipBorder = isLight ? theme.borderSubtle : 'rgba(255, 210, 234, 0.18)';
  const inactiveChipText = isLight ? theme.textPrimary : '#FFD9E8';
  const inactiveCountBg = isLight ? theme.accentSoftBg : 'rgba(255, 255, 255, 0.08)';
  const inactiveCountText = isLight ? theme.accentSecondary : 'rgba(255,217,232,0.72)';
  const actionPillBg = isLight ? theme.surfaceCard : 'rgba(255,150,202,0.14)';
  const actionPillBorder = isLight ? theme.borderStrong : 'rgba(255,206,232,0.32)';
  const actionPillText = isLight ? theme.textPrimary : '#FFE4F1';
  const topScrimColors: readonly [string, string, string] = isLight
    ? [`${theme.bgPage}EB`, `${theme.bgPage}99`, `${theme.bgPage}00`]
    : ['rgba(18,4,30,0.92)', 'rgba(18,4,30,0.6)', 'rgba(18,4,30,0)'];

  return (
    <View style={styles.screen}>
      <StatusBar barStyle={isLight ? 'dark-content' : 'light-content'} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: barTop + barHeight + (isShortScreen ? 12 : 20),
            paddingBottom: Math.max(insets.bottom, 12) + 124,
            gap: isShortScreen ? 10 : 18,
          },
        ]}
      >
        <View style={[styles.page, { width: pageWidth, gap: isShortScreen ? 10 : 16 }]}>
          <View style={styles.masthead}>
            <View style={styles.mastheadTop}>
              <View style={styles.mastheadBrandRow}>
                <Text style={[styles.mastheadStar, { color: eyebrowColor }]}>✦</Text>
                <Text style={[styles.mastheadBrand, { color: eyebrowColor }]}>ANUP × ARYA</Text>
              </View>
              <View
                style={[
                  styles.mastheadCountPill,
                  { backgroundColor: countPillBg, borderColor: countPillBorder },
                ]}
              >
                <View style={[styles.mastheadDot, { backgroundColor: eyebrowColor }]} />
                <Text style={[styles.mastheadCount, { color: countTextColor }]}>
                  {galleryItems.length} MOMENTS
                </Text>
              </View>
            </View>
            <Text style={[styles.mastheadTitle, { color: headingPrimaryColor }]}>
              Our story,{isShortScreen ? ' ' : '\n'}
              <Text style={[styles.mastheadAccent, { color: headingAccentColor }]}>in frames.</Text>
            </Text>
            {!isShortScreen && (
              <View style={styles.mastheadQuoteWrap}>
                <View
                  style={[
                    styles.mastheadQuoteAccent,
                    { backgroundColor: isLight ? theme.accentBorder : 'rgba(245, 210, 138, 0.56)' },
                  ]}
                />
                <Text style={[styles.mastheadQuote, { color: quoteColor }]}>
                  “In every little moment, I find my forever with you.”
                </Text>
              </View>
            )}
            <View style={[styles.mastheadRule, { backgroundColor: ruleColor }]} />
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
                    { backgroundColor: inactiveChipBg, borderColor: inactiveChipBorder },
                    selected && [
                      styles.chipSelected,
                      { borderColor: isLight ? theme.accentBorder : 'rgba(255, 210, 238, 0.55)' },
                    ],
                    pressed && { opacity: 0.82 },
                  ]}
                >
                  {selected && (
                    <LinearGradient
                      pointerEvents="none"
                      colors={
                        isLight
                          ? theme.accentGradient
                          : ['rgba(255, 150, 202, 0.88)', 'rgba(214, 56, 146, 0.88)']
                      }
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={[StyleSheet.absoluteFill, { borderRadius: 20 }]}
                    />
                  )}
                  <Text
                    style={[
                      styles.chipText,
                      { color: inactiveChipText },
                      selected && [styles.chipTextSelected, { color: theme.textOnAccent }],
                    ]}
                    numberOfLines={1}
                  >
                    {entry.label}
                  </Text>
                  <View
                    style={[
                      styles.chipCountBubble,
                      { backgroundColor: inactiveCountBg },
                      selected && [
                        styles.chipCountBubbleSelected,
                        isLight && { backgroundColor: 'rgba(255, 255, 255, 0.24)' },
                      ],
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipCount,
                        { color: inactiveCountText },
                        selected && [styles.chipTextSelected, { color: theme.textOnAccent }],
                      ]}
                    >
                      {counts[entry.value]}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Clean Unclipped Search & Wrapping Action Row */}
          <View style={styles.toolbarWrap}>
            <View
              style={[
                styles.searchBox,
                {
                  backgroundColor: isLight ? theme.surfaceCard : 'rgba(255,255,255,0.08)',
                  borderColor: isLight ? theme.surfaceInputBorder : 'rgba(255,206,232,0.22)',
                },
              ]}
            >
              <AppIcon name="search" size={14} color={isLight ? theme.textMuted : '#E9BBD4'} />
              <TextInput
                value={searchQuery}
                onChangeText={(txt) => {
                  setSlideshowIndex(0);
                  setSearchQuery(txt);
                }}
                placeholder="Search memories by title, caption, or tag…"
                placeholderTextColor={isLight ? theme.textMuted : 'rgba(243,203,223,0.52)'}
                style={[styles.searchInput, { color: isLight ? theme.textPrimary : '#FFFFFF' }]}
                accessibilityLabel="Search gallery memories"
              />
              {searchQuery.length > 0 ? (
                <Pressable onPress={() => setSearchQuery('')} accessibilityLabel="Clear gallery search">
                  <AppIcon name="x" size={14} color={isLight ? theme.textMuted : '#E9BBD4'} />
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
                style={[styles.sortPill, { backgroundColor: actionPillBg, borderColor: actionPillBorder }]}
                accessibilityRole="button"
                accessibilityLabel={`Sort gallery, currently ${sortOrder}`}
              >
                <AppIcon name="list" size={12.5} color={actionPillText} />
                <Text style={[styles.sortPillText, { color: actionPillText }]} numberOfLines={1}>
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
                style={[
                  styles.sortPill,
                  { backgroundColor: actionPillBg, borderColor: actionPillBorder },
                  selectMode && [
                    styles.sortPillActive,
                    isLight && { backgroundColor: theme.accentPrimary, borderColor: theme.accentSecondary },
                  ],
                ]}
                accessibilityRole="button"
                accessibilityLabel={selectMode ? 'Exit multi-select' : 'Select multiple photos'}
              >
                <AppIcon
                  name="check-circle"
                  size={12.5}
                  color={selectMode ? (isLight ? theme.textOnAccent : '#1A0420') : actionPillText}
                />
                <Text
                  style={[
                    styles.sortPillText,
                    { color: selectMode ? (isLight ? theme.textOnAccent : '#1A0420') : actionPillText },
                  ]}
                  numberOfLines={1}
                >
                  {selectMode ? 'Done Selecting' : 'Select'}
                </Text>
              </Pressable>

              {activeItem ? (
                <Pressable
                  onPress={() => openMemoryEditor(activeItem)}
                  style={[
                    styles.sortPill,
                    {
                      backgroundColor: isLight ? theme.badgeBg : actionPillBg,
                      borderColor: isLight ? theme.badgeBorder : actionPillBorder,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Edit note for active photo"
                >
                  <AppIcon name="book-open" size={12.5} color={eyebrowColor} />
                  <Text style={[styles.sortPillText, { color: eyebrowColor }]} numberOfLines={1}>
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
                        { backgroundColor: actionPillBg, borderColor: actionPillBorder },
                        picked && {
                          backgroundColor: isLight ? theme.accentSoftBg : 'rgba(244,114,182,0.34)',
                          borderColor: isLight ? theme.accentPrimary : '#F472B6',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.sortPillText,
                          { color: picked && isLight ? theme.accentSecondary : actionPillText },
                        ]}
                        numberOfLines={1}
                      >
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
                    style={[styles.sortPill, { backgroundColor: theme.accentPrimary, borderColor: theme.accentBorder }]}
                  >
                    <Text style={[styles.sortPillText, { color: theme.textOnAccent }]}>
                      Love ({selectedIds.length})
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setAlbumModalOpen(true)}
                    style={[styles.sortPill, { backgroundColor: actionPillBg, borderColor: actionPillBorder }]}
                  >
                    <Text style={[styles.sortPillText, { color: actionPillText }]}>+ Add to Album</Text>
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
                    style={[styles.sortPill, { backgroundColor: actionPillBg, borderColor: actionPillBorder }]}
                  >
                    <Text style={[styles.sortPillText, { color: actionPillText }]}>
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
                  placeholderTextColor={isLight ? theme.textMuted : 'rgba(243,203,223,0.52)'}
                  style={[
                    styles.searchBox,
                    {
                      paddingVertical: 7,
                      color: isLight ? theme.textPrimary : '#FFFFFF',
                      fontSize: 12,
                      backgroundColor: isLight ? theme.surfaceCard : 'rgba(255,255,255,0.08)',
                      borderColor: isLight ? theme.surfaceInputBorder : 'rgba(255,206,232,0.22)',
                    },
                  ]}
                />
                <Pressable
                  onPress={() => {
                    if (!newAlbumName.trim()) return;
                    persistGalleryOrg(createAlbum(galleryOrg, newAlbumName, selectedIds));
                    setNewAlbumName('');
                  }}
                  style={[styles.sortPill, { backgroundColor: actionPillBg, borderColor: actionPillBorder }]}
                >
                  <Text style={[styles.sortPillText, { color: actionPillText }]}>+ Create Album</Text>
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
                      style={[
                        styles.sortPill,
                        { backgroundColor: actionPillBg, borderColor: actionPillBorder },
                        active && {
                          backgroundColor: isLight ? theme.accentPrimary : '#F472B6',
                          borderColor: isLight ? theme.accentSecondary : '#FBCFE8',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.sortPillText,
                          { color: active ? (isLight ? theme.textOnAccent : '#1A0420') : actionPillText },
                        ]}
                      >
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
                        <AppIcon name="x" size={14} color={isLight ? theme.dangerText : '#FCA5A5'} />
                      </Pressable>
                    ) : null}
                  </View>
                );
              })}
              {galleryOrg.hiddenIds.length > 0 ? (
                <Pressable
                  onPress={() => setShowHidden((v) => !v)}
                  style={[
                    styles.sortPill,
                    { backgroundColor: actionPillBg, borderColor: actionPillBorder },
                    showHidden && { backgroundColor: '#F59E0B', borderColor: '#FDE68A' },
                  ]}
                >
                  <Text
                    style={[
                      styles.sortPillText,
                      { color: showHidden ? '#1A0420' : actionPillText },
                    ]}
                  >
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

        {filter === 'Bouquets' ? (
          <View style={[styles.page, { width: pageWidth, gap: 12 }]}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(
                [
                  { id: 'all', label: 'All Saved' },
                  { id: 'created', label: 'Created' },
                  { id: 'received', label: 'Received' },
                ] as const
              ).map((bf) => {
                const selected = bouquetFilter === bf.id;
                return (
                  <Pressable
                    key={bf.id}
                    onPress={() => setBouquetFilter(bf.id)}
                    style={[
                      styles.sortPill,
                      { backgroundColor: actionPillBg, borderColor: actionPillBorder },
                      selected && {
                        backgroundColor: isLight ? theme.accentPrimary : '#F472B6',
                        borderColor: isLight ? theme.accentSecondary : '#FBCFE8',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.sortPillText,
                        { color: selected ? (isLight ? theme.textOnAccent : '#1A0420') : actionPillText },
                      ]}
                    >
                      {bf.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {filteredSavedBouquets.length === 0 ? (
              <GlassView radius={26} intensity={40} style={styles.empty}>
                <AppIcon name="gift" size={28} color={theme.accentPrimary} />
                <Text style={[styles.emptyTitle, { color: headingPrimaryColor }]}>
                  No saved flower bouquets yet
                </Text>
                <Text style={[styles.emptyCopy, { color: quoteColor }]}>
                  Create or receive a bouquet in Flower Studio and tap Save to Gallery to replay it here anytime.
                </Text>
              </GlassView>
            ) : (
              filteredSavedBouquets.map((gift) => {
                const gTheme = getFlowerTheme(gift.bouquet.themeId);
                const isCreatedByMe = gift.senderRole === flowerRole;
                return (
                  <GlassView key={gift.id} radius={22} intensity={38} style={{ padding: 14, gap: 10 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <LinearGradient
                        colors={gTheme.gradientColors}
                        style={{
                          width: 58,
                          height: 58,
                          borderRadius: 16,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <FlowerThumbSvg
                          speciesId={gift.bouquet.flowers[0]?.speciesId ?? 'chafa'}
                          colorId={gift.bouquet.flowers[0]?.colorId ?? 'white-gold'}
                          size={44}
                          uidPrefix={`gal-${gift.id}`}
                        />
                      </LinearGradient>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={[styles.emptyTitle, { fontSize: 15, textAlign: 'left', color: headingPrimaryColor }]}>
                          {summarizeBouquetLabel(gift.bouquet)}
                        </Text>
                        <Text style={[styles.emptyCopy, { textAlign: 'left', color: quoteColor }]} numberOfLines={2}>
                          {gift.bouquet.message.message || 'Saved blooming bouquet gift'}
                        </Text>
                        <Text style={{ fontSize: 11.5, fontWeight: '700', color: eyebrowColor }}>
                          {isCreatedByMe ? 'Created' : 'Received'} · {new Date(gift.createdAtIso).toLocaleDateString()}
                        </Text>
                      </View>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <TouchableOpacity
                        onPress={() => {
                          setActiveBouquetGift(gift);
                          setBouquetReplayKey((k) => k + 1);
                          setBouquetPaused(false);
                        }}
                        style={[styles.modalPrimaryBtn, { flex: 1, backgroundColor: theme.accentPrimary }]}
                      >
                        <Text style={[styles.modalPrimaryTxt, { color: theme.textOnAccent }]}>
                          Watch Bloom
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => {
                          Alert.alert(
                            'Remove Saved Bouquet?',
                            'Remove this flower bouquet from your Gallery keepsakes?',
                            [
                              { text: 'Cancel', style: 'cancel' },
                              {
                                text: 'Delete',
                                style: 'destructive',
                                onPress: () => void deleteSavedBouquet(gift.id),
                              },
                            ],
                          );
                        }}
                        style={[styles.modalGhostBtn, { backgroundColor: theme.surfaceCard }]}
                      >
                        <AppIcon name="trash-2" size={16} color={isLight ? theme.dangerText : '#FCA5A5'} />
                      </TouchableOpacity>
                    </View>
                  </GlassView>
                );
              })
            )}
          </View>
        ) : items.length === 0 ? (
          <View style={[styles.page, { width: pageWidth }]}>
            <GlassView radius={26} intensity={40} style={styles.empty}>
              <AppIcon name="heart" size={28} color={theme.accentPrimary} />
              <Text style={[styles.emptyTitle, { color: headingPrimaryColor }]}>Your keepsakes start here</Text>
              <Text style={[styles.emptyCopy, { color: quoteColor }]}>
                Tap the heart on any photo and it will wait for you in Loved.
              </Text>
              <Pressable
                onPress={() => {
                  setActiveAlbumId(null);
                  setShowHidden(false);
                  setSearchQuery('');
                  setSlideshowIndex(0);
                  setFilter('All');
                }}
                accessibilityRole="button"
                style={[
                  styles.browse,
                  isLight && { backgroundColor: theme.accentPrimary },
                ]}
              >
                <Text style={[styles.browseText, isLight && { color: theme.textOnAccent }]}>
                  Browse all moments
                </Text>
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

        <View style={[styles.page, { width: pageWidth }]}>
          <EmotionalLines width={contentWidth} mode={mode} />
        </View>

        <View style={[styles.page, styles.closing, { width: pageWidth }]}>
          <View style={styles.closingDivider}>
            <View style={[styles.closingLine, { backgroundColor: ruleColor }]} />
            <AppIcon name="heart-filled" size={13} color={eyebrowColor} />
            <View style={[styles.closingLine, { backgroundColor: ruleColor }]} />
          </View>
          <Text style={[styles.closingQuote, { color: isLight ? theme.textPrimary : '#FFF4EA' }]}>
            Every picture is a little piece of forever.
          </Text>
          <Text style={[styles.closingSignature, { color: eyebrowColor }]}>
            WITH ALL MY LOVE, ANUP
          </Text>
        </View>
      </ScrollView>

      <LinearGradient
        pointerEvents="none"
        colors={topScrimColors}
        locations={[0, 0.55, 1]}
        style={[styles.topScrim, { height: barTop + barHeight + 24 }]}
      />

      {/* Restored Floating Capsule Mode Bar */}
      <View style={[styles.floatingBar, { top: barTop, paddingHorizontal: PAGE_PADDING }]} pointerEvents="box-none">
        <View
          style={[
            styles.modeBarShadowWrap,
            {
              width: barWidth,
              height: barHeight,
              shadowColor: isLight ? '#5B3863' : '#FF5AA8',
            },
          ]}
        >
          <View
            onLayout={(event) => {
              const nextW = Math.round(event.nativeEvent.layout.width);
              if (nextW > 0) {
                setMeasuredBarWidth((prev) => (Math.abs(prev - nextW) < 2 ? prev : nextW));
              }
            }}
            style={[styles.modeBarShell, { width: barWidth, height: barHeight }]}
          >
            <GlassView
              radius={31}
              intensity={50}
              floating
              tintColor={isLight ? theme.surfaceNav : 'rgba(24, 6, 40, 0.86)'}
              style={StyleSheet.absoluteFill}
            />
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                styles.modeBarBorderOverlay,
                { borderColor: isLight ? theme.surfaceNavBorder : 'rgba(255, 206, 232, 0.28)' },
              ]}
            />
            <View collapsable={false} style={styles.modeTrack}>
              <Animated.View
                pointerEvents="none"
                collapsable={false}
                style={[
                  styles.activeModePill,
                  { width: segmentWidth, height: barHeight - MODE_GUTTER * 2 },
                  isLight && { borderColor: theme.accentBorder },
                  activePillStyle,
                ]}
              >
                <LinearGradient
                  colors={isLight ? theme.accentGradient : ['#F472B6', '#C92A82']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>
              {MODES.map((entry) => {
                const selected = entry.value === mode;
                const iconColor = selected
                  ? theme.textOnAccent
                  : isLight
                    ? theme.textPrimary
                    : '#F3CBDF';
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
                    style={({ pressed }) => [
                      styles.modeButton,
                      { width: segmentWidth },
                      pressed && !selected && styles.modeButtonPressed,
                    ]}
                  >
                    <View collapsable={false} style={styles.modeButtonContent}>
                      <AppIcon name={entry.icon} size={16} color={iconColor} />
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.modeLabel,
                          isLight && { textShadowRadius: 0 },
                          selected
                            ? [styles.modeLabelSelected, { color: theme.textOnAccent }]
                            : [styles.modeLabelUnselected, { color: isLight ? theme.textPrimary : '#F3CBDF' }],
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
      </View>

      {/* Album Assignment Modal */}
      <Modal visible={albumModalOpen} transparent animationType="fade" onRequestClose={() => setAlbumModalOpen(false)}>
        <View style={[styles.modalBackdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.surfaceModalSheet,
                borderColor: isLight ? theme.borderStrong : '#F5D28A',
              },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Add {selectedIds.length} to Album
            </Text>
            <TextInput
              value={newAlbumName}
              onChangeText={setNewAlbumName}
              placeholder="New album name…"
              placeholderTextColor={isLight ? theme.textMuted : 'rgba(255,255,255,0.45)'}
              style={[
                styles.modalInput,
                {
                  backgroundColor: theme.surfaceInput,
                  borderColor: theme.surfaceInputBorder,
                  color: theme.textPrimary,
                },
              ]}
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
              style={[styles.modalPrimaryBtn, { backgroundColor: theme.accentPrimary }]}
            >
              <Text style={[styles.modalPrimaryTxt, { color: theme.textOnAccent }]}>Create &amp; Add</Text>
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
                style={[styles.modalGhostBtn, { backgroundColor: theme.surfaceCard }]}
              >
                <Text style={[styles.modalGhostTxt, { color: theme.textPrimary }]}>
                  Add to &quot;{alb.name}&quot; ({alb.photoIds.length})
                </Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity onPress={() => setAlbumModalOpen(false)} style={styles.modalCancelBtn}>
              <Text style={[styles.modalGhostTxt, { color: theme.textSecondary }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Interactive Memory Note Modal */}
      <Modal visible={Boolean(memoryModalPhoto)} transparent animationType="fade" onRequestClose={() => setMemoryModalPhoto(null)}>
        <View style={[styles.modalBackdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.surfaceModalSheet,
                borderColor: isLight ? theme.borderStrong : '#F5D28A',
              },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Memory Note · {memoryModalPhoto?.title}
            </Text>
            <TextInput
              value={memNote}
              onChangeText={setMemNote}
              placeholder="Write what happened in this moment…"
              placeholderTextColor={isLight ? theme.textMuted : 'rgba(255,255,255,0.45)'}
              multiline
              style={[
                styles.modalInput,
                {
                  height: 84,
                  textAlignVertical: 'top',
                  paddingTop: 10,
                  backgroundColor: theme.surfaceInput,
                  borderColor: theme.surfaceInputBorder,
                  color: theme.textPrimary,
                },
              ]}
            />
            <TextInput
              value={memDate}
              onChangeText={setMemDate}
              placeholder="Date YYYY-MM-DD"
              placeholderTextColor={isLight ? theme.textMuted : 'rgba(255,255,255,0.45)'}
              style={[
                styles.modalInput,
                {
                  backgroundColor: theme.surfaceInput,
                  borderColor: theme.surfaceInputBorder,
                  color: theme.textPrimary,
                },
              ]}
            />
            <TextInput
              value={memTags}
              onChangeText={setMemTags}
              placeholder="Tags (comma-separated, e.g. dinner, rain)"
              placeholderTextColor={isLight ? theme.textMuted : 'rgba(255,255,255,0.45)'}
              style={[
                styles.modalInput,
                {
                  backgroundColor: theme.surfaceInput,
                  borderColor: theme.surfaceInputBorder,
                  color: theme.textPrimary,
                },
              ]}
            />
            <View style={styles.shareToggleRow}>
              <Text style={[styles.modalGhostTxt, { color: theme.textPrimary }]}>
                Include in Shared Journey Timeline
              </Text>
              <Switch value={memShare} onValueChange={setMemShare} />
            </View>
            <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
              <TouchableOpacity
                onPress={() => setMemoryModalPhoto(null)}
                style={[styles.modalGhostBtn, { flex: 1, backgroundColor: theme.surfaceCard }]}
              >
                <Text style={[styles.modalGhostTxt, { color: theme.textPrimary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void handleSaveMemoryModal()}
                style={[styles.modalPrimaryBtn, { flex: 1, backgroundColor: theme.accentPrimary }]}
              >
                <Text style={[styles.modalPrimaryTxt, { color: theme.textOnAccent }]}>Save Note</Text>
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

      {/* Saved Flower Bouquet Replay Theater Modal inside existing Gallery */}
      <Modal
        visible={Boolean(activeBouquetGift)}
        animationType="fade"
        transparent={false}
        onRequestClose={() => setActiveBouquetGift(null)}
      >
        {activeBouquetGift && (
          <View
            style={{
              flex: 1,
              backgroundColor: getFlowerTheme(activeBouquetGift.bouquet.themeId).gradientColors[0],
            }}
          >
            <ScrollView
              contentContainerStyle={{
                paddingTop: insets.top + 12,
                paddingBottom: insets.bottom + 24,
                paddingHorizontal: 14,
                gap: 14,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <TouchableOpacity
                  onPress={() => setActiveBouquetGift(null)}
                  style={[styles.modalGhostBtn, { borderRadius: 20 }]}
                >
                  <AppIcon name="x" size={18} color="#FFFFFF" />
                </TouchableOpacity>
                <Text style={{ color: '#FFFFFF', fontSize: 17, fontFamily: SERIF, fontWeight: '700' }}>
                  Saved Bouquet Keepsake
                </Text>
                <TouchableOpacity
                  onPress={() => {
                    setBouquetPaused(false);
                    setBouquetReplayKey((k) => k + 1);
                  }}
                  style={[styles.modalGhostBtn, { borderRadius: 20 }]}
                >
                  <AppIcon name="refresh-cw" size={16} color="#FFFFFF" />
                </TouchableOpacity>
              </View>

              <BouquetStageCanvas
                bouquet={activeBouquetGift.bouquet}
                stageWidth={Math.min(400, Math.max(280, screenWidth - 28))}
                stageHeight={372}
                replayKey={bouquetReplayKey}
                paused={bouquetPaused}
                reducedMotionOverride={reduceMotion}
                showMessageCard
              />

              <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 12 }}>
                <TouchableOpacity
                  onPress={() => setBouquetPaused((p) => !p)}
                  style={[styles.modalGhostBtn, { paddingHorizontal: 18 }]}
                >
                  <Text style={styles.modalPrimaryTxt}>
                    {bouquetPaused ? 'Resume Bloom' : 'Pause'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    setBouquetPaused(false);
                    setBouquetReplayKey((k) => k + 1);
                  }}
                  style={[styles.modalPrimaryBtn, { paddingHorizontal: 22 }]}
                >
                  <Text style={styles.modalPrimaryTxt}>Replay Bloom</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        )}
      </Modal>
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
  sortPillText: {
    color: '#FFE4F1',
    fontSize: 11.5,
    fontWeight: '800',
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
  modeBarShadowWrap: {
    borderRadius: 999,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 8,
  },
  modeBarShell: {
    position: 'relative',
    borderRadius: 999,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  modeBarBorderOverlay: {
    borderRadius: 999,
    borderWidth: 1,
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
    borderRadius: 999,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 224, 240, 0.54)',
  },
  modeButton: {
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  modeButtonPressed: {
    opacity: 0.84,
    transform: [{ scale: 0.96 }],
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
