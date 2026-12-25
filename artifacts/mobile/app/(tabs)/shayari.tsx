import TabScene, { useScreenFocused } from '@/components/TabScene';
import SectionSoundtrackBar from '@/components/audio/SectionSoundtrackBar';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  FlatList,
  LayoutChangeEvent,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Reanimated, { scrollTo, useAnimatedRef } from 'react-native-reanimated';
import GlassGradient from '@/components/GlassGradient';
import AppIcon from '@/components/AppIcon';
import * as Haptics from 'expo-haptics';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import type { Shayari } from '@/modules/private-vault/types';
import { usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import { useLettersExperience } from '@/context/LettersExperienceContext';
import { formatReadingProgressSummary } from '@/services/letters/letterExperienceModel';
import { getShayariSignature } from '@/services/letters/shayariSignatures';
import BookmarkButton from '@/components/BookmarkButton';
import LikeButton from '@/components/LikeButton';
import DraggableScrollBar, { DraggableScrollBarHandle } from '@/components/DraggableScrollBar';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';

const { width } = Dimensions.get('window');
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

const ShayariCard = React.memo(function ShayariCard({
  item,
  onPress,
}: {
  item: Shayari;
  onPress: (item: Shayari) => void;
}) {
  const colors = CATEGORY_COLORS[item.category] || CATEGORY_COLORS.default;
  const handlePress = useCallback(() => {
    onPress(item);
  }, [item, onPress]);

  return (
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <GlassGradient colors={colors} style={styles.cardInner}>
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            left: 18,
            right: 18,
            height: 1.5,
            borderRadius: 1,
            backgroundColor: 'rgba(245, 210, 138, 0.34)',
          }}
        />
        <View style={styles.cardHeader}>
          <Text style={styles.cardNum}>#{item.id}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={styles.categoryBadge}>
              <Text style={styles.categoryText}>{item.category}</Text>
            </View>
            <LikeButton kind="shayari" id={item.id} title={item.title} iconSize={14} buttonStyle={styles.cardBookmark} />
            <BookmarkButton
              kind="shayari"
              id={item.id}
              title={item.title}
              iconSize={14}
              buttonStyle={styles.cardBookmark}
            />
          </View>
        </View>
        <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
        <Text style={styles.cardLine} numberOfLines={1}>{item.lines[0]}</Text>
        <Text style={styles.cardLine} numberOfLines={1}>{item.lines[1]}</Text>
        <Text style={styles.tapHint}>Tap to read full shayari →</Text>
      </GlassGradient>
    </Pressable>
  );
});

function ShayariModal({
  item,
  onClose,
  onDisplayed,
}: {
  item: Shayari;
  onClose: () => void;
  onDisplayed: (shayariId: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const colors = CATEGORY_COLORS[item.category] || CATEGORY_COLORS.default;
  const entranceAnim = useRef(new Animated.Value(0)).current;
  const recordedForRef = useRef<number | null>(null);

  useEffect(() => {
    recordedForRef.current = null;
  }, [item.id]);

  const handleReaderLayout = useCallback(() => {
    if (
      item.lines.length > 0 &&
      item.lines.some((line) => line.trim().length > 0) &&
      recordedForRef.current !== item.id
    ) {
      recordedForRef.current = item.id;
      onDisplayed(item.id);
    }
  }, [item.id, item.lines, onDisplayed]);

  useEffect(() => {
    Animated.spring(entranceAnim, {
      toValue: 1,
      friction: 5,
      tension: 180,
      useNativeDriver: true,
    }).start();
  }, [entranceAnim]);

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose}>
      <Animated.View
        style={[
          styles.modalOverlay,
          {
            opacity: entranceAnim,
            transform: [
              {
                scale: entranceAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.90, 1],
                }),
              },
            ],
          },
        ]}
      >
        <LinearGradient
          colors={['#1A0030', '#0D0018']}
          style={[styles.modalContainer, { paddingBottom: insets.bottom + 30 }]}
        >
          <View style={styles.modalHeader}>
            <View style={styles.modalHeaderTopRow}>
              <View style={[styles.categoryBadgeLarge, { backgroundColor: colors[0] }]}>
                <Text numberOfLines={1} style={styles.categoryTextLarge}>{item.category}</Text>
              </View>
              <View style={styles.modalActionsRow}>
                <LikeButton kind="shayari" id={item.id} title={item.title} iconSize={17} buttonStyle={[styles.closeBtn, styles.readerBookmarkButton]} />
                <BookmarkButton
                  kind="shayari"
                  id={item.id}
                  title={item.title}
                  iconSize={17}
                  buttonStyle={[styles.closeBtn, styles.readerBookmarkButton]}
                />
                <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel="Close shayari">
                  <AppIcon name="x" size={22} color="#FF1493" />
                </TouchableOpacity>
              </View>
            </View>
            <View style={styles.modalSoundtrackRow}>
              <SectionSoundtrackBar section="shayari" variant="pill" />
            </View>
          </View>

          <ScrollView
            style={styles.readerScroll}
            contentContainerStyle={styles.readerScrollContent}
            showsVerticalScrollIndicator={false}
            onLayout={handleReaderLayout}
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

            <Text style={styles.modalSignature}>{getShayariSignature(item.id)}</Text>
          </ScrollView>
        </LinearGradient>
      </Animated.View>
    </Modal>
  );
}

const ShayariListHeader = React.memo(function ShayariListHeader({
  totalCount,
  filteredCount,
  search,
  onChangeSearch,
  onClearSearch,
  categories,
  selectedCategory,
  onSelectCategory,
  openedShayariCount,
}: {
  totalCount: number;
  filteredCount: number;
  search: string;
  onChangeSearch: (value: string) => void;
  onClearSearch: () => void;
  categories: string[];
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
  openedShayariCount: number;
}) {
  const progressSummary = useMemo(
    () => formatReadingProgressSummary(openedShayariCount, totalCount || 1550, 'Shayari'),
    [openedShayariCount, totalCount],
  );
  return (
    <View style={styles.header}>
      <View style={styles.mastheadTop}>
        <View style={styles.mastheadBrandRow}>
          <View style={styles.headerIcon}>
            <AppIcon name="book-open" size={16} color="#FFD9A0" />
          </View>
          <Text style={styles.mastheadEyebrow}>VERSES FOR ARYA</Text>
        </View>
        <View style={styles.mastheadCountPill}>
          <Text style={styles.mastheadCountText}>{totalCount} VERSES</Text>
        </View>
      </View>
      <Text style={styles.headerTitle}>
        Shayari <Text style={styles.headerTitleAccent}>for you</Text>
      </Text>
      <Text style={styles.headerSub}>Words from the heart, just for you.</Text>
      <View style={styles.mastheadRule} />
      <View
        style={styles.readingGoalCard}
        accessible
        accessibilityLabel={`${progressSummary.label}, ${progressSummary.percentText} complete`}
      >
        <View style={styles.readingGoalTop}>
          <Text style={styles.readingGoalLabel}>{progressSummary.label}</Text>
          <Text style={styles.readingGoalPct}>{progressSummary.percentText}</Text>
        </View>
        <View style={styles.readingGoalTrack}>
          <View
            style={[
              styles.readingGoalFill,
              { width: `${Math.round(progressSummary.ratio * 100)}%` },
            ]}
          />
        </View>
      </View>
      <View style={styles.searchBox}>
        <AppIcon name="search" size={17} color="#FF8CCB" />
        <TextInput
          value={search}
          onChangeText={onChangeSearch}
          placeholder="Search by title or text"
          placeholderTextColor="#A86491"
          style={styles.searchInput}
          returnKeyType="search"
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={onClearSearch} hitSlop={10}>
            <AppIcon name="x-circle" size={17} color="#FF8CCB" />
          </TouchableOpacity>
        )}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.categoryScroll}
        style={styles.categoryScroller}
      >
        {categories.map((category) => {
          const active = category === selectedCategory;
          return (
            <TouchableOpacity
              key={category}
              onPress={() => onSelectCategory(category)}
              activeOpacity={0.8}
              style={[styles.categoryFilter, active && styles.categoryFilterActive]}
            >
              <Text style={[styles.categoryFilterText, active && styles.categoryFilterTextActive]}>
                {category}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      <View style={{ width: '100%', marginTop: 12 }}>
        <SectionSoundtrackBar section="shayari" />
      </View>
      <Text style={styles.resultCount}>
        {filteredCount} {filteredCount === 1 ? 'shayari' : 'shayaris'} found
      </Text>
    </View>
  );
});

function ShayariScreenContent() {
  const insets = useSafeAreaInsets();
  const { shayariList } = usePrivateContent();
  const { setActiveSection } = useMusicPlayer();
  const { openedShayariIds, recordShayariContentDisplayed } = useLettersExperience();
  const isFocused = useScreenFocused();

  useEffect(() => {
    if (isFocused) {
      setActiveSection('shayari');
    }
  }, [isFocused, setActiveSection]);
  const categories = useMemo(
    () => ['All', ...Array.from(new Set(shayariList.map((item) => item.category)))],
    [shayariList],
  );
  const { tier } = useAdaptivePerformance();
  const [selected, setSelected] = useState<Shayari | null>(null);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [listContentHeight, setListContentHeight] = useState(0);
  const [listViewportHeight, setListViewportHeight] = useState(0);
  const listRef = useAnimatedRef<FlatList<Shayari>>();
  const scrollbarRef = useRef<DraggableScrollBarHandle | null>(null);
  const scrollToOffset = useCallback((offset: number) => {
    listRef.current?.scrollToOffset({ offset, animated: false });
  }, [listRef]);
  // Runs on the UI thread while dragging the scrollbar so the list follows the
  // thumb without waiting for a JS round trip on every frame.
  const scrollToOnUI = useCallback(
    (offset: number) => {
      'worklet';
      scrollTo(listRef, 0, offset, false);
    },
    [listRef],
  );
  const handleListScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollbarRef.current?.setScrollOffset(event.nativeEvent.contentOffset.y);
  }, []);
  const handleListLayout = useCallback((event: LayoutChangeEvent) => {
    const nextHeight = Math.round(event.nativeEvent.layout.height);
    setListViewportHeight((prev) => (Math.abs(prev - nextHeight) < 2 ? prev : nextHeight));
  }, []);
  const handleContentSizeChange = useCallback((_contentWidth: number, height: number) => {
    const nextHeight = Math.round(height);
    setListContentHeight((prev) => (Math.abs(prev - nextHeight) < 2 ? prev : nextHeight));
  }, []);

  const indexedShayari = useMemo(
    () =>
      shayariList.map((item) => ({
        item,
        searchText: `${item.title} ${item.category} ${item.lines.join(' ')}`.toLowerCase(),
      })),
    [shayariList],
  );

  const filteredShayaris = useMemo(() => {
    const query = deferredSearch.trim().toLowerCase();
    const matches: Shayari[] = [];
    for (const entry of indexedShayari) {
      if (selectedCategory !== 'All' && entry.item.category !== selectedCategory) continue;
      if (query && !entry.searchText.includes(query)) continue;
      matches.push(entry.item);
    }
    return matches;
  }, [deferredSearch, indexedShayari, selectedCategory]);

  const handlePress = useCallback((item: Shayari) => {
    if (Platform.OS !== 'web') Haptics.selectionAsync();
    setSelected(item);
  }, []);

  const renderItem = useCallback(({ item }: { item: Shayari }) => (
    <ShayariCard item={item} onPress={handlePress} />
  ), [handlePress]);

  const handleClearSearch = useCallback(() => {
    setSearch('');
  }, []);

  const listContentContainerStyle = useMemo(
    () => [
      styles.listContent,
      {
        paddingTop: Platform.OS === 'web' ? 67 + insets.top : insets.top + 10,
        paddingBottom: insets.bottom + 100 + (Platform.OS === 'web' ? 34 : 0),
      },
    ],
    [insets.bottom, insets.top],
  );

  const listHeader = useMemo(
    () => (
      <ShayariListHeader
        totalCount={shayariList.length}
        filteredCount={filteredShayaris.length}
        search={search}
        onChangeSearch={setSearch}
        onClearSearch={handleClearSearch}
        categories={categories}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        openedShayariCount={openedShayariIds.length}
      />
    ),
    [categories, filteredShayaris.length, handleClearSearch, openedShayariIds.length, search, selectedCategory, shayariList.length],
  );

  const isLowEndAndroid = Platform.OS === 'android' && tier === 'low';

  return (
    <View style={styles.root}>
      <Reanimated.FlatList<Shayari>
        ref={listRef}
        style={styles.list}
        data={filteredShayaris}
        onLayout={handleListLayout}
        onContentSizeChange={handleContentSizeChange}
        onScroll={handleListScroll}
        onMomentumScrollEnd={handleListScroll}
        onScrollEndDrag={handleListScroll}
        scrollEventThrottle={16}
        initialNumToRender={isLowEndAndroid ? 10 : 14}
        maxToRenderPerBatch={isLowEndAndroid ? 12 : 18}
        updateCellsBatchingPeriod={16}
        windowSize={isLowEndAndroid ? 11 : 17}
        removeClippedSubviews={false}
        keyExtractor={(item) => item.id.toString()}
        renderItem={renderItem}
        contentContainerStyle={listContentContainerStyle}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}>
              <AppIcon name="book-open" size={26} color="#F4A8C3" />
            </View>
            <Text style={styles.emptyTitle}>No shayari found</Text>
            <Text style={styles.emptyText}>Try another word or choose a different category.</Text>
          </View>
        }
      />
      {!selected && (
        <DraggableScrollBar
          ref={scrollbarRef}
          contentHeight={listContentHeight}
          viewportHeight={listViewportHeight}
          onScrollTo={scrollToOffset}
          scrollToOnUI={scrollToOnUI}
          accessibilityLabel="Scroll through shayari"
        />
      )}

      {selected && (
        <ShayariModal
          item={selected}
          onClose={() => setSelected(null)}
          onDisplayed={recordShayariContentDisplayed}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0D0018',
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 16,
    gap: 12,
  },
  header: {
    alignItems: 'stretch',
    paddingTop: 18,
    paddingBottom: 6,
    marginBottom: 4,
    paddingHorizontal: 2,
  },
  mastheadTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  mastheadBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  headerIcon: {
    width: 30,
    height: 30,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 205, 130, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 214, 150, 0.30)',
  },
  mastheadEyebrow: {
    color: '#FFD0A6',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.8,
    flexShrink: 1,
  },
  mastheadCountPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 13,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 214, 236, 0.18)',
  },
  mastheadCountText: {
    color: 'rgba(255, 236, 246, 0.78)',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  headerTitle: {
    color: '#FFF8FB',
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    letterSpacing: -0.2,
    marginTop: 12,
  },
  headerTitleAccent: {
    color: '#FFC77D',
    fontStyle: 'italic',
  },
  headerSub: {
    color: 'rgba(255, 236, 246, 0.72)',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
  },
  mastheadRule: {
    height: 1,
    backgroundColor: 'rgba(255, 200, 230, 0.14)',
    marginTop: 12,
  },
  searchBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.045)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 226, 0.20)',
  },
  searchInput: {
    flex: 1,
    color: '#FFE8F0',
    fontSize: 14,
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  categoryScroller: {
    width: '100%',
    marginTop: 14,
  },
  categoryScroll: {
    gap: 8,
    paddingRight: 8,
  },
  categoryFilter: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.045)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 226, 0.18)',
  },
  categoryFilterActive: {
    backgroundColor: 'rgba(214, 150, 72, 0.86)',
    borderColor: 'rgba(255, 226, 180, 0.55)',
  },
  categoryFilterText: {
    color: '#E3C3D6',
    fontSize: 12,
    fontWeight: '700',
  },
  categoryFilterTextActive: {
    color: '#FFFFFF',
  },
  resultCount: {
    color: '#A86491',
    fontSize: 11,
    marginTop: 10,
  },
  card: {
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 206, 160, 0.20)',
    backgroundColor: 'rgba(32, 10, 48, 0.66)',
  },
  cardPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.975 }],
  },
  cardInner: {
    padding: 16,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  cardBookmark: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  cardNum: {
    color: '#FF1493',
    fontWeight: '700',
    fontSize: 12,
  },
  categoryBadge: {
    backgroundColor: 'rgba(255,215,0,0.15)',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,215,0,0.3)',
  },
  categoryText: {
    color: '#FFD700',
    fontSize: 11,
    fontWeight: '600',
  },
  cardTitle: {
    color: '#FFE8F0',
    fontWeight: '700',
    fontSize: 16,
    marginBottom: 8,
  },
  cardLine: {
    color: '#CC88AA',
    fontSize: 13,
    lineHeight: 20,
    fontStyle: 'italic',
  },
  tapHint: {
    color: '#FF1493',
    fontSize: 11,
    marginTop: 8,
    fontWeight: '600',
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,20,147,0.12)',
    marginBottom: 10,
  },
  emptyTitle: {
    color: '#FFD700',
    fontSize: 18,
    fontWeight: '800',
  },
  emptyText: {
    color: '#CC88AA',
    fontSize: 13,
    marginTop: 6,
    textAlign: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContainer: {
    borderRadius: 28,
    padding: 24,
    maxHeight: '85%',
  },
  readerScroll: {
    flexShrink: 1,
    minHeight: 0,
  },
  readerScrollContent: {
    paddingBottom: 8,
  },
  modalHeader: {
    gap: 10,
    marginBottom: 16,
  },
  modalHeaderTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  modalActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  modalSoundtrackRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  categoryBadgeLarge: {
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 20,
    flexShrink: 1,
  },
  categoryTextLarge: {
    color: '#FFD700',
    fontWeight: '700',
    fontSize: 13,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,20,147,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  readerBookmarkButton: {
    backgroundColor: 'rgba(255,20,147,0.12)',
  },
  modalNum: {
    color: '#FF1493',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
  },
  modalTitle: {
    color: '#FFD700',
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 20,
  },
  shayariBox: {
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,20,147,0.2)',
  },
  quoteTop: {
    color: '#FF1493',
    fontSize: 36,
    fontWeight: '900',
    lineHeight: 32,
    marginBottom: 8,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  shayariLine: {
    color: '#FFE0EE',
    fontSize: 15,
    lineHeight: 28,
    fontStyle: 'italic',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  quoteBottom: {
    color: '#FF1493',
    fontSize: 36,
    fontWeight: '900',
    textAlign: 'right',
    lineHeight: 32,
    marginTop: 8,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  modalSignature: {
    color: '#FF69B4',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 20,
  },
  readingGoalCard: {
    width: '100%',
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 20, 147, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 182, 224, 0.25)',
    gap: 6,
  },
  readingGoalTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  readingGoalLabel: {
    color: '#FFE4F0',
    fontSize: 12,
    fontWeight: '700',
  },
  readingGoalPct: {
    color: '#FFD700',
    fontSize: 12,
    fontWeight: '800',
  },
  readingGoalTrack: {
    width: '100%',
    height: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    overflow: 'hidden',
  },
  readingGoalFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: '#FF1493',
  },
});

export default function ShayariScreen() {
  return (
    <TabScene>
      <PrivateContentGate>
        <ShayariScreenContent />
      </PrivateContentGate>
    </TabScene>
  );
}
