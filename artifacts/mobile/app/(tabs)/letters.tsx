import TabScene, { useScreenFocused } from '@/components/TabScene';
import SectionSoundtrackBar from '@/components/audio/SectionSoundtrackBar';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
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
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Reanimated, { scrollTo, useAnimatedRef } from 'react-native-reanimated';
import GlassGradient from '@/components/GlassGradient';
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

const { width } = Dimensions.get('window');
const CARD_WIDTH = (width - 56) / 2;

function extractLetterPreview(content: string): string {
  const firstBreak = content.indexOf('\n');
  if (firstBreak === -1) return `${content.slice(0, 60)}...`;
  const secondBreak = content.indexOf('\n', firstBreak + 1);
  if (secondBreak === -1) return `${content.slice(0, 60)}...`;
  const thirdBreak = content.indexOf('\n', secondBreak + 1);
  const thirdLine = thirdBreak === -1 ? content.slice(secondBreak + 1) : content.slice(secondBreak + 1, thirdBreak);
  return thirdLine || `${content.slice(0, 60)}...`;
}

const LetterCard = React.memo(function LetterCard({
  letter,
  preview,
  themeId,
  progress,
  onPress,
}: {
  letter: LoveLetter;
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
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      onPress={handlePress}
    >
      <GlassGradient
        colors={['rgba(255,20,147,0.18)', 'rgba(70,6,92,0.72)']}
        style={styles.cardGradient}
      >
        <View style={styles.cardTopRow}>
          <View style={styles.cardMetaLeft}>
            <Text style={styles.cardNum}>#{letter.id}</Text>
            {customTheme && (
              <View
                style={[styles.cardThemeDot, { backgroundColor: customTheme.swatchColor }]}
              />
            )}
            {progressPct > 0 && (
              <View style={styles.cardProgressBadge}>
                <Text style={styles.cardProgressText}>
                  {progressPct === 100 ? 'Read' : `${progressPct}%`}
                </Text>
              </View>
            )}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <LikeButton kind="letter" id={letter.id} title={letter.title} iconSize={14} buttonStyle={styles.cardBookmark} />
            <BookmarkButton
              kind="letter"
              id={letter.id}
              title={letter.title}
              iconSize={14}
              buttonStyle={styles.cardBookmark}
            />
          </View>
        </View>
        <View style={styles.cardIcon}>
          <AppIcon name="mail" size={18} color="#F4A8C3" />
        </View>
        <Text style={styles.cardTitle} numberOfLines={2}>{letter.title}</Text>
        <Text style={styles.cardPreview} numberOfLines={2}>
          {preview}
        </Text>
      </GlassGradient>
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
            <AppIcon name="mail" size={16} color="#FFB6D8" />
          </View>
          <Text style={styles.mastheadEyebrow}>FOR ARYA · PRIVATE NOTES</Text>
        </View>
        <View style={styles.mastheadCountPill}>
          <Text style={styles.mastheadCountText}>{totalCount} LETTERS</Text>
        </View>
      </View>
      <Text style={styles.headerTitle}>
        Love <Text style={styles.headerTitleAccent}>Letters</Text>
      </Text>
      <Text style={styles.headerSub}>Every word written just for you, Arya.</Text>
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
              <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                {chip.label} ({chip.count})
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <TouchableOpacity
        style={styles.surpriseButton}
        onPress={onSurprise}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Surprise me with a letter"
      >
        <AppIcon name="star" size={15} color="#FFFFFF" />
        <Text style={styles.surpriseButtonText}>Surprise Me With a Letter</Text>
      </TouchableOpacity>

      {filterMode === 'all' && search.trim().length === 0 && recentLetters.length > 0 && (
        <View style={styles.recentSection}>
          <View style={styles.recentHeaderRow}>
            <Text style={styles.recentHeading}>Recently Opened</Text>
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
                  activeOpacity={0.85}
                  style={styles.recentMiniCard}
                >
                  <View style={styles.recentMiniTop}>
                    <Text style={styles.recentMiniNum}>#{item.id}</Text>
                    {pct > 0 && (
                      <Text style={styles.recentMiniPct}>
                        {pct === 100 ? 'Done' : `${pct}%`}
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
      <Text style={styles.resultCount}>
        {filteredCount} {filteredCount === 1 ? 'letter' : 'letters'} found
      </Text>
    </View>
  );
});

function LettersScreenContent() {
  const insets = useSafeAreaInsets();
  const { loveLetters } = usePrivateContent();
  const { setActiveSection } = useMusicPlayer();
  const { tier } = useAdaptivePerformance();
  const { bookmarkedIds } = useBookmarks();
  const { likedIds } = useLikes();
  const { recentlyOpened, themesByLetterId, readingProgress, openedLetterIds } = useLettersExperience();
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
    // Guard against rapid double-taps resetting an in-progress envelope opening sequence
    setSelected((current) => (current ? current : { letter, isSurprise }));
  }, []);

  const handleCardPress = useCallback((letter: LoveLetter) => {
    handlePress(letter, false);
  }, [handlePress]);

  const renderItem = useCallback(({ item: letter }: { item: LoveLetter }) => (
    <LetterCard
      letter={letter}
      preview={previewById.get(letter.id) ?? extractLetterPreview(letter.content)}
      themeId={themesByLetterId[String(letter.id)]}
      progress={readingProgress[String(letter.id)]}
      onPress={handleCardPress}
    />
  ), [handleCardPress, previewById, readingProgress, themesByLetterId]);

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
        paddingBottom: insets.bottom + 100 + (Platform.OS === 'web' ? 34 : 0),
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
        scrollEventThrottle={32}
        initialNumToRender={isLowEndAndroid ? 6 : 8}
        maxToRenderPerBatch={isLowEndAndroid ? 6 : 8}
        updateCellsBatchingPeriod={32}
        windowSize={isLowEndAndroid ? 5 : 7}
        removeClippedSubviews={Platform.OS === 'android'}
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
              <AppIcon name="mail" size={26} color="#F4A8C3" />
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
    paddingHorizontal: 16,
  },
  header: {
    alignItems: 'stretch',
    paddingTop: 18,
    paddingBottom: 12,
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
    backgroundColor: 'rgba(255, 120, 180, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 176, 214, 0.30)',
  },
  mastheadEyebrow: {
    color: '#FFB8D3',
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
    color: '#FF8AB8',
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
  surpriseButton: {
    marginTop: 12,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FF1493',
    shadowColor: '#FF1493',
    shadowOpacity: 0.45,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  surpriseButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  filterScroller: {
    width: '100%',
    marginTop: 12,
  },
  filterScrollContent: {
    gap: 8,
    paddingHorizontal: 2,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.045)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 226, 0.18)',
  },
  filterChipActive: {
    backgroundColor: 'rgba(255, 100, 170, 0.88)',
    borderColor: 'rgba(255, 214, 238, 0.55)',
  },
  filterChipText: {
    color: '#E3C3D6',
    fontSize: 12,
    fontWeight: '700',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  recentSection: {
    width: '100%',
    marginTop: 14,
  },
  recentHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  recentHeading: {
    color: '#FFD700',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  recentSeeAll: {
    color: '#FF8CCB',
    fontSize: 12,
    fontWeight: '700',
  },
  recentRailContent: {
    gap: 10,
  },
  recentMiniCard: {
    width: 148,
    padding: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,20,147,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,215,0,0.24)',
  },
  recentMiniTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  recentMiniNum: {
    color: '#FF8CCB',
    fontSize: 11,
    fontWeight: '700',
  },
  recentMiniPct: {
    color: '#FFD700',
    fontSize: 10,
    fontWeight: '800',
  },
  recentMiniTitle: {
    color: '#FFE8F0',
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 16,
  },
  cardMetaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  cardThemeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.45)',
  },
  cardProgressBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 8,
    backgroundColor: 'rgba(255,215,0,0.16)',
  },
  cardProgressText: {
    color: '#FFD700',
    fontSize: 9.5,
    fontWeight: '800',
  },
  emptyResetBtn: {
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 18,
    backgroundColor: 'rgba(255,20,147,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255,105,180,0.4)',
  },
  emptyResetText: {
    color: '#FFE8F0',
    fontSize: 12,
    fontWeight: '700',
  },
  resultCount: {
    color: '#A86491',
    fontSize: 11,
    marginTop: 10,
  },
  letterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  card: {
    width: CARD_WIDTH,
    height: 184,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.20)',
    backgroundColor: 'rgba(32, 10, 48, 0.72)',
    marginBottom: 12,
    elevation: 0,
    shadowOpacity: 0,
  },
  cardPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.97 }],
  },
  cardGradient: {
    flex: 1,
    padding: 14,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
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
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 6,
  },
  cardIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,20,147,0.12)',
    marginBottom: 8,
  },
  cardTitle: {
    color: '#FFD700',
    fontWeight: '700',
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 6,
  },
  cardPreview: {
    color: '#CC88AA',
    fontSize: 11,
    lineHeight: 16,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 46,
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
    color: '#F5D28A',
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
    backgroundColor: '#FF5FA5',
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
