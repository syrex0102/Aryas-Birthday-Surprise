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
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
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
import EnvelopeOpening from '@/components/EnvelopeOpening';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';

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
  onPress,
}: {
  letter: LoveLetter;
  preview: string;
  onPress: (letter: LoveLetter) => void;
}) {
  const handlePress = useCallback(() => {
    onPress(letter);
  }, [letter, onPress]);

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
          <Text style={styles.cardNum}>#{letter.id}</Text>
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

function LetterModal({
  letter,
  isSurprise = false,
  onClose,
}: {
  letter: LoveLetter;
  isSurprise?: boolean;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<'opening' | 'reading'>('opening');
  const entranceAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (phase === 'reading') {
      Animated.spring(entranceAnim, {
        toValue: 1,
        friction: 5,
        tension: 180,
        useNativeDriver: true,
      }).start();
    }
  }, [phase, entranceAnim]);

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose}>
      {phase === 'opening' ? (
        /* ── Envelope animation phase ─────────────────────────── */
        <View style={styles.animOverlay}>
          <EnvelopeOpening
            title={letter.title}
            letterNum={letter.id}
            isSurprise={isSurprise}
            onDone={() => {
              if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setPhase('reading');
            }}
          />
        </View>
      ) : (
        /* ── Letter content phase ─────────────────────────────── */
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
            style={[styles.modalContainer, { paddingBottom: insets.bottom + 20 }]}
          >
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderTopRow}>
                <View style={styles.modalHeaderLeft}>
                  <Text style={styles.modalNum}>Letter #{letter.id}</Text>
                  <Text style={styles.modalTitle} numberOfLines={2}>{letter.title}</Text>
                </View>
                <View style={styles.modalActionsRow}>
                  <LikeButton kind="letter" id={letter.id} title={letter.title} iconSize={17} buttonStyle={[styles.closeBtn, styles.readerBookmarkButton]} />
                  <BookmarkButton
                    kind="letter"
                    id={letter.id}
                    title={letter.title}
                    iconSize={17}
                    buttonStyle={[styles.closeBtn, styles.readerBookmarkButton]}
                  />
                  <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel="Close letter">
                    <AppIcon name="x" size={22} color="#FF1493" />
                  </TouchableOpacity>
                </View>
              </View>
              <View style={styles.modalSoundtrackRow}>
                <SectionSoundtrackBar section="letters" variant="pill" />
              </View>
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
                <Text
                  key={i}
                  style={line.trim() === '' ? styles.modalSpacer : styles.modalContent}
                >
                  {line}
                </Text>
              ))}
              <View style={styles.modalFooter}>
                <Text style={styles.modalFooterText}>With all my love</Text>
              </View>
            </ScrollView>
          </LinearGradient>
        </Animated.View>
      )}
    </Modal>
  );
}

function LettersScreenContent() {
  const insets = useSafeAreaInsets();
  const { loveLetters } = usePrivateContent();
  const { setActiveSection } = useMusicPlayer();
  const { tier } = useAdaptivePerformance();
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
  const deferredSearch = useDeferredValue(search);
  const [selected, setSelected] = useState<{ letter: LoveLetter; isSurprise: boolean } | null>(null);
  const [listContentHeight, setListContentHeight] = useState(0);
  const [listViewportHeight, setListViewportHeight] = useState(0);
  const listRef = useAnimatedRef<FlatList<LoveLetter>>();
  const scrollbarRef = useRef<DraggableScrollBarHandle | null>(null);
  const scrollToOffset = useCallback((offset: number) => {
    listRef.current?.scrollToOffset({ offset, animated: false });
  }, []);
  const scrollToOffsetOnUI = useCallback((offset: number) => {
    'worklet';
    scrollTo(listRef, 0, offset, false);
  }, [listRef]);
  const handleListScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollbarRef.current?.setScrollOffset(event.nativeEvent.contentOffset.y);
  }, []);
  const handleListLayout = useCallback((event: LayoutChangeEvent) => {
    setListViewportHeight(event.nativeEvent.layout.height);
  }, []);
  const handleContentSizeChange = useCallback((_contentWidth: number, height: number) => {
    setListContentHeight(height);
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

  const filteredLetters = useMemo(() => {
    const query = deferredSearch.trim().toLowerCase();
    if (!query) return loveLetters;
    const matches: LoveLetter[] = [];
    for (const entry of indexedLetters) {
      if (entry.searchText.includes(query)) matches.push(entry.letter);
    }
    return matches;
  }, [deferredSearch, indexedLetters, loveLetters]);

  useEffect(() => {
    const rawId = Array.isArray(letterId) ? letterId[0] : letterId;
    if (!rawId) return;
    const requested = loveLetters.find((letter) => letter.id === Number(rawId));
    const rawSurprise = Array.isArray(surprise) ? surprise[0] : surprise;
    if (requested) setSelected({ letter: requested, isSurprise: rawSurprise === '1' });
  }, [letterId, loveLetters, surprise]);

  const handlePress = useCallback((letter: LoveLetter, isSurprise = false) => {
    if (Platform.OS !== 'web') Haptics.selectionAsync();
    setSelected({ letter, isSurprise });
  }, []);

  const handleCardPress = useCallback((letter: LoveLetter) => {
    handlePress(letter, false);
  }, [handlePress]);

  const renderItem = useCallback(({ item: letter }: { item: LoveLetter }) => (
    <LetterCard
      letter={letter}
      preview={previewById.get(letter.id) ?? extractLetterPreview(letter.content)}
      onPress={handleCardPress}
    />
  ), [handleCardPress, previewById]);

  const openRandomLetter = () => {
    const pool = filteredLetters.length > 0 ? filteredLetters : loveLetters;
    handlePress(pool[Math.floor(Math.random() * pool.length)], true);
  };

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
        scrollEventThrottle={Platform.OS === 'android' ? 32 : 16}
        initialNumToRender={isLowEndAndroid ? 6 : Platform.OS === 'android' ? 8 : 16}
        maxToRenderPerBatch={isLowEndAndroid ? 6 : Platform.OS === 'android' ? 8 : 24}
        updateCellsBatchingPeriod={isLowEndAndroid ? 40 : Platform.OS === 'android' ? 30 : 15}
        windowSize={isLowEndAndroid ? 4 : Platform.OS === 'android' ? 5 : 7}
        removeClippedSubviews={Platform.OS === 'android'}
        keyExtractor={(letter) => letter.id.toString()}
        numColumns={2}
        columnWrapperStyle={styles.letterRow}
        renderItem={renderItem}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Platform.OS === 'web' ? 67 + insets.top : insets.top + 10,
            paddingBottom: insets.bottom + 100 + (Platform.OS === 'web' ? 34 : 0),
          },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.headerIcon}>
              <AppIcon name="mail" size={24} color="#F4A8C3" />
            </View>
            <Text style={styles.headerTitle}>{loveLetters.length} Love Letters</Text>
            <Text style={styles.headerSub}>Every word written just for you, Arya</Text>
            <View style={styles.searchBox}>
              <AppIcon name="search" size={17} color="#FF8CCB" />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search by title or text"
                placeholderTextColor="#A86491"
                style={styles.searchInput}
                returnKeyType="search"
              />
              {search.length > 0 && (
                <TouchableOpacity onPress={() => setSearch('')} hitSlop={10}>
                  <AppIcon name="x-circle" size={17} color="#FF8CCB" />
                </TouchableOpacity>
              )}
            </View>
            <TouchableOpacity
              style={styles.surpriseButton}
              onPress={openRandomLetter}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Surprise me with a letter"
            >
              <AppIcon name="star" size={15} color="#FFFFFF" />
              <Text style={styles.surpriseButtonText}>Surprise Me With a Letter</Text>
            </TouchableOpacity>
            <View style={{ width: '100%', marginTop: 14 }}>
              <SectionSoundtrackBar section="letters" />
            </View>
            <Text style={styles.resultCount}>
              {filteredLetters.length} {filteredLetters.length === 1 ? 'letter' : 'letters'} found
            </Text>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}>
              <AppIcon name="mail" size={26} color="#F4A8C3" />
            </View>
            <Text style={styles.emptyTitle}>No letter found</Text>
            <Text style={styles.emptyText}>Try another word or let the app surprise you.</Text>
          </View>
        }
      />
      {!selected && (
        <DraggableScrollBar
          ref={scrollbarRef}
          contentHeight={listContentHeight}
          viewportHeight={listViewportHeight}
          onScrollTo={scrollToOffset}
          scrollToOnUI={scrollToOffsetOnUI}
          accessibilityLabel="Scroll through letters"
        />
      )}

      {selected && (
        <LetterModal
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
    alignItems: 'center',
    paddingVertical: 20,
  },
  headerIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,20,147,0.12)',
    marginBottom: 8,
  },
  headerTitle: {
    color: '#FFD700',
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 1,
  },
  headerSub: {
    color: '#CC88AA',
    fontSize: 13,
    marginTop: 4,
    textAlign: 'center',
  },
  searchBox: {
    width: '100%',
    maxWidth: 420,
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255,20,147,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,105,180,0.28)',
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
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,20,147,0.25)',
    backgroundColor: 'transparent',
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
    minHeight: 150,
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
  readerBookmarkButton: {
    backgroundColor: 'rgba(255,20,147,0.12)',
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
  animOverlay: {
    flex: 1,
    backgroundColor: 'rgba(5,0,18,0.96)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '90%',
    minHeight: '65%',
    paddingTop: 8,
  },
  modalHeader: {
    gap: 10,
    paddingHorizontal: 24,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,20,147,0.15)',
  },
  modalHeaderTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  modalHeaderLeft: {
    flex: 1,
    minWidth: 0,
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
  modalNum: {
    color: '#FF1493',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 2,
  },
  modalTitle: {
    color: '#FFD700',
    fontSize: 20,
    fontWeight: '800',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,20,147,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalScroll: {
    flex: 1,
    minHeight: 0,
    paddingHorizontal: 24,
  },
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
  modalContent: {
    color: '#FFE0EE',
    fontSize: 15,
    lineHeight: 26,
  },
  modalSpacer: {
    height: 10,
  },
  modalFooter: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  modalFooterText: {
    color: '#FF69B4',
    fontSize: 16,
    fontWeight: '600',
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
