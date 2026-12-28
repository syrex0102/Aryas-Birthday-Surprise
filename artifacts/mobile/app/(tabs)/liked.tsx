import TabScene, { useScreenFocused } from '@/components/TabScene';
import SectionSoundtrackBar from '@/components/audio/SectionSoundtrackBar';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import GlassGradient from '@/components/GlassGradient';
import AppIcon from '@/components/AppIcon';
import * as Haptics from 'expo-haptics';
import { useLikes } from '@/context/LikesContext';
import BookmarkButton from '@/components/BookmarkButton';
import LikeButton from '@/components/LikeButton';
import DraggableScrollBar, { DraggableScrollBarHandle } from '@/components/DraggableScrollBar';
import PillSegmentedTabs, { SECTION_TAB_PALETTES } from '@/components/ui/PillSegmentedTabs';
import { getShayariSignature } from '@/services/letters/shayariSignatures';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import type { GalleryItem, LoveLetter, Shayari } from '@/modules/private-vault/types';
import { usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import PrivateVaultImage from '@/modules/private-vault/PrivateVaultImage';
import LetterReaderModal from '@/components/LetterReaderModal';
import Viewer from '@/components/gallery/Viewer';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';

const CATEGORY_COLORS: Record<string, [string, string]> = {
  Mohabbat: ['rgba(255,20,147,0.25)', 'rgba(255,20,147,0.08)'],
  Ishq: ['rgba(220,20,60,0.25)', 'rgba(220,20,60,0.08)'],
  Husn: ['rgba(255,165,0,0.25)', 'rgba(255,165,0,0.08)'],
  Pyaar: ['rgba(255,105,180,0.25)', 'rgba(255,105,180,0.08)'],
  Yaad: ['rgba(147,112,219,0.25)', 'rgba(147,112,219,0.08)'],
  Ehsaas: ['rgba(64,224,208,0.2)', 'rgba(64,224,208,0.05)'],
  Intezaar: ['rgba(100,149,237,0.25)', 'rgba(100,149,237,0.08)'],
  Wafa: ['rgba(50,205,50,0.2)', 'rgba(50,205,50,0.05)'],
  Jashn: ['rgba(255,215,0,0.25)', 'rgba(255,215,0,0.08)'],
  Dua: ['rgba(255,182,193,0.25)', 'rgba(255,182,193,0.08)'],
  Khwaab: ['rgba(186,85,211,0.25)', 'rgba(186,85,211,0.08)'],
  default: ['rgba(255,20,147,0.15)', 'rgba(255,20,147,0.05)'],
};

// ── Shayari modal ────────────────────────────────────────────────────────────
function ShayariModal({ item, onClose }: { item: Shayari; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const theme = useSanctuaryTheme();
  const colors = CATEGORY_COLORS[item.category] || CATEGORY_COLORS.default;

  return (
    <Modal visible animationType="fade" transparent statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.shayariOverlay, { backgroundColor: theme.surfaceModalBackdrop }]}>
        <LinearGradient
          colors={theme.isLight ? [theme.surfaceModalSheet, theme.bgPage] : ['#1A0030', '#0D0018']}
          style={[styles.shayariContainer, { paddingBottom: insets.bottom + 30 }]}
        >
          <View style={[styles.modalHeader, { borderBottomColor: theme.borderSubtle }]}>
            <View style={[styles.categoryBadge, { backgroundColor: theme.isLight ? theme.badgeBg : colors[0] }]}>
              <Text style={[styles.categoryText, { color: theme.isLight ? theme.badgeText : '#FFD700' }]}>{item.category}</Text>
            </View>
            <BookmarkButton
              kind="shayari"
              id={item.id}
              title={item.title}
              iconSize={17}
              buttonStyle={[styles.bookmarkButton, { backgroundColor: theme.accentSoftBg }]}
              inactiveColor={theme.isLight ? theme.textSecondary : '#FFE5F1'}
            />
            <TouchableOpacity onPress={onClose} style={[styles.closeBtn, { backgroundColor: theme.accentSoftBg }]}>
              <AppIcon name="x" size={22} color={theme.accentPrimary} />
            </TouchableOpacity>
          </View>
          <ScrollView
            style={styles.readerScroll}
            contentContainerStyle={styles.readerScrollContent}
            showsVerticalScrollIndicator
            indicatorStyle={theme.isLight ? 'black' : 'white'}
            persistentScrollbar
          >
            <Text style={[styles.modalNum, { color: theme.accentPrimary }]}>Shayari #{item.id}</Text>
            <Text style={[styles.modalTitle, { color: theme.isLight ? theme.textPrimary : '#FFD700' }]}>{item.title}</Text>
            <LinearGradient
              colors={theme.isLight ? theme.surfaceCardGradient : colors}
              style={[styles.shayariBox, { borderColor: theme.borderSubtle }]}
            >
              <Text style={[styles.quoteTop, { color: theme.accentPrimary }]}>"</Text>
              {item.lines.map((line, i) => (
                <Text key={i} style={[styles.shayariLine, { color: theme.textPrimary }]}>{line}</Text>
              ))}
              <Text style={[styles.quoteBottom, { color: theme.accentPrimary }]}>"</Text>
            </LinearGradient>
            <Text style={[styles.signature, { color: theme.accentSecondary }]}>{getShayariSignature(item.id)}</Text>
          </ScrollView>
        </LinearGradient>
      </View>
    </Modal>
  );
}

type ActiveModal =
  | { kind: 'letter'; item: LoveLetter }
  | { kind: 'shayari'; item: Shayari }
  | null;

type LikedFilter = 'all' | 'letters' | 'shayaris' | 'photos';

function LikedScreenContent() {
  const { width: winWidth } = useWindowDimensions();
  const cardWidth = Math.max(132, Math.floor((winWidth - 56) / 2));
  const insets = useSafeAreaInsets();
  const isFocused = useScreenFocused();
  const theme = useSanctuaryTheme();
  const { setActiveSection } = useMusicPlayer();
  const { likedIds, toggleLike } = useLikes();
  const { loveLetters, shayariList, galleryItems } = usePrivateContent();
  const [active, setActive] = useState<ActiveModal>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [filter, setFilter] = useState<LikedFilter>('all');

  useEffect(() => {
    if (isFocused) {
      setActiveSection('liked');
    }
  }, [isFocused, setActiveSection]);
  const [scrollContentHeight, setScrollContentHeight] = useState(0);
  const [scrollViewportHeight, setScrollViewportHeight] = useState(0);
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const scrollbarRef = useRef<DraggableScrollBarHandle | null>(null);
  const scrollToOffset = useCallback((offset: number) => {
    scrollRef.current?.scrollTo({ y: offset, animated: false });
  }, []);
  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollbarRef.current?.setScrollOffset(event.nativeEvent.contentOffset.y);
  }, []);
  const handleScrollLayout = useCallback((event: LayoutChangeEvent) => {
    setScrollViewportHeight(event.nativeEvent.layout.height);
  }, []);
  const handleContentSizeChange = useCallback((_contentWidth: number, height: number) => {
    setScrollContentHeight(height);
  }, []);

  const likedLetters = useMemo(() => {
    const idSet = new Set(likedIds.letter);
    return loveLetters.filter((l) => idSet.has(l.id));
  }, [likedIds.letter, loveLetters]);
  const likedShayaris = useMemo(() => {
    const idSet = new Set(likedIds.shayari);
    return shayariList.filter((s) => idSet.has(s.id));
  }, [likedIds.shayari, shayariList]);
  const likedPhotos = useMemo(() => {
    const idSet = new Set(likedIds.photo);
    return galleryItems.filter((photo) => idSet.has(photo.id));
  }, [galleryItems, likedIds.photo]);
  const totalCount = likedLetters.length + likedShayaris.length + likedPhotos.length;
  const showLetters = filter === 'all' || filter === 'letters';
  const showShayaris = filter === 'all' || filter === 'shayaris';
  const showPhotos = filter === 'all' || filter === 'photos';
  const visibleCount =
    (showLetters ? likedLetters.length : 0) +
    (showShayaris ? likedShayaris.length : 0) +
    (showPhotos ? likedPhotos.length : 0);

  const open = (m: ActiveModal) => {
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync().catch(() => undefined);
    }
    setActive((prev) => (prev ? prev : m));
  };

  return (
    <View style={styles.root}>
      <ScrollView
        ref={scrollRef}
        style={styles.scrollView}
        removeClippedSubviews={Platform.OS === 'android'}
        onLayout={handleScrollLayout}
        onContentSizeChange={handleContentSizeChange}
        onScroll={handleScroll}
        scrollEventThrottle={Platform.OS === 'android' ? 64 : 16}
        contentContainerStyle={[
          styles.scroll,
          {
            paddingTop: Platform.OS === 'web' ? 67 + insets.top : insets.top + 10,
            paddingBottom: insets.bottom + 100 + (Platform.OS === 'web' ? 34 : 0),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={[styles.mastheadEyebrow, { color: theme.accentSecondary }]}>SAVED WITH LOVE</Text>
          <View style={styles.titleRow}>
            <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>
              Liked <Text style={[styles.headerTitleAccent, { color: theme.accentPrimary }]}>by you</Text>
            </Text>
            <View style={[styles.countBadge, { backgroundColor: theme.accentPrimary }]}>
              <Text style={[styles.countBadgeText, { color: theme.textOnAccent }]}>{totalCount}</Text>
            </View>
          </View>
          <Text style={[styles.headerSub, { color: theme.textSecondary }]}>
            {totalCount === 0 ? 'Keep your favorite letters, shayari, and photos close.' : `${totalCount} favorite${totalCount !== 1 ? 's' : ''} liked`}
          </Text>
          <View style={[styles.mastheadRule, { backgroundColor: theme.divider }]} />
        </View>

        <View style={styles.soundtrackWrap}>
          <SectionSoundtrackBar section="liked" />
        </View>

        <View
          style={[
            styles.filterBarWrap,
            {
              shadowColor: theme.isLight ? '#8E356B' : '#09020D',
            },
          ]}
        >
          <PillSegmentedTabs
            value={filter}
            onChange={setFilter}
            palette={SECTION_TAB_PALETTES.liked}
            variant="stacked"
            height={56}
            accessibilityLabel="Liked filter"
            style={styles.filterRow}
            items={[
              { id: 'all', label: 'All', icon: 'heart-filled', count: totalCount },
              { id: 'letters', label: 'Letters', icon: 'mail', count: likedLetters.length },
              { id: 'shayaris', label: 'Shayari', icon: 'book-open', count: likedShayaris.length },
              { id: 'photos', label: 'Photos', icon: 'image', count: likedPhotos.length },
            ]}
          />
        </View>

        {/* Empty state */}
        {visibleCount === 0 && (
          <View style={styles.emptyBox}>
            <View style={[styles.emptyIcon, { backgroundColor: theme.accentSoftBg }]}>
              <AppIcon name="heart-filled" size={24} color={theme.accentPrimary} />
            </View>
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              {totalCount === 0
                ? 'Tap the heart on any letter, shayari, or photo to add it to your liked collection. Bookmarks are saved separately.'
                : 'Nothing saved in this view yet.'}
            </Text>
          </View>
        )}

        {/* Liked Letters */}
        {showLetters && likedLetters.length > 0 && (
          <>
            <Text style={[styles.sectionTitle, { color: theme.isLight ? theme.textPrimary : '#FFD700' }]}>
              Letters <Text style={[styles.sectionCount, { color: theme.accentPrimary }]}>({likedLetters.length})</Text>
            </Text>
            <View style={styles.grid}>
              {likedLetters.map(letter => (
                <TouchableOpacity
                  key={letter.id}
                  style={[styles.card, styles.bookmarkLetterCard, { borderColor: theme.borderSubtle }]}
                  onPress={() => open({ kind: 'letter', item: letter })}
                  activeOpacity={0.85}
                >
                  <GlassGradient
                    colors={theme.isLight ? theme.surfaceCardGradient : ['rgba(255,20,147,0.18)', 'rgba(60,0,80,0.6)']}
                    style={styles.cardGradient}
                  >
                    <View style={styles.cardTopRow}>
                      <Text style={[styles.cardNum, { color: theme.accentPrimary }]}>#{letter.id}</Text>
                      <LikeButton
                        kind="letter"
                        id={letter.id}
                        title={letter.title}
                        iconSize={13}
                        buttonStyle={[styles.cardBookmark, { backgroundColor: theme.accentSoftBg }]}
                        inactiveColor={theme.isLight ? theme.textSecondary : '#FFE5F1'}
                      />
                    </View>
                    <View style={[styles.cardIcon, { backgroundColor: theme.accentSoftBg }]}>
                      <AppIcon name="mail" size={18} color={theme.accentPrimary} />
                    </View>
                    <Text style={[styles.cardTitle, { color: theme.isLight ? theme.textPrimary : '#FFD700' }]} numberOfLines={2}>{letter.title}</Text>
                    <Text style={[styles.cardPreview, { color: theme.textSecondary }]} numberOfLines={3}>
                      {letter.content.split('\n')[2] || letter.content.slice(0, 120) + '...'}
                    </Text>
                  </GlassGradient>
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}

        {showPhotos && likedPhotos.length > 0 && (
          <>
            <Text style={[styles.sectionTitle, { marginTop: likedLetters.length > 0 ? 20 : 0, color: theme.isLight ? theme.textPrimary : '#FFD700' }]}>
              Photos <Text style={[styles.sectionCount, { color: theme.accentPrimary }]}>({likedPhotos.length})</Text>
            </Text>
            <View style={styles.grid}>
              {likedPhotos.map((photo, index) => (
                <TouchableOpacity
                  key={photo.id}
                  style={[
                    styles.photoCard,
                    {
                      width: cardWidth,
                      backgroundColor: theme.isLight ? theme.surfaceCard : '#1F082D',
                      borderColor: theme.isLight ? theme.borderStrong : 'rgba(255, 118, 178, 0.28)',
                    },
                  ]}
                  activeOpacity={0.88}
                  onPress={() => setViewerIndex(index)}
                >
                  <PrivateVaultImage
                    assetId={photo.assetId}
                    style={styles.photoImage}
                    contentFit="cover"
                    contentPosition={photo.focus ? { top: photo.focus, left: '50%' } : 'top'}
                    allowDownscaling
                    decodeFormat={Platform.OS === 'android' && photo.category !== 'Keepsakes' ? 'rgb' : 'argb'}
                    priority={index < 4 ? 'normal' : 'low'}
                    recyclingKey={String(photo.id)}
                    accessibilityLabel={photo.title}
                  />
                  <View style={styles.photoFooter}>
                    <Text style={[styles.photoTitle, { color: theme.textPrimary }]} numberOfLines={1}>{photo.title}</Text>
                    <TouchableOpacity
                      onPress={(event) => {
                        event.stopPropagation();
                        toggleLike('photo', photo.id);
                      }}
                      style={[styles.cardBookmark, { backgroundColor: theme.accentSoftBg }]}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${photo.title} from liked photos`}
                      hitSlop={8}
                    >
                      <AppIcon name="heart-filled" size={16} color={theme.accentPrimary} />
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}

        {/* Liked Shayaris */}
        {showShayaris && likedShayaris.length > 0 && (
          <>
            <Text style={[styles.sectionTitle, { marginTop: likedLetters.length + likedPhotos.length > 0 ? 20 : 0, color: theme.isLight ? theme.textPrimary : '#FFD700' }]}>
              Shayari <Text style={[styles.sectionCount, { color: theme.accentPrimary }]}>({likedShayaris.length})</Text>
            </Text>
            {likedShayaris.map(item => {
              const colors = CATEGORY_COLORS[item.category] || CATEGORY_COLORS.default;
              return (
                <TouchableOpacity
                  key={item.id}
                  onPress={() => open({ kind: 'shayari', item })}
                  activeOpacity={0.85}
                  style={[styles.shayariCard, { borderColor: theme.borderSubtle }]}
                >
                  <GlassGradient colors={theme.isLight ? theme.surfaceCardGradient : colors} style={styles.shayariCardInner}>
                    <View style={styles.cardTopRow}>
                      <Text style={[styles.cardNum, { color: theme.accentPrimary }]}>#{item.id}</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={[styles.catBadge, theme.isLight && { backgroundColor: theme.badgeBg, borderColor: theme.badgeBorder }]}>
                          <Text style={[styles.catText, { color: theme.isLight ? theme.badgeText : '#FFD700' }]}>{item.category}</Text>
                        </View>
                        <LikeButton
                          kind="shayari"
                          id={item.id}
                          title={item.title}
                          iconSize={13}
                          buttonStyle={[styles.cardBookmark, { backgroundColor: theme.accentSoftBg }]}
                          inactiveColor={theme.isLight ? theme.textSecondary : '#FFE5F1'}
                        />
                      </View>
                    </View>
                    <Text style={[styles.shayariTitle, { color: theme.textPrimary }]}>{item.title}</Text>
                    {item.lines.slice(0, 3).map((line, index) => (
                      <Text key={`${item.id}-preview-${index}`} style={[styles.shayariPreviewLine, { color: theme.textSecondary }]} numberOfLines={1}>
                        {line}
                      </Text>
                    ))}
                  </GlassGradient>
                </TouchableOpacity>
              );
            })}
          </>
        )}
      </ScrollView>
      {!active && (
        <DraggableScrollBar
          ref={scrollbarRef}
          contentHeight={scrollContentHeight}
          viewportHeight={scrollViewportHeight}
          onScrollTo={scrollToOffset}
          accessibilityLabel="Scroll through liked items"
          style={styles.scrollbar}
        />
      )}

      {active?.kind === 'letter' && (
        <LetterReaderModal letter={active.item} onClose={() => setActive(null)} />
      )}
      {active?.kind === 'shayari' && (
        <ShayariModal item={active.item} onClose={() => setActive(null)} />
      )}
      {viewerIndex !== null && (
        <Viewer
          items={likedPhotos}
          initialIndex={viewerIndex}
          isLiked={(id) => likedIds.photo.includes(id)}
          onToggleLike={(id) => toggleLike('photo', id)}
          onClose={() => setViewerIndex(null)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent' },
  scrollView: { flex: 1 },
  scroll: { paddingHorizontal: 16 },
  scrollbar: { top: 136, bottom: 104 },
  header: { alignItems: 'stretch', paddingTop: 18, paddingBottom: 8 },
  mastheadEyebrow: {
    color: '#FFB8D3',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 2,
  },
  mastheadRule: {
    height: 1,
    backgroundColor: 'rgba(255, 200, 230, 0.14)',
    marginTop: 12,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 8 },
  headerTitle: {
    flex: 1,
    color: '#FFF8FB',
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    letterSpacing: -0.2,
  },
  headerTitleAccent: { color: '#FF8AB8', fontStyle: 'italic' },
  countBadge: {
    minWidth: 30,
    height: 26,
    paddingHorizontal: 9,
    borderRadius: 13,
    backgroundColor: 'rgba(255, 100, 170, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countBadgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  headerSub: { color: 'rgba(255, 236, 246, 0.72)', fontSize: 13, lineHeight: 19, marginTop: 4 },
  soundtrackWrap: { marginBottom: 16 },
  filterButton: {
    flex: 1,
    minHeight: 40,
    paddingHorizontal: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 226, 0.18)',
    backgroundColor: 'rgba(255, 255, 255, 0.045)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  filterButtonActive: {
    backgroundColor: 'rgba(255, 100, 170, 0.24)',
    borderColor: 'rgba(255, 190, 224, 0.6)',
  },
  filterLabel: { color: '#E3C3D6', fontSize: 12, fontWeight: '700' },
  filterLabelActive: { color: '#FFE8F0' },
  filterCount: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterCountActive: { backgroundColor: '#FF1493' },
  filterCountText: { color: '#A86491', fontSize: 10, fontWeight: '800' },
  filterCountTextActive: { color: '#FFFFFF' },
  emptyBox: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 32 },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(255,20,147,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyText: { color: '#CC88AA', fontSize: 14, textAlign: 'center', lineHeight: 22 },
  sectionTitle: { color: '#FFD700', fontSize: 16, fontWeight: '800', marginBottom: 12 },
  sectionCount: { color: '#FF8CCB', fontSize: 13, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  filterBarWrap: {
    marginHorizontal: 16,
    marginBottom: 14,
    borderRadius: 28,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 6,
  },
  filterRow: {
    marginHorizontal: 0,
    marginBottom: 0,
  },
  photoCard: {
    marginBottom: 12,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#FFF7FB',
    borderWidth: 1,
    borderColor: 'rgba(255,20,147,0.3)',
  },
  photoImage: {
    width: '100%',
    height: 150,
    backgroundColor: 'transparent',
  },
  photoFooter: {
    minHeight: 44,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  photoTitle: {
    flex: 1,
    color: '#5A0F3C',
    fontSize: 12,
    fontWeight: '700',
  },
  card: {
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,20,147,0.25)',
    backgroundColor: 'transparent',
    marginBottom: 12,
    elevation: 0,
    shadowOpacity: 0,
  },
  bookmarkLetterCard: { width: '100%' },
  cardGradient: { flex: 1, padding: 16, minHeight: 150 },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  cardNum: { color: '#FF1493', fontSize: 11, fontWeight: '700' },
  cardBookmark: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,20,147,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  cardTitle: { color: '#FFD700', fontWeight: '700', fontSize: 13, lineHeight: 18, marginBottom: 6 },
  cardPreview: { color: '#E2A9C6', fontSize: 13, lineHeight: 19 },
  shayariCard: { borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,20,147,0.2)', marginBottom: 12 },
  shayariCardInner: { padding: 16 },
  shayariTitle: { color: '#FFE8F0', fontWeight: '700', fontSize: 16, marginBottom: 8 },
  shayariPreviewLine: { color: '#CC88AA', fontSize: 13, lineHeight: 20, fontStyle: 'italic' },
  catBadge: { backgroundColor: 'rgba(255,215,0,0.15)', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(255,215,0,0.3)' },
  catText: { color: '#FFD700', fontSize: 11, fontWeight: '600' },
  // Modals
  readerScroll: { flexShrink: 1, minHeight: 0 },
  readerScrollContent: { paddingBottom: 8 },
  modalHeader: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 24, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(255,20,147,0.15)' },
  bookmarkButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,20,147,0.12)', alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  closeBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,20,147,0.15)', alignItems: 'center', justifyContent: 'center' },
  modalNum: { color: '#FF1493', fontSize: 12, fontWeight: '700', marginBottom: 2 },
  modalTitle: { color: '#FFD700', fontSize: 20, fontWeight: '800' },
  shayariOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 },
  shayariContainer: { borderRadius: 28, padding: 24, maxHeight: '85%' },
  categoryBadge: { paddingHorizontal: 14, paddingVertical: 5, borderRadius: 20 },
  categoryText: { color: '#FFD700', fontWeight: '700', fontSize: 13 },
  shayariBox: { borderRadius: 18, padding: 20, borderWidth: 1, borderColor: 'rgba(255,20,147,0.2)' },
  quoteTop: { color: '#FF1493', fontSize: 36, fontWeight: '900', lineHeight: 32, marginBottom: 8, fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif' },
  shayariLine: { color: '#FFE0EE', fontSize: 15, lineHeight: 28, fontStyle: 'italic', fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif' },
  quoteBottom: { color: '#FF1493', fontSize: 36, fontWeight: '900', textAlign: 'right', lineHeight: 32, marginTop: 8, fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif' },
  signature: { color: '#FF69B4', fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: 20 },
});

export default function LikedScreen() {
  return (
    <TabScene>
      <PrivateContentGate>
        <LikedScreenContent />
      </PrivateContentGate>
    </TabScene>
  );
}
