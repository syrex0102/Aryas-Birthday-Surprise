import TabScene, { useScreenFocused } from '@/components/TabScene';
import SectionSoundtrackBar from '@/components/audio/SectionSoundtrackBar';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  LayoutChangeEvent,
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
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Reanimated, { scrollTo, useAnimatedRef } from 'react-native-reanimated';
import AppIcon from '@/components/AppIcon';
import * as Haptics from 'expo-haptics';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import type { LoveLetter } from '@/modules/private-vault/types';
import { usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import BookmarkButton from '@/components/BookmarkButton';
import LikeButton from '@/components/LikeButton';
import DraggableScrollBar, { DraggableScrollBarHandle } from '@/components/DraggableScrollBar';
import LetterReaderModal from '@/components/LetterReaderModal';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import { useBookmarks } from '@/context/BookmarksContext';
import { useLikes } from '@/context/LikesContext';
import { useLettersExperience } from '@/context/LettersExperienceContext';
import { getLetterThemePalette, type LetterThemeId } from '@/services/letters/letterThemes';
import {
  formatReadingProgressSummary,
  type LetterReadingProgress,
} from '@/services/letters/letterExperienceModel';

type LettersFilterMode = 'all' | 'recent' | 'saved' | 'liked';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const GRID_PADDING = 16;
const GRID_GAP = 12;
const LETTER_CARD_HEIGHT = 186;

function extractLetterPreview(content: string): string {
  const firstBreak = content.indexOf('\n');
  if (firstBreak === -1) return `${content.slice(0, 68)}...`;
  const secondBreak = content.indexOf('\n', firstBreak + 1);
  if (secondBreak === -1) return `${content.slice(0, 68)}...`;
  const thirdBreak = content.indexOf('\n', secondBreak + 1);
  const thirdLine =
    thirdBreak === -1 ? content.slice(secondBreak + 1) : content.slice(secondBreak + 1, thirdBreak);
  return thirdLine.trim() || `${content.slice(0, 68)}...`;
}

const LetterCard = React.memo(function LetterCard({
  letter,
  cardWidth,
  preview,
  themeId,
  progress,
  onPress,
}: {
  letter: LoveLetter;
  cardWidth: number;
  preview: string;
  themeId?: LetterThemeId;
  progress?: LetterReadingProgress;
  onPress: (letter: LoveLetter) => void;
}) {
  const handlePress = useCallback(() => {
    onPress(letter);
  }, [letter, onPress]);

  const progressPct = progress?.completed
    ? 100
    : progress && progress.ratio >= 0.03
      ? Math.round(progress.ratio * 100)
      : 0;
  const customTheme = themeId && themeId !== 'plum' ? getLetterThemePalette(themeId) : null;

  return (
    <Pressable
      style={({ pressed }) => [styles.card, { width: cardWidth, height: LETTER_CARD_HEIGHT }, pressed && styles.cardPressed]}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={`Letter ${letter.id}: ${letter.title}`}
    >
      <View style={[styles.cardGradient, styles.cardSurfaceFast]}>
        {/* Top Row: subtle letter number & spacious actions */}
        <View style={styles.cardTopRow}>
          <View style={styles.cardMetaLeft}>
            <Text style={styles.cardNum}>#{String(letter.id).padStart(2, '0')}</Text>
            {customTheme && (
              <View
                style={[styles.cardThemeDot, { backgroundColor: customTheme.swatchColor }]}
              />
            )}
          </View>
          <View style={styles.cardActions}>
            <LikeButton
              kind="letter"
              id={letter.id}
              title={letter.title}
              iconSize={13}
              inactiveColor="rgba(255, 220, 236, 0.72)"
              buttonStyle={styles.cardActionBtn}
            />
            <BookmarkButton
              kind="letter"
              id={letter.id}
              title={letter.title}
              iconSize={13}
              inactiveColor="rgba(255, 220, 236, 0.72)"
              buttonStyle={styles.cardActionBtn}
            />
          </View>
        </View>

        {/* Wax-seal inspired emblem + optional status pill */}
        <View style={styles.cardEmblemRow}>
          <View style={styles.cardIconRing}>
            <View style={styles.cardIconInner}>
              <AppIcon name="mail" size={14} color="#F7C992" />
            </View>
          </View>
          {progressPct > 0 && (
            <View
              style={[
                styles.cardProgressBadge,
                progressPct === 100 && styles.cardProgressBadgeDone,
              ]}
            >
              <Text
                style={[
                  styles.cardProgressText,
                  progressPct === 100 && styles.cardProgressTextDone,
                ]}
              >
                {progressPct === 100 ? 'READ' : `${progressPct}%`}
              </Text>
            </View>
          )}
        </View>

        {/* Editorial Serif Title & Preview */}
        <View style={styles.cardBody}>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {letter.title}
          </Text>
          <Text style={styles.cardPreview} numberOfLines={3}>
            {preview}
          </Text>
        </View>

        {/* Subtle progress track only when partially read */}
        {progressPct > 0 && progressPct < 100 && (
          <View style={styles.cardMiniProgressTrack}>
            <View style={[styles.cardMiniProgressFill, { width: `${progressPct}%` }]} />
          </View>
        )}
      </View>
    </Pressable>
  );
});

const LettersListHeader = React.memo(function LettersListHeader({
  totalCount,
  filteredCount,
  recentLetters,
  savedCount,
  likedCount,
  filterMode,
  onSelectFilter,
  onOpenLetter,
  readingProgress,
  search,
  onChangeSearch,
  onClearSearch,
  onSurprise,
  openedLettersCount,
}: {
  totalCount: number;
  filteredCount: number;
  recentLetters: LoveLetter[];
  savedCount: number;
  likedCount: number;
  filterMode: LettersFilterMode;
  onSelectFilter: (mode: LettersFilterMode) => void;
  onOpenLetter: (letter: LoveLetter) => void;
  readingProgress: Record<string, LetterReadingProgress>;
  search: string;
  onChangeSearch: (value: string) => void;
  onClearSearch: () => void;
  onSurprise: () => void;
  openedLettersCount: number;
}) {
  const progressSummary = useMemo(
    () => formatReadingProgressSummary(openedLettersCount, totalCount || 1550, 'Letters'),
    [openedLettersCount, totalCount],
  );
  const filters: { id: LettersFilterMode; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: totalCount },
    { id: 'recent', label: 'Recent', count: recentLetters.length },
    { id: 'saved', label: 'Saved', count: savedCount },
    { id: 'liked', label: 'Favorites', count: likedCount },
  ];

  return (
    <View style={styles.header}>
      <View style={styles.mastheadTop}>
        <View style={styles.mastheadBrandRow}>
          <View style={styles.headerIcon}>
            <AppIcon name="mail" size={14} color="#F5D28A" />
          </View>
          <Text style={styles.mastheadEyebrow}>FOR ARYA · PRIVATE COLLECTION</Text>
        </View>
        <View style={styles.mastheadCountPill}>
          <View style={styles.mastheadDot} />
          <Text style={styles.mastheadCountText}>{totalCount} NOTES</Text>
        </View>
      </View>

      <Text style={styles.headerTitle}>
        Love <Text style={styles.headerTitleAccent}>Letters</Text>
      </Text>
      <Text style={styles.headerSub}>Every quiet thought and promise, sealed just for you.</Text>
      <View style={styles.mastheadRule} />

      {/* Refined Keepsake Reading Progress Card */}
      <View
        style={styles.readingGoalCard}
        accessible
        accessibilityLabel={`${progressSummary.label}, ${progressSummary.percentText} complete`}
      >
        <View style={styles.readingGoalTop}>
          <View style={styles.readingGoalLabelRow}>
            <AppIcon name="book-open" size={13} color="#F5D28A" />
            <Text style={styles.readingGoalLabel}>{progressSummary.label}</Text>
          </View>
          <Text style={styles.readingGoalPct}>{progressSummary.percentText}</Text>
        </View>
        <View style={styles.readingGoalTrack}>
          <LinearGradient
            colors={['#F5D28A', '#FF7EB6']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[
              styles.readingGoalFill,
              { width: `${Math.max(progressSummary.ratio > 0 ? 3 : 0, Math.round(progressSummary.ratio * 100))}%` },
            ]}
          />
        </View>
      </View>

      {/* Velvet Search Bar */}
      <View style={styles.searchBox}>
        <AppIcon name="search" size={16} color="#E6A9C6" />
        <TextInput
          value={search}
          onChangeText={onChangeSearch}
          placeholder="Search by title, memory, or phrase..."
          placeholderTextColor="rgba(214, 174, 200, 0.56)"
          style={styles.searchInput}
          returnKeyType="search"
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={onClearSearch} hitSlop={10}>
            <AppIcon name="x-circle" size={16} color="#F5A8CE" />
          </TouchableOpacity>
        )}
      </View>

      {/* Filter Chips with Count Bubbles */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterScroller}
        contentContainerStyle={styles.filterScrollContent}
      >
        {filters.map((chip) => {
          const active = chip.id === filterMode;
          return (
            <TouchableOpacity
              key={chip.id}
              onPress={() => onSelectFilter(chip.id)}
              activeOpacity={0.82}
              style={[styles.filterChip, active && styles.filterChipActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              {active && (
                <LinearGradient
                  pointerEvents="none"
                  colors={['rgba(244, 114, 182, 0.92)', 'rgba(196, 38, 126, 0.92)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[StyleSheet.absoluteFill, { borderRadius: 20 }]}
                />
              )}
              <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                {chip.label}
              </Text>
              <View style={[styles.filterCountBubble, active && styles.filterCountBubbleActive]}>
                <Text style={[styles.filterCountText, active && styles.filterChipTextActive]}>
                  {chip.count}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Sculptural Random Letter CTA */}
      <TouchableOpacity
        onPress={onSurprise}
        activeOpacity={0.86}
        accessibilityRole="button"
        accessibilityLabel="Surprise me with a letter"
        style={styles.surpriseButtonWrap}
      >
        <LinearGradient
          colors={['#EC4899', '#BE185D']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.surpriseButton}
        >
          <AppIcon name="star" size={14} color="#FCE8D5" />
          <Text style={styles.surpriseButtonText}>Surprise Me With a Letter</Text>
          <AppIcon name="chevron-right" size={15} color="rgba(255, 240, 246, 0.85)" />
        </LinearGradient>
      </TouchableOpacity>

      {/* Recently Opened Keepsake Rail */}
      {filterMode === 'all' && search.trim().length === 0 && recentLetters.length > 0 && (
        <View style={styles.recentSection}>
          <View style={styles.recentHeaderRow}>
            <Text style={styles.recentHeading}>✦  RECENTLY OPENED</Text>
            <TouchableOpacity onPress={() => onSelectFilter('recent')}>
              <Text style={styles.recentSeeAll}>View trail →</Text>
            </TouchableOpacity>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.recentRailContent}
          >
            {recentLetters.slice(0, 8).map((item) => {
              const prog = readingProgress[String(item.id)];
              const pct = prog?.completed ? 100 : prog ? Math.round(prog.ratio * 100) : 0;
              return (
                <TouchableOpacity
                  key={item.id}
                  onPress={() => onOpenLetter(item)}
                  activeOpacity={0.84}
                  style={styles.recentMiniCard}
                >
                  <View style={styles.recentMiniTop}>
                    <Text style={styles.recentMiniNum}>#{String(item.id).padStart(2, '0')}</Text>
                    {pct > 0 && (
                      <Text style={styles.recentMiniPct}>
                        {pct === 100 ? 'Read' : `${pct}%`}
                      </Text>
                    )}
                  </View>
                  <Text style={styles.recentMiniTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      <View style={{ width: '100%', marginTop: 14 }}>
        <SectionSoundtrackBar section="letters" />
      </View>

      <View style={styles.resultRow}>
        <Text style={styles.resultEyebrow}>COLLECTION</Text>
        <Text style={styles.resultCount}>
          {filteredCount} {filteredCount === 1 ? 'letter' : 'letters'}
        </Text>
      </View>
    </View>
  );
});

function LettersScreenContent() {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const cardWidth = Math.max(140, Math.floor((screenWidth - GRID_PADDING * 2 - GRID_GAP) / 2));

  const { loveLetters } = usePrivateContent();
  const { setActiveSection } = useMusicPlayer();
  const { tier } = useAdaptivePerformance();
  const { bookmarkedIds } = useBookmarks();
  const { likedIds } = useLikes();
  const { recentlyOpened, themesByLetterId, readingProgress, openedLetterIds } =
    useLettersExperience();
  const isFocused = useScreenFocused();

  useEffect(() => {
    if (isFocused) {
      setActiveSection('letters');
    }
  }, [isFocused, setActiveSection]);

  const { letterId, surprise } = useLocalSearchParams<{
    letterId?: string | string[];
    surprise?: string | string[];
  }>();
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<LettersFilterMode>('all');
  const deferredSearch = useDeferredValue(search);
  const [selected, setSelected] = useState<{ letter: LoveLetter; isSurprise: boolean } | null>(null);
  const [listContentHeight, setListContentHeight] = useState(0);
  const [listViewportHeight, setListViewportHeight] = useState(0);
  const listRef = useAnimatedRef<FlatList<LoveLetter>>();
  const scrollbarRef = useRef<DraggableScrollBarHandle | null>(null);
  const scrollToOffset = useCallback(
    (offset: number) => {
      listRef.current?.scrollToOffset({ offset, animated: false });
    },
    [listRef],
  );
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

  const indexedLetters = useMemo(
    () =>
      loveLetters.map((letter) => ({
        letter,
        preview: extractLetterPreview(letter.content),
        searchText: `${letter.title}\n${letter.content}`.toLowerCase(),
      })),
    [loveLetters],
  );

  const previewById = useMemo(() => {
    const map = new Map<number, string>();
    for (const entry of indexedLetters) {
      map.set(entry.letter.id, entry.preview);
    }
    return map;
  }, [indexedLetters]);

  const letterById = useMemo(() => {
    const map = new Map<number, LoveLetter>();
    for (const letter of loveLetters) {
      map.set(letter.id, letter);
    }
    return map;
  }, [loveLetters]);

  const recentLetters = useMemo(() => {
    const resolved: LoveLetter[] = [];
    for (const entry of recentlyOpened) {
      const found = letterById.get(entry.id);
      if (found) resolved.push(found);
    }
    return resolved;
  }, [letterById, recentlyOpened]);

  const savedSet = useMemo(() => new Set(bookmarkedIds.letter), [bookmarkedIds.letter]);
  const likedSet = useMemo(() => new Set(likedIds.letter), [likedIds.letter]);

  const filteredLetters = useMemo(() => {
    const query = deferredSearch.trim().toLowerCase();
    let pool: LoveLetter[] = loveLetters;
    if (filterMode === 'recent') {
      pool = recentLetters;
    } else if (filterMode === 'saved') {
      pool = loveLetters.filter((letter) => savedSet.has(letter.id));
    } else if (filterMode === 'liked') {
      pool = loveLetters.filter((letter) => likedSet.has(letter.id));
    }

    if (!query) return pool;
    const allowedIds = filterMode === 'all' ? null : new Set(pool.map((letter) => letter.id));
    const matches: LoveLetter[] = [];
    for (const entry of indexedLetters) {
      if (allowedIds && !allowedIds.has(entry.letter.id)) continue;
      if (entry.searchText.includes(query)) matches.push(entry.letter);
    }
    if (filterMode === 'recent') {
      const matchSet = new Set(matches.map((item) => item.id));
      return recentLetters.filter((item) => matchSet.has(item.id));
    }
    return matches;
  }, [deferredSearch, filterMode, indexedLetters, likedSet, loveLetters, recentLetters, savedSet]);

  useEffect(() => {
    const rawId = Array.isArray(letterId) ? letterId[0] : letterId;
    if (!rawId) return;
    const requested = loveLetters.find((letter) => letter.id === Number(rawId));
    const rawSurprise = Array.isArray(surprise) ? surprise[0] : surprise;
    if (requested) setSelected({ letter: requested, isSurprise: rawSurprise === '1' });
  }, [letterId, loveLetters, surprise]);

  const handlePress = useCallback((letter: LoveLetter, isSurprise = false) => {
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync().catch(() => undefined);
    }
    setSelected((current) => (current ? current : { letter, isSurprise }));
  }, []);

  const handleCardPress = useCallback(
    (letter: LoveLetter) => {
      handlePress(letter, false);
    },
    [handlePress],
  );

  const renderItem = useCallback(
    ({ item: letter }: { item: LoveLetter }) => (
      <LetterCard
        letter={letter}
        cardWidth={cardWidth}
        preview={previewById.get(letter.id) ?? extractLetterPreview(letter.content)}
        themeId={themesByLetterId[String(letter.id)]}
        progress={readingProgress[String(letter.id)]}
        onPress={handleCardPress}
      />
    ),
    [cardWidth, handleCardPress, previewById, readingProgress, themesByLetterId],
  );

  const openRandomLetter = useCallback(() => {
    const pool = filteredLetters.length > 0 ? filteredLetters : loveLetters;
    handlePress(pool[Math.floor(Math.random() * pool.length)], true);
  }, [filteredLetters, handlePress, loveLetters]);

  const handleClearSearch = useCallback(() => {
    setSearch('');
  }, []);

  const listContentContainerStyle = useMemo(
    () => [
      styles.scrollContent,
      {
        paddingTop: Platform.OS === 'web' ? 67 + insets.top : insets.top + 10,
        paddingBottom: insets.bottom + 104 + (Platform.OS === 'web' ? 34 : 0),
      },
    ],
    [insets.bottom, insets.top],
  );

  const listHeader = useMemo(
    () => (
      <LettersListHeader
        totalCount={loveLetters.length}
        filteredCount={filteredLetters.length}
        recentLetters={recentLetters}
        savedCount={bookmarkedIds.letter.length}
        likedCount={likedIds.letter.length}
        filterMode={filterMode}
        onSelectFilter={setFilterMode}
        onOpenLetter={handleCardPress}
        readingProgress={readingProgress}
        openedLettersCount={openedLetterIds.length}
        search={search}
        onChangeSearch={setSearch}
        onClearSearch={handleClearSearch}
        onSurprise={openRandomLetter}
      />
    ),
    [
      bookmarkedIds.letter.length,
      filterMode,
      filteredLetters.length,
      handleCardPress,
      handleClearSearch,
      likedIds.letter.length,
      loveLetters.length,
      openRandomLetter,
      openedLetterIds.length,
      readingProgress,
      recentLetters,
      search,
    ],
  );

  const emptyMessage = useMemo(() => {
    if (deferredSearch.trim().length > 0) {
      return {
        title: 'No matching letter',
        text: 'Try another keyword or clear your search filter.',
      };
    }
    if (filterMode === 'recent') {
      return {
        title: 'No recently opened letters yet',
        text: 'Open any letter to keep your recent reading trail here.',
      };
    }
    if (filterMode === 'saved') {
      return {
        title: 'No bookmarked letters yet',
        text: 'Tap the bookmark icon on any letter to save it here.',
      };
    }
    if (filterMode === 'liked') {
      return {
        title: 'No favorite letters yet',
        text: 'Tap the heart icon on any letter to keep it among favorites.',
      };
    }
    return {
      title: 'No letter found',
      text: 'Try another word or let the app surprise you.',
    };
  }, [deferredSearch, filterMode]);

  const isLowEndAndroid = Platform.OS === 'android' && tier === 'low';

  return (
    <View style={styles.root}>
      <Reanimated.FlatList<LoveLetter>
        ref={listRef}
        style={styles.list}
        data={filteredLetters}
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
        keyExtractor={(letter) => letter.id.toString()}
        numColumns={2}
        columnWrapperStyle={styles.letterRow}
        renderItem={renderItem}
        contentContainerStyle={listContentContainerStyle}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}>
              <AppIcon name="mail" size={26} color="#F5D28A" />
            </View>
            <Text style={styles.emptyTitle}>{emptyMessage.title}</Text>
            <Text style={styles.emptyText}>{emptyMessage.text}</Text>
            {(filterMode !== 'all' || search.length > 0) && (
              <TouchableOpacity
                onPress={() => {
                  setFilterMode('all');
                  setSearch('');
                }}
                style={styles.emptyResetBtn}
              >
                <Text style={styles.emptyResetText}>Show All Letters</Text>
              </TouchableOpacity>
            )}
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
          accessibilityLabel="Scroll through letters"
        />
      )}

      {selected && (
        <LetterReaderModal
          letter={selected.letter}
          isSurprise={selected.isSurprise}
          onClose={() => setSelected(null)}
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
  scrollContent: {
    paddingHorizontal: GRID_PADDING,
  },
  header: {
    alignItems: 'stretch',
    paddingTop: 18,
    paddingBottom: 10,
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
    width: 28,
    height: 28,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(245, 210, 138, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.32)',
  },
  mastheadEyebrow: {
    color: '#FFB8D3',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.8,
    flexShrink: 1,
  },
  mastheadCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.24)',
  },
  mastheadDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#F5D28A',
  },
  mastheadCountText: {
    color: 'rgba(255, 240, 224, 0.85)',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.2,
    fontVariant: ['tabular-nums'],
  },
  headerTitle: {
    color: '#FFF8FB',
    fontSize: 36,
    lineHeight: 42,
    fontWeight: '700',
    fontFamily: SERIF,
    letterSpacing: -0.3,
    marginTop: 12,
  },
  headerTitleAccent: {
    color: '#FF8AB8',
    fontStyle: 'italic',
  },
  headerSub: {
    color: 'rgba(255, 232, 244, 0.72)',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
    fontStyle: 'italic',
  },
  mastheadRule: {
    height: 1,
    backgroundColor: 'rgba(245, 210, 138, 0.16)',
    marginTop: 12,
  },
  readingGoalCard: {
    width: '100%',
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 16,
    backgroundColor: 'rgba(42, 12, 54, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.18)',
    gap: 8,
  },
  readingGoalTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  readingGoalLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  readingGoalLabel: {
    color: '#FCEEF5',
    fontSize: 12,
    fontWeight: '700',
  },
  readingGoalPct: {
    color: '#F5D28A',
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  readingGoalTrack: {
    width: '100%',
    height: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    overflow: 'hidden',
  },
  readingGoalFill: {
    height: '100%',
    borderRadius: 999,
  },
  searchBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 206, 232, 0.18)',
  },
  searchInput: {
    flex: 1,
    color: '#FFF2F8',
    fontSize: 13.5,
    paddingVertical: 11,
    paddingHorizontal: 10,
  },
  filterScroller: {
    width: '100%',
    marginTop: 12,
  },
  filterScrollContent: {
    gap: 8,
    paddingHorizontal: 1,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingLeft: 13,
    paddingRight: 8,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.045)',
    borderWidth: 1,
    borderColor: 'rgba(255, 210, 234, 0.16)',
    overflow: 'hidden',
  },
  filterChipActive: {
    borderColor: 'rgba(255, 214, 238, 0.48)',
  },
  filterChipText: {
    color: '#F2CFE0',
    fontSize: 12,
    fontWeight: '700',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  filterCountBubble: {
    minWidth: 22,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  filterCountBubbleActive: {
    backgroundColor: 'rgba(24, 6, 36, 0.34)',
  },
  filterCountText: {
    color: 'rgba(255, 218, 236, 0.74)',
    fontSize: 10,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  surpriseButtonWrap: {
    marginTop: 12,
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 224, 200, 0.32)',
  },
  surpriseButton: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  surpriseButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  recentSection: {
    width: '100%',
    marginTop: 16,
  },
  recentHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 9,
    paddingHorizontal: 2,
  },
  recentHeading: {
    color: '#F5D28A',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.6,
  },
  recentSeeAll: {
    color: '#FF9AC8',
    fontSize: 11.5,
    fontWeight: '700',
  },
  recentRailContent: {
    gap: 10,
  },
  recentMiniCard: {
    width: 152,
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(54, 16, 62, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.22)',
  },
  recentMiniTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 5,
  },
  recentMiniNum: {
    color: '#F5D28A',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    fontVariant: ['tabular-nums'],
  },
  recentMiniPct: {
    color: '#FF9AC8',
    fontSize: 9.5,
    fontWeight: '800',
  },
  recentMiniTitle: {
    color: '#FFF3E8',
    fontSize: 13,
    fontFamily: SERIF,
    fontWeight: '700',
    lineHeight: 17,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
    marginBottom: 6,
    paddingHorizontal: 2,
  },
  resultEyebrow: {
    color: 'rgba(245, 210, 138, 0.78)',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.8,
  },
  resultCount: {
    color: 'rgba(232, 198, 220, 0.68)',
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  letterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: GRID_GAP,
  },
  card: {
    height: 194,
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.16)',
    backgroundColor: '#1B0728',
    marginBottom: 12,
  },
  cardPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.975 }],
  },
  cardGradient: {
    flex: 1,
    paddingHorizontal: 13,
    paddingTop: 12,
    paddingBottom: 13,
    justifyContent: 'space-between',
  },
  cardSurfaceFast: {
    backgroundColor: '#250A35',
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  cardMetaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardNum: {
    color: '#F5D28A',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    fontVariant: ['tabular-nums'],
  },
  cardThemeDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.5)',
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  cardActionBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 216, 236, 0.14)',
  },
  cardEmblemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  cardIconRing: {
    width: 34,
    height: 34,
    borderRadius: 17,
    padding: 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.34)',
    backgroundColor: 'rgba(245, 210, 138, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardIconInner: {
    width: '100%',
    height: '100%',
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(138, 30, 82, 0.45)',
  },
  cardProgressBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 9,
    backgroundColor: 'rgba(255, 138, 184, 0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 138, 184, 0.32)',
  },
  cardProgressBadgeDone: {
    backgroundColor: 'rgba(245, 210, 138, 0.14)',
    borderColor: 'rgba(245, 210, 138, 0.36)',
  },
  cardProgressText: {
    color: '#FFB4D4',
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.7,
    fontVariant: ['tabular-nums'],
  },
  cardProgressTextDone: {
    color: '#F5D28A',
  },
  cardBody: {
    flex: 1,
    justifyContent: 'flex-end',
    gap: 5,
    marginTop: 8,
  },
  cardTitle: {
    color: '#FFF2E0',
    fontFamily: SERIF,
    fontWeight: '700',
    fontSize: 14.5,
    lineHeight: 19,
  },
  cardPreview: {
    color: 'rgba(226, 198, 218, 0.72)',
    fontSize: 11,
    lineHeight: 15.5,
  },
  cardMiniProgressTrack: {
    width: '100%',
    height: 2.5,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    marginTop: 8,
    overflow: 'hidden',
  },
  cardMiniProgressFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: '#F5D28A',
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 50,
    paddingHorizontal: 24,
  },
  emptyIcon: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(245, 210, 138, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.28)',
    marginBottom: 12,
  },
  emptyTitle: {
    color: '#FFF2E0',
    fontFamily: SERIF,
    fontSize: 19,
    fontWeight: '700',
  },
  emptyText: {
    color: 'rgba(226, 198, 218, 0.74)',
    fontSize: 13,
    marginTop: 6,
    textAlign: 'center',
    lineHeight: 19,
  },
  emptyResetBtn: {
    marginTop: 16,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(244, 114, 182, 0.20)',
    borderWidth: 1,
    borderColor: 'rgba(255, 190, 224, 0.38)',
  },
  emptyResetText: {
    color: '#FFF2F8',
    fontSize: 12.5,
    fontWeight: '700',
  },
});

export default function LettersScreen() {
  return (
    <TabScene>
      <PrivateContentGate>
        <LettersScreenContent />
      </PrivateContentGate>
    </TabScene>
  );
}
