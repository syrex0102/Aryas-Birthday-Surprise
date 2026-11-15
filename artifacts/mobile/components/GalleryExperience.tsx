import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import AppIcon from '@/components/AppIcon';
import * as Haptics from 'expo-haptics';
import { useLikes } from '@/context/LikesContext';
import { galleryItems, type GalleryItem } from '@/data/gallery';

type GalleryFilter = 'All' | GalleryItem['category'] | 'Loved';

type FilterOption = {
  value: GalleryFilter;
  label: string;
  icon: 'grid' | 'user' | 'users' | 'gift' | 'heart';
};

const FILTERS: FilterOption[] = [
  { value: 'All', label: 'All moments', icon: 'grid' },
  { value: 'Portraits', label: 'Portraits', icon: 'user' },
  { value: 'Together', label: 'Together', icon: 'users' },
  { value: 'Keepsakes', label: 'Keepsakes', icon: 'gift' },
  { value: 'Loved', label: 'Loved', icon: 'heart' },
];

const MAX_CONTENT_WIDTH = 560;
const SLIDE_DURATION_MS = 5000;

function selectionFeedback() {
  if (Platform.OS !== 'web') {
    void Haptics.selectionAsync().catch(() => undefined);
  }
}

function GalleryHeader() {
  return (
    <LinearGradient
      colors={['#392044', '#26142F', '#1B1125']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.headerCard}
    >
      <View style={styles.headerTopRow}>
        <View style={styles.brandMark}>
          <Text style={styles.brandHeart}>♥</Text>
        </View>
        <View style={styles.brandCopy}>
          <Text style={styles.eyebrow}>ANUP × ARYA</Text>
          <Text style={styles.brandCaption}>OUR LITTLE ARCHIVE</Text>
        </View>
        <View style={styles.memoryCount}>
          <Text style={styles.memoryCountNumber}>{String(galleryItems.length).padStart(2, '0')}</Text>
          <Text style={styles.memoryCountLabel}>MOMENTS</Text>
        </View>
      </View>

      <Text style={styles.headerTitle}>
        Our story, <Text style={styles.headerTitleAccent}>in frames.</Text>
      </Text>
      <View style={styles.emotionalLine}>
        <View style={styles.emotionalRule} />
        <Text style={styles.headerSubtitle}>“In every little moment, I find my forever with you.”</Text>
      </View>

    </LinearGradient>
  );
}

function SlideshowSection({ onStart }: { onStart: () => void }) {
  return (
    <View style={styles.slideshowCard}>
      <View style={styles.slideshowCopy}>
        <Text style={styles.slideshowEyebrow}>A LITTLE MOVIE OF US</Text>
        <Text style={styles.slideshowTitle}>Relive every moment</Text>
        <Text style={styles.slideshowDescription}>Sit back and enjoy each photo for five seconds.</Text>
      </View>
      <TouchableOpacity
        style={styles.slideshowButton}
        onPress={onStart}
        accessibilityRole="button"
        accessibilityLabel="Play gallery slideshow"
        accessibilityHint={`Starts a slideshow of all ${galleryItems.length} keepsakes, five seconds per photo`}
      >
        <AppIcon name="play" size={16} color="#2B122B" />
        <Text style={styles.slideshowButtonText}>Play slideshow</Text>
      </TouchableOpacity>
    </View>
  );
}

function CollectionNote() {
  const chapterCount = new Set(galleryItems.map((item) => item.category)).size;

  return (
    <View style={styles.collectionCard}>
      <View style={styles.collectionHeader}>
        <View style={styles.collectionSeal}>
          <Text style={styles.collectionSealGlyph}>♥</Text>
        </View>
        <View style={styles.collectionCopy}>
          <Text style={styles.collectionEyebrow}>A KEEPSAKE, JUST FOR YOU</Text>
          <Text style={styles.collectionTitle}>Little moments. A lifetime of us.</Text>
        </View>
      </View>
      <Text style={styles.collectionDescription}>
        Every frame holds a piece of our story — saved here, with all my love.
      </Text>
      <View style={styles.collectionDivider} />
      <View style={styles.collectionStats}>
        <View style={styles.collectionStat}>
          <Text style={styles.collectionStatValue}>{String(galleryItems.length).padStart(2, '0')}</Text>
          <Text style={styles.collectionStatLabel}>KEEPSAKES</Text>
        </View>
        <View style={styles.collectionStatRule} />
        <View style={styles.collectionStat}>
          <Text style={styles.collectionStatValue}>{String(chapterCount).padStart(2, '0')}</Text>
          <Text style={styles.collectionStatLabel}>CHAPTERS</Text>
        </View>
        <View style={styles.collectionStatRule} />
        <View style={styles.collectionStat}>
          <Text style={styles.collectionStatValue}>∞</Text>
          <Text style={styles.collectionStatLabel}>US, ALWAYS</Text>
        </View>
      </View>
    </View>
  );
}

function FilterBar({
  activeFilter,
  onSelect,
  counts,
}: {
  activeFilter: GalleryFilter;
  onSelect: (filter: GalleryFilter) => void;
  counts: Record<GalleryFilter, number>;
}) {
  return (
    <View style={styles.filterSection}>
      <View style={styles.filterHeading}>
        <View>
          <Text style={styles.eyebrow}>FIND A CHAPTER</Text>
          <Text style={styles.sectionTitle}>Explore moments</Text>
        </View>
        <Text style={styles.resultsCount}>{counts[activeFilter]} photos</Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterList}
        accessibilityLabel="Gallery filters"
      >
        {FILTERS.map((filter) => {
          const selected = filter.value === activeFilter;
          return (
            <TouchableOpacity
              key={filter.value}
              style={[styles.filterPill, selected && styles.filterPillSelected]}
              onPress={() => {
                selectionFeedback();
                onSelect(filter.value);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${filter.label}, ${counts[filter.value]} photos`}
            >
              <AppIcon name={filter.icon} size={14} color={selected ? '#2B122B' : '#EFC8DC'} />
              <Text style={[styles.filterText, selected && styles.filterTextSelected]}>{filter.label}</Text>
              <Text style={[styles.filterCount, selected && styles.filterCountSelected]}>{counts[filter.value]}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

function GalleryCard({
  item,
  index,
  width,
  height,
  liked,
  onOpen,
  onToggleLike,
}: {
  item: GalleryItem;
  index: number;
  width: number;
  height: number;
  liked: boolean;
  onOpen: () => void;
  onToggleLike: () => void;
}) {
  return (
    <View style={[styles.photoCard, { width, height }]}>
      <Pressable
        style={styles.photoCardPressable}
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`Open ${item.title}, memory ${index + 1}`}
        accessibilityHint="Opens a swipeable photo story"
      >
        <Image
          source={item.source}
          style={styles.photoCardImage}
          resizeMode="contain"
          accessible={false}
        />
        <LinearGradient
          colors={['rgba(13, 7, 20, 0.04)', 'rgba(13, 7, 20, 0.08)', 'rgba(13, 7, 20, 0.88)']}
          locations={[0, 0.43, 1]}
          style={StyleSheet.absoluteFillObject}
        />
        <View style={styles.photoNumber}>
          <Text style={styles.photoNumberText}>NO. {String(index + 1).padStart(2, '0')}</Text>
        </View>
        <View style={styles.photoCopy}>
          <Text style={styles.photoCategory}>{item.category.toUpperCase()}</Text>
          <Text style={styles.photoTitle} numberOfLines={2}>{item.title}</Text>
          <Text style={styles.photoCaption} numberOfLines={2}>{item.caption}</Text>
          <View style={styles.openStory}>
            <Text style={styles.openStoryText}>OPEN MEMORY</Text>
            <AppIcon name="arrow-up-right" size={13} color="#FFE8F1" />
          </View>
        </View>
      </Pressable>

      <TouchableOpacity
        style={[styles.photoHeartButton, liked && styles.photoHeartButtonLiked]}
        onPress={() => {
          selectionFeedback();
          onToggleLike();
        }}
        accessibilityRole="button"
        accessibilityState={{ selected: liked }}
        accessibilityLabel={liked ? `Unlike ${item.title}` : `Like ${item.title}`}
        hitSlop={6}
      >
        <Text style={[styles.photoHeartGlyph, liked && styles.photoHeartGlyphLiked]}>♥</Text>
      </TouchableOpacity>
    </View>
  );
}

function EmptyFavorites({ onBrowse }: { onBrowse: () => void }) {
  return (
    <View style={styles.emptyState}>
      <View style={styles.emptyHeart}><Text style={styles.emptyHeartGlyph}>♥</Text></View>
      <Text style={styles.emptyTitle}>Your keepsakes start here</Text>
      <Text style={styles.emptyCopy}>Tap the heart on any photo and it will be waiting for you in this collection.</Text>
      <TouchableOpacity style={styles.browseButton} onPress={onBrowse} accessibilityRole="button">
        <Text style={styles.browseButtonText}>Browse all memories</Text>
        <AppIcon name="arrow-right" size={15} color="#2B122B" />
      </TouchableOpacity>
    </View>
  );
}

function ClosingNote() {
  return (
    <View style={styles.closingNote}>
      <View style={styles.closingLine} />
      <Text style={styles.closingHeart}>♥</Text>
      <Text style={styles.closingQuote}>Every picture is a little piece of forever.</Text>
      <Text style={styles.closingSignature}>WITH LOVE, ANUP</Text>
    </View>
  );
}

function PhotoViewer({
  items,
  initialIndex,
  onClose,
}: {
  items: GalleryItem[];
  initialIndex: number;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { isLiked, toggleLike } = useLikes();
  const pageWidth = Math.min(width, MAX_CONTENT_WIDTH);
  const imageHeight = Math.min(height * 0.52, 520);
  const listRef = useRef<FlatList<GalleryItem>>(null);
  const slideProgress = useRef(new Animated.Value(0)).current;
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [isPlaying, setIsPlaying] = useState(true);
  const activeItem = items[activeIndex];
  const liked = isLiked('photo', activeItem.id);

  useEffect(() => {
    slideProgress.stopAnimation();
    slideProgress.setValue(0);
    if (!isPlaying || items.length < 2) return;

    const animation = Animated.timing(slideProgress, {
      toValue: 1,
      duration: SLIDE_DURATION_MS,
      useNativeDriver: false,
    });
    animation.start();
    const timer = setTimeout(() => {
      const nextIndex = (activeIndex + 1) % items.length;
      listRef.current?.scrollToIndex({ index: nextIndex, animated: true });
      setActiveIndex(nextIndex);
    }, SLIDE_DURATION_MS);

    return () => {
      clearTimeout(timer);
      animation.stop();
    };
  }, [activeIndex, isPlaying, items.length, slideProgress]);

  const onMomentumScrollEnd = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setActiveIndex(Math.min(items.length - 1, Math.max(0, Math.round(event.nativeEvent.contentOffset.x / pageWidth))));
  }, [items.length, pageWidth]);

  const goTo = useCallback((nextIndex: number) => {
    if (nextIndex < 0 || nextIndex >= items.length) return;
    listRef.current?.scrollToIndex({ index: nextIndex, animated: true });
    setActiveIndex(nextIndex);
  }, [items.length]);

  return (
    <Modal visible transparent={false} animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.viewerRoot}>
        <StatusBar barStyle="light-content" backgroundColor="#120819" />
        <View style={[styles.viewerInner, { paddingTop: insets.top + 10 }]}>
          <View style={styles.viewerTopBar}>
            <TouchableOpacity style={styles.viewerIconButton} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close photo viewer">
              <Text style={styles.viewerCloseGlyph}>×</Text>
            </TouchableOpacity>
            <View style={styles.viewerCounter}>
              <Text style={styles.viewerCounterNumber}>{String(activeIndex + 1).padStart(2, '0')}</Text>
              <Text style={styles.viewerCounterDivider}>/ {String(items.length).padStart(2, '0')}</Text>
            </View>
            <TouchableOpacity
              style={[styles.viewerIconButton, liked && styles.viewerIconButtonLiked]}
              onPress={() => {
                selectionFeedback();
                toggleLike('photo', activeItem.id);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: liked }}
              accessibilityLabel={liked ? `Unlike ${activeItem.title}` : `Like ${activeItem.title}`}
            >
              <Text style={[styles.viewerHeartGlyph, liked && styles.viewerHeartGlyphLiked]}>♥</Text>
            </TouchableOpacity>
          </View>

          <FlatList
            ref={listRef}
            data={items}
            horizontal
            pagingEnabled
            initialScrollIndex={initialIndex}
            getItemLayout={(_, index) => ({ length: pageWidth, offset: pageWidth * index, index })}
            keyExtractor={(item) => String(item.id)}
            renderItem={({ item }) => (
              <View style={[styles.viewerPage, { width: pageWidth, height: imageHeight }]}>
                <Image source={item.source} style={styles.viewerImage} resizeMode="contain" accessibilityLabel={item.title} />
                <LinearGradient
                  colors={['rgba(18, 8, 25, 0)', 'rgba(18, 8, 25, 0.04)', 'rgba(18, 8, 25, 0.22)']}
                  locations={[0, 0.65, 1]}
                  style={StyleSheet.absoluteFillObject}
                />
              </View>
            )}
            onMomentumScrollEnd={onMomentumScrollEnd}
            showsHorizontalScrollIndicator={false}
            scrollEnabled={items.length > 1}
            initialNumToRender={2}
            windowSize={3}
            style={[styles.viewerPager, { height: imageHeight, width: pageWidth, alignSelf: 'center' }]}
            accessibilityLabel="Swipe between memories"
          />

          <View style={[styles.viewerDetails, { paddingBottom: Math.max(insets.bottom, 16) + 12 }]}>
            <View style={styles.viewerMetaRow}>
              <Text style={styles.viewerCategory}>{activeItem.category.toUpperCase()}</Text>
              <Text style={styles.swipeHint}>{items.length > 1 ? 'SWIPE TO EXPLORE' : 'ONE SPECIAL MOMENT'}</Text>
            </View>
            <Text style={styles.viewerTitle}>{activeItem.title}</Text>
            <Text style={styles.viewerCaption} numberOfLines={3}>{activeItem.caption}</Text>
            <View style={styles.viewerNavigation}>
              <TouchableOpacity
                style={[styles.viewerNavButton, activeIndex === 0 && styles.viewerNavButtonDisabled]}
                onPress={() => goTo(activeIndex - 1)}
                disabled={activeIndex === 0}
                accessibilityRole="button"
                accessibilityLabel="Previous memory"
              >
                <Text style={[styles.viewerArrowGlyph, activeIndex === 0 && styles.viewerArrowGlyphDisabled]}>‹</Text>
              </TouchableOpacity>
              <View style={styles.viewerProgressTrack} accessibilityLabel={`Photo ${activeIndex + 1} of ${items.length}; each photo displays for five seconds`}>
                <Animated.View
                  style={[
                    styles.viewerProgressFill,
                    { width: slideProgress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) },
                  ]}
                />
              </View>
              <TouchableOpacity
                style={styles.viewerPlayButton}
                onPress={() => {
                  selectionFeedback();
                  setIsPlaying((playing) => !playing);
                }}
                accessibilityRole="button"
                accessibilityLabel={isPlaying ? 'Pause slideshow' : 'Play slideshow'}
                accessibilityHint="Each photo stays on screen for five seconds"
              >
                <AppIcon name={isPlaying ? 'pause' : 'play'} size={15} color="#FFE9F2" />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.viewerNavButton, activeIndex === items.length - 1 && styles.viewerNavButtonDisabled]}
                onPress={() => goTo(activeIndex + 1)}
                disabled={activeIndex === items.length - 1}
                accessibilityRole="button"
                accessibilityLabel="Next memory"
              >
                <Text style={[styles.viewerArrowGlyph, activeIndex === items.length - 1 && styles.viewerArrowGlyphDisabled]}>›</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export default function GalleryExperience() {
  const { width: screenWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { isLiked, toggleLike, likedIds } = useLikes();
  const [activeFilter, setActiveFilter] = useState<GalleryFilter>('All');
  const [viewer, setViewer] = useState<{ items: GalleryItem[]; initialIndex: number } | null>(null);
  const contentWidth = Math.min(screenWidth, MAX_CONTENT_WIDTH);
  const tileWidth = (contentWidth - 48) / 2;
  const tileHeight = tileWidth * 1.58;

  const filteredItems = useMemo(() => {
    if (activeFilter === 'All') return galleryItems;
    if (activeFilter === 'Loved') return galleryItems.filter((item) => likedIds.photo.includes(item.id));
    return galleryItems.filter((item) => item.category === activeFilter);
  }, [activeFilter, likedIds.photo]);

  const filterCounts = useMemo<Record<GalleryFilter, number>>(() => ({
    All: galleryItems.length,
    Portraits: galleryItems.filter((item) => item.category === 'Portraits').length,
    Together: galleryItems.filter((item) => item.category === 'Together').length,
    Keepsakes: galleryItems.filter((item) => item.category === 'Keepsakes').length,
    Loved: likedIds.photo.length,
  }), [likedIds.photo]);

  const renderItem = useCallback(({ item, index }: ListRenderItemInfo<GalleryItem>) => (
    <GalleryCard
      item={item}
      index={galleryItems.findIndex((galleryItem) => galleryItem.id === item.id)}
      width={tileWidth}
      height={tileHeight}
      liked={isLiked('photo', item.id)}
      onOpen={() => {
        selectionFeedback();
        setViewer({ items: filteredItems, initialIndex: index });
      }}
      onToggleLike={() => toggleLike('photo', item.id)}
    />
  ), [filteredItems, isLiked, tileHeight, tileWidth, toggleLike]);

  const listHeader = (
    <View style={styles.listHeader}>
      <GalleryHeader />
      <SlideshowSection onStart={() => {
        selectionFeedback();
        setViewer({ items: galleryItems, initialIndex: 0 });
      }} />
      <FilterBar activeFilter={activeFilter} onSelect={setActiveFilter} counts={filterCounts} />
    </View>
  );

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor="#120819" />
      <View style={styles.listFrame}>
        <FlatList
          key={activeFilter}
          data={filteredItems}
          numColumns={2}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          extraData={likedIds.photo}
          columnWrapperStyle={styles.gridRow}
          ListHeaderComponent={listHeader}
          ListHeaderComponentStyle={styles.listHeaderContainer}
          ListEmptyComponent={activeFilter === 'Loved' ? <EmptyFavorites onBrowse={() => setActiveFilter('All')} /> : null}
          ListFooterComponent={(
            <View style={styles.listFooter}>
              <CollectionNote />
              <ClosingNote />
            </View>
          )}
          contentContainerStyle={[
            styles.listContent,
            { paddingTop: insets.top + 12, paddingBottom: Math.max(insets.bottom, 12) + 104 },
          ]}
          showsVerticalScrollIndicator={false}
          removeClippedSubviews={false}
          initialNumToRender={8}
          windowSize={5}
          accessibilityLabel="Memory gallery"
        />
      </View>
      {viewer && (
        <PhotoViewer
          items={viewer.items}
          initialIndex={viewer.initialIndex}
          onClose={() => setViewer(null)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#120819',
  },
  listFrame: {
    flex: 1,
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
  },
  listContent: {
    width: '100%',
    paddingHorizontal: 18,
  },
  listHeaderContainer: {
    marginBottom: 18,
  },
  listHeader: {
    gap: 17,
  },
  listFooter: {
    gap: 4,
  },
  headerCard: {
    overflow: 'hidden',
    borderRadius: 26,
    borderWidth: 1,
    borderColor: 'rgba(255, 174, 210, 0.22)',
    padding: 16,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  brandMark: {
    width: 42,
    height: 42,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 124, 178, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 174, 210, 0.42)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandHeart: {
    color: '#FF8AB8',
    fontSize: 21,
    lineHeight: 25,
    fontWeight: '700',
    includeFontPadding: false,
  },
  brandCopy: {
    flex: 1,
    gap: 4,
  },
  eyebrow: {
    color: '#F0AFCB',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.8,
  },
  brandCaption: {
    color: '#C7AABD',
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 1.15,
  },
  memoryCount: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 61,
    height: 54,
    borderRadius: 17,
    backgroundColor: 'rgba(15, 8, 21, 0.32)',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 122, 0.24)',
  },
  memoryCountNumber: {
    color: '#FFD77A',
    fontSize: 18,
    fontWeight: '800',
    lineHeight: 20,
  },
  memoryCountLabel: {
    color: '#E9C7D7',
    fontSize: 7,
    fontWeight: '700',
    letterSpacing: 1,
  },
  headerTitle: {
    color: '#FFF6FA',
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    marginTop: 12,
  },
  headerTitleAccent: {
    color: '#FF8AB8',
    fontStyle: 'italic',
  },
  emotionalLine: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
    marginTop: 8,
  },
  emotionalRule: {
    width: 2,
    borderRadius: 2,
    backgroundColor: '#FF8AB8',
    opacity: 0.85,
  },
  headerSubtitle: {
    flex: 1,
    color: '#EAC8D8',
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
  },
  slideshowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 15,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255, 174, 210, 0.24)',
    backgroundColor: '#27162C',
  },
  slideshowCopy: {
    flex: 1,
    gap: 4,
  },
  slideshowEyebrow: {
    color: '#F0AFCB',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 1.25,
  },
  slideshowTitle: {
    color: '#FFF6FA',
    fontSize: 16,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  slideshowDescription: {
    color: '#C9AFC0',
    fontSize: 10,
    lineHeight: 15,
  },
  slideshowButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 42,
    paddingHorizontal: 11,
    borderRadius: 16,
    backgroundColor: '#F4B0CA',
  },
  slideshowButtonText: {
    color: '#2B122B',
    fontSize: 10,
    fontWeight: '800',
  },
  collectionCard: {
    padding: 17,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(236, 204, 154, 0.26)',
    backgroundColor: '#201724',
  },
  collectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  collectionSeal: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(236, 204, 154, 0.38)',
    backgroundColor: 'rgba(236, 204, 154, 0.09)',
  },
  collectionSealGlyph: {
    color: '#E9CA93',
    fontSize: 19,
  },
  collectionCopy: {
    flex: 1,
    gap: 5,
  },
  collectionEyebrow: {
    color: '#E9CA93',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  collectionTitle: {
    color: '#FFF6FA',
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  collectionDescription: {
    color: '#D1BECD',
    fontSize: 11,
    lineHeight: 17,
    marginTop: 13,
  },
  collectionDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 230, 210, 0.12)',
    marginVertical: 14,
  },
  collectionStats: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  collectionStat: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  collectionStatValue: {
    color: '#F3D8AE',
    fontSize: 16,
    lineHeight: 19,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  collectionStatLabel: {
    color: '#B99FB3',
    fontSize: 7,
    fontWeight: '800',
    letterSpacing: 1,
  },
  collectionStatRule: {
    width: 1,
    height: 26,
    backgroundColor: 'rgba(236, 204, 154, 0.2)',
  },
  filterSection: {
    gap: 12,
  },
  filterHeading: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    color: '#FFF6FA',
    fontSize: 20,
    lineHeight: 25,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    marginTop: 4,
  },
  resultsCount: {
    color: '#C9AFC0',
    fontSize: 11,
    fontWeight: '600',
    paddingBottom: 3,
  },
  filterList: {
    gap: 8,
    paddingVertical: 2,
    paddingRight: 4,
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 214, 232, 0.14)',
    backgroundColor: '#211727',
  },
  filterPillSelected: {
    borderColor: '#FFC0D9',
    backgroundColor: '#F4B0CA',
  },
  filterText: {
    color: '#E9D3E0',
    fontSize: 11,
    fontWeight: '700',
  },
  filterTextSelected: {
    color: '#2B122B',
  },
  filterCount: {
    color: '#CBAFC1',
    fontSize: 9,
    fontWeight: '800',
  },
  filterCountSelected: {
    color: '#75465E',
  },
  gridRow: {
    gap: 12,
    marginBottom: 12,
  },
  photoCard: {
    overflow: 'hidden',
    borderRadius: 23,
    backgroundColor: '#291D2C',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 232, 0.17)',
  },
  photoCardPressable: {
    flex: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  photoCardImage: {
    width: '100%',
    height: '100%',
  },
  photoNumber: {
    position: 'absolute',
    top: 11,
    left: 11,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 13,
    backgroundColor: 'rgba(18, 8, 25, 0.7)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  photoNumberText: {
    color: '#FFF4F9',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  photoCopy: {
    position: 'absolute',
    left: 13,
    right: 11,
    bottom: 13,
  },
  photoCategory: {
    color: '#FFD77A',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 1.3,
    marginBottom: 5,
  },
  photoTitle: {
    color: '#FFF8FB',
    fontSize: 15,
    lineHeight: 19,
    fontWeight: '800',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  photoCaption: {
    color: '#E6D1DC',
    fontSize: 9,
    lineHeight: 13,
    marginTop: 4,
  },
  openStory: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 9,
  },
  openStoryText: {
    color: '#FFE8F1',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 1,
  },
  photoHeartButton: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(18, 8, 25, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(255, 228, 239, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoHeartButtonLiked: {
    backgroundColor: 'rgba(255, 119, 173, 0.92)',
    borderColor: '#FFD9E8',
  },
  photoHeartGlyph: {
    color: '#FFE4EF',
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '700',
    includeFontPadding: false,
  },
  photoHeartGlyphLiked: {
    color: '#40162F',
  },
  emptyState: {
    alignItems: 'center',
    paddingHorizontal: 26,
    paddingVertical: 38,
    borderRadius: 24,
    backgroundColor: '#211727',
    borderWidth: 1,
    borderColor: 'rgba(255, 174, 210, 0.18)',
    marginBottom: 20,
  },
  emptyHeart: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(255, 138, 184, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyHeartGlyph: {
    color: '#FF8AB8',
    fontSize: 24,
    lineHeight: 29,
    fontWeight: '700',
    includeFontPadding: false,
  },
  emptyTitle: {
    color: '#FFF6FA',
    fontSize: 18,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    textAlign: 'center',
  },
  emptyCopy: {
    color: '#CDB6C6',
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 7,
  },
  browseButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 15,
    paddingVertical: 10,
    marginTop: 17,
    borderRadius: 18,
    backgroundColor: '#F4B0CA',
  },
  browseButtonText: {
    color: '#2B122B',
    fontSize: 11,
    fontWeight: '800',
  },
  closingNote: {
    alignItems: 'center',
    paddingTop: 26,
    paddingBottom: 10,
  },
  closingLine: {
    width: 52,
    height: 1,
    backgroundColor: 'rgba(255, 174, 210, 0.3)',
  },
  closingHeart: {
    color: '#FF8AB8',
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
    includeFontPadding: false,
    marginTop: 10,
  },
  closingQuote: {
    color: '#E9D3E0',
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
    marginTop: 4,
  },
  closingSignature: {
    color: '#9F8296',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 1.6,
    marginTop: 8,
  },
  viewerRoot: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 9999,
    elevation: 9999,
    backgroundColor: '#120819',
  },
  viewerInner: {
    flex: 1,
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
  },
  viewerTopBar: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    marginBottom: 8,
  },
  viewerIconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#24172A',
    borderWidth: 1,
    borderColor: 'rgba(255, 226, 239, 0.17)',
  },
  viewerIconButtonLiked: {
    backgroundColor: '#F4B0CA',
  },
  viewerCloseGlyph: {
    color: '#FFF7FB',
    fontSize: 28,
    lineHeight: 32,
    fontWeight: '400',
    includeFontPadding: false,
    marginTop: -2,
  },
  viewerCounter: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  viewerCounterNumber: {
    color: '#FFF6FA',
    fontSize: 15,
    fontWeight: '800',
  },
  viewerCounterDivider: {
    color: '#B99CAF',
    fontSize: 11,
    fontWeight: '700',
  },
  viewerHeartGlyph: {
    color: '#FFE4EF',
    fontSize: 19,
    lineHeight: 23,
    fontWeight: '700',
    includeFontPadding: false,
  },
  viewerHeartGlyphLiked: {
    color: '#40162F',
  },
  viewerPager: {
    flexGrow: 0,
    backgroundColor: '#17101D',
  },
  viewerPage: {
    backgroundColor: '#17101D',
    overflow: 'hidden',
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerImage: {
    width: '100%',
    height: '100%',
  },
  viewerDetails: {
    flex: 1,
    paddingHorizontal: 22,
    paddingTop: 18,
  },
  viewerMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  viewerCategory: {
    color: '#FFD77A',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  swipeHint: {
    color: '#987F92',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 1,
  },
  viewerTitle: {
    color: '#FFF6FA',
    fontSize: 25,
    lineHeight: 31,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    marginTop: 8,
  },
  viewerCaption: {
    color: '#D6C4D0',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 5,
  },
  viewerNavigation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 16,
  },
  viewerNavButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: 'rgba(255, 226, 239, 0.2)',
    backgroundColor: '#24172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerNavButtonDisabled: {
    opacity: 0.8,
  },
  viewerArrowGlyph: {
    color: '#FFE9F2',
    fontSize: 27,
    lineHeight: 30,
    fontWeight: '500',
    includeFontPadding: false,
    marginTop: -2,
  },
  viewerArrowGlyphDisabled: {
    color: '#C7AFC1',
  },
  viewerProgressTrack: {
    flex: 1,
    height: 6,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.15)',
    overflow: 'hidden',
  },
  viewerProgressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: '#F4B0CA',
  },
  viewerPlayButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: 'rgba(255, 226, 239, 0.2)',
    backgroundColor: '#332238',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
