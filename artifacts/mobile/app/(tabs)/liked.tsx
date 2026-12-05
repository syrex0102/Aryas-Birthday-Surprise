import TabScene from '@/components/TabScene';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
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
import type { GalleryItem, LoveLetter, Shayari } from '@/modules/private-vault/types';
import { usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import PrivateVaultImage from '@/modules/private-vault/PrivateVaultImage';
import EnvelopeOpening from '@/components/EnvelopeOpening';
import Viewer from '@/components/gallery/Viewer';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';

const { width } = Dimensions.get('window');
const CARD_WIDTH = (width - 56) / 2;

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

// ── Letter modal ────────────────────────────────────────────────────────────
function LetterModal({ letter, onClose }: { letter: LoveLetter; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<'opening' | 'reading'>('opening');

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose}>
      {phase === 'opening' ? (
        <View style={styles.animOverlay}>
          <EnvelopeOpening
            title={letter.title}
            letterNum={letter.id}
            onDone={() => {
              if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setPhase('reading');
            }}
          />
        </View>
      ) : (
        <View style={styles.modalOverlay}>
          <LinearGradient
            colors={['#1A0030', '#0D0018']}
            style={[styles.modalContainer, { paddingBottom: insets.bottom + 20 }]}
          >
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalNum}>Letter #{letter.id}</Text>
                <Text style={styles.modalTitle}>{letter.title}</Text>
              </View>
              <BookmarkButton
                kind="letter"
                id={letter.id}
                title={letter.title}
                iconSize={17}
                buttonStyle={styles.bookmarkButton}
              />
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <AppIcon name="x" size={22} color="#FF1493" />
              </TouchableOpacity>
            </View>
            <ScrollView
              style={styles.modalScroll}
              showsVerticalScrollIndicator
              indicatorStyle="white"
              persistentScrollbar
            >
              <View style={styles.modalIllustration}>
                <AppIcon name="mail" size={28} color="#F4A8C3" />
              </View>
              {letter.content.split('\n').map((line, i) => (
                <Text key={i} style={line.trim() === '' ? { height: 10 } : styles.modalContent}>{line}</Text>
              ))}
              <View style={{ alignItems: 'center', paddingVertical: 24 }}>
                <Text style={{ color: '#FF69B4', fontSize: 16, fontWeight: '600' }}>🌹 With all my love 🌹</Text>
              </View>
            </ScrollView>
          </LinearGradient>
        </View>
      )}
    </Modal>
  );
}

// ── Shayari modal ────────────────────────────────────────────────────────────
function ShayariModal({ item, onClose }: { item: Shayari; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const colors = CATEGORY_COLORS[item.category] || CATEGORY_COLORS.default;

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.shayariOverlay}>
        <LinearGradient
          colors={['#1A0030', '#0D0018']}
          style={[styles.shayariContainer, { paddingBottom: insets.bottom + 30 }]}
        >
          <View style={styles.modalHeader}>
            <View style={[styles.categoryBadge, { backgroundColor: colors[0] }]}>
              <Text style={styles.categoryText}>{item.category}</Text>
            </View>
            <BookmarkButton
              kind="shayari"
              id={item.id}
              title={item.title}
              iconSize={17}
              buttonStyle={styles.bookmarkButton}
            />
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <AppIcon name="x" size={22} color="#FF1493" />
            </TouchableOpacity>
          </View>
          <ScrollView
            style={styles.readerScroll}
            contentContainerStyle={styles.readerScrollContent}
            showsVerticalScrollIndicator
            indicatorStyle="white"
            persistentScrollbar
          >
            <Text style={styles.modalNum}>Shayari #{item.id}</Text>
            <Text style={styles.modalTitle}>{item.title}</Text>
            <LinearGradient colors={colors} style={styles.shayariBox}>
              <Text style={styles.quoteTop}>"</Text>
              {item.lines.map((line, i) => (
                <Text key={i} style={styles.shayariLine}>{line}</Text>
              ))}
              <Text style={styles.quoteBottom}>"</Text>
            </LinearGradient>
            <Text style={styles.signature}>— Tere Liye, Hamesha</Text>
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
  const insets = useSafeAreaInsets();
  const { likedIds, toggleLike } = useLikes();
  const { loveLetters, shayariList, galleryItems } = usePrivateContent();
  const [active, setActive] = useState<ActiveModal>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [filter, setFilter] = useState<LikedFilter>('all');
  const [scrollContentHeight, setScrollContentHeight] = useState(0);
  const [scrollViewportHeight, setScrollViewportHeight] = useState(0);
  const scrollRef = useRef<ScrollView | null>(null);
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
    if (Platform.OS !== 'web') Haptics.selectionAsync();
    setActive(m);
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
          <View style={styles.titleRow}>
            <View style={styles.titleBookmark}>
              <AppIcon name="heart-filled" size={20} color="#F4A8C3" />
            </View>
            <Text style={styles.headerTitle}>Liked</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{totalCount}</Text>
            </View>
          </View>
          <Text style={styles.headerSub}>
            {totalCount === 0 ? 'Keep your favorite letters, shayari, and photos close.' : `${totalCount} favorite${totalCount !== 1 ? 's' : ''} liked`}
          </Text>
        </View>

        <View style={styles.filterRow}>
          {([
            ['all', 'All', totalCount],
            ['letters', 'Letters', likedLetters.length],
            ['shayaris', 'Shayari', likedShayaris.length],
            ['photos', 'Photos', likedPhotos.length],
          ] as const).map(([value, label, count]) => (
            <TouchableOpacity
              key={value}
              onPress={() => setFilter(value)}
              activeOpacity={0.8}
              style={[styles.filterButton, filter === value && styles.filterButtonActive]}
            >
              <Text style={[styles.filterLabel, filter === value && styles.filterLabelActive]}>{label}</Text>
              <View style={[styles.filterCount, filter === value && styles.filterCountActive]}>
                <Text style={[styles.filterCountText, filter === value && styles.filterCountTextActive]}>{count}</Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>

        {/* Empty state */}
        {visibleCount === 0 && (
          <View style={styles.emptyBox}>
            <View style={styles.emptyIcon}>
              <AppIcon name="heart-filled" size={24} color="#F4A8C3" />
            </View>
            <Text style={styles.emptyText}>
              {totalCount === 0
                ? 'Tap the heart on any letter, shayari, or photo to add it to your liked collection. Bookmarks are saved separately.'
                : 'Nothing saved in this view yet.'}
            </Text>
          </View>
        )}

        {/* Liked Letters */}
        {showLetters && likedLetters.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>
              Letters <Text style={styles.sectionCount}>({likedLetters.length})</Text>
            </Text>
            <View style={styles.grid}>
              {likedLetters.map(letter => (
                <TouchableOpacity
                  key={letter.id}
                  style={[styles.card, styles.bookmarkLetterCard]}
                  onPress={() => open({ kind: 'letter', item: letter })}
                  activeOpacity={0.85}
                >
                  <GlassGradient
                    colors={['rgba(255,20,147,0.18)', 'rgba(60,0,80,0.6)']}
                    style={styles.cardGradient}
                  >
                    <View style={styles.cardTopRow}>
                      <Text style={styles.cardNum}>#{letter.id}</Text>
                      <LikeButton
                        kind="letter"
                        id={letter.id}
                        title={letter.title}
                        iconSize={13}
                        buttonStyle={styles.cardBookmark}
                      />
                    </View>
                    <View style={styles.cardIcon}>
                      <AppIcon name="mail" size={18} color="#F4A8C3" />
                    </View>
                    <Text style={styles.cardTitle} numberOfLines={2}>{letter.title}</Text>
                    <Text style={styles.cardPreview} numberOfLines={3}>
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
            <Text style={[styles.sectionTitle, { marginTop: likedLetters.length + likedShayaris.length > 0 ? 20 : 0 }]}>Photos</Text>
            <View style={styles.grid}>
              {likedPhotos.map((photo, index) => (
                <TouchableOpacity
                  key={photo.id}
                  style={styles.photoCard}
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
                    <Text style={styles.photoTitle} numberOfLines={1}>{photo.title}</Text>
                    <TouchableOpacity
                      onPress={(event) => {
                        event.stopPropagation();
                        toggleLike('photo', photo.id);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${photo.title} from liked photos`}
                      hitSlop={8}
                    >
                      <AppIcon name="heart-filled" size={16} color="#FF1493" />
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
            <Text style={[styles.sectionTitle, { marginTop: likedLetters.length > 0 ? 20 : 0 }]}>
              Shayari <Text style={styles.sectionCount}>({likedShayaris.length})</Text>
            </Text>
            {likedShayaris.map(item => {
              const colors = CATEGORY_COLORS[item.category] || CATEGORY_COLORS.default;
              return (
                <TouchableOpacity
                  key={item.id}
                  onPress={() => open({ kind: 'shayari', item })}
                  activeOpacity={0.85}
                  style={styles.shayariCard}
                >
                  <GlassGradient colors={colors} style={styles.shayariCardInner}>
                    <View style={styles.cardTopRow}>
                      <Text style={styles.cardNum}>#{item.id}</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={styles.catBadge}>
                          <Text style={styles.catText}>{item.category}</Text>
                        </View>
                        <LikeButton
                          kind="shayari"
                          id={item.id}
                          title={item.title}
                          iconSize={13}
                          buttonStyle={styles.cardBookmark}
                        />
                      </View>
                    </View>
                    <Text style={styles.shayariTitle}>{item.title}</Text>
                    {item.lines.slice(0, 3).map((line, index) => (
                      <Text key={`${item.id}-preview-${index}`} style={styles.shayariPreviewLine} numberOfLines={1}>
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
          accessibilityLabel="Scroll through bookmarks"
          style={styles.scrollbar}
        />
      )}

      {active?.kind === 'letter' && (
        <LetterModal letter={active.item} onClose={() => setActive(null)} />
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
  root: { flex: 1, backgroundColor: '#0D0018' },
  scrollView: { flex: 1 },
  scroll: { paddingHorizontal: 16 },
  scrollbar: { top: 88, bottom: 92 },
  header: { alignItems: 'center', paddingVertical: 20 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  titleBookmark: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,20,147,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: '#FFD700', fontSize: 24, fontWeight: '800', letterSpacing: 1 },
  countBadge: {
    minWidth: 28,
    height: 24,
    paddingHorizontal: 7,
    borderRadius: 12,
    backgroundColor: '#FF1493',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countBadgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  headerSub: { color: '#CC88AA', fontSize: 13, marginTop: 4, textAlign: 'center' },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 18,
  },
  filterButton: {
    flex: 1,
    minHeight: 40,
    paddingHorizontal: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,105,180,0.22)',
    backgroundColor: 'rgba(255,20,147,0.07)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  filterButtonActive: {
    backgroundColor: 'rgba(255,20,147,0.2)',
    borderColor: '#FF1493',
  },
  filterLabel: { color: '#CC88AA', fontSize: 12, fontWeight: '700' },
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
  photoCard: {
    width: CARD_WIDTH,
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
    width: CARD_WIDTH,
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
  animOverlay: { flex: 1, backgroundColor: 'rgba(5,0,18,0.96)', justifyContent: 'center', alignItems: 'center' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalContainer: { borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '90%', minHeight: '65%', paddingTop: 8 },
  modalScroll: { flex: 1, minHeight: 0, paddingHorizontal: 24 },
  modalIllustration: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,20,147,0.12)',
    marginTop: 20,
    marginBottom: 16,
  },
  readerScroll: { flexShrink: 1, minHeight: 0 },
  readerScrollContent: { paddingBottom: 8 },
  modalHeader: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 24, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(255,20,147,0.15)' },
  bookmarkButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,20,147,0.12)', alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  closeBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,20,147,0.15)', alignItems: 'center', justifyContent: 'center' },
  modalNum: { color: '#FF1493', fontSize: 12, fontWeight: '700', marginBottom: 2 },
  modalTitle: { color: '#FFD700', fontSize: 20, fontWeight: '800' },
  modalContent: { color: '#FFE0EE', fontSize: 15, lineHeight: 26 },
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
