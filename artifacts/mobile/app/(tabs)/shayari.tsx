import TabScene, { useScreenFocused } from '@/components/TabScene';
import SectionSoundtrackBar from '@/components/audio/SectionSoundtrackBar';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  AppState,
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
import { useRouter, type Href } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import AppIcon from '@/components/AppIcon';
import * as Haptics from 'expo-haptics';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import type { Shayari } from '@/modules/private-vault/types';
import { usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import { useLettersExperience } from '@/context/LettersExperienceContext';
import { formatReadingProgressSummary } from '@/services/letters/letterExperienceModel';
import { getShayariSignature } from '@/services/letters/shayariSignatures';
import {
  useSanctuaryTheme,
  type SanctuaryThemeTokens,
} from '@/services/theme/sanctuaryThemeTokens';
import BookmarkButton from '@/components/BookmarkButton';
import LikeButton from '@/components/LikeButton';
import DraggableScrollBar, { DraggableScrollBarHandle } from '@/components/DraggableScrollBar';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';

const WEB_SHAYARI_CARD_PERF: any =
  Platform.OS === 'web'
    ? {
        contentVisibility: 'auto',
        containIntrinsicSize: '1px 186px',
        contain: 'layout style paint',
        touchAction: 'manipulation',
      }
    : null;
const WEB_SHAYARI_SCROLL_PERF: any =
  Platform.OS === 'web' ? { overscrollBehaviorY: 'contain' } : null;

const CATEGORY_COLORS: Record<string, [string, string]> = {
  Mohabbat: ['rgba(255,20,147,0.20)', 'rgba(255,20,147,0.06)'],
  Ishq: ['rgba(220,20,60,0.20)', 'rgba(220,20,60,0.06)'],
  Husn: ['rgba(255,165,0,0.20)', 'rgba(255,165,0,0.06)'],
  Pyaar: ['rgba(255,105,180,0.20)', 'rgba(255,105,180,0.06)'],
  Yaad: ['rgba(147,112,219,0.20)', 'rgba(147,112,219,0.06)'],
  Ehsaas: ['rgba(64,224,208,0.18)', 'rgba(64,224,208,0.05)'],
  Intezaar: ['rgba(100,149,237,0.20)', 'rgba(100,149,237,0.06)'],
  Wafa: ['rgba(50,205,50,0.18)', 'rgba(50,205,50,0.05)'],
  Jashn: ['rgba(255,215,0,0.20)', 'rgba(255,215,0,0.06)'],
  Dua: ['rgba(255,182,193,0.20)', 'rgba(255,182,193,0.06)'],
  Khwaab: ['rgba(186,85,211,0.20)', 'rgba(186,85,211,0.06)'],
  default: ['rgba(255,20,147,0.15)', 'rgba(255,20,147,0.05)'],
};

const CATEGORY_STRIP_ACCENTS: Record<string, string> = {
  Mohabbat: '#DB2777',
  Ishq: '#E11D48',
  Husn: '#D97706',
  Pyaar: '#EC4899',
  Yaad: '#8B5CF6',
  Ehsaas: '#0D9488',
  Intezaar: '#2563EB',
  Wafa: '#16A34A',
  Jashn: '#CA8A04',
  Dua: '#F43F5E',
  Khwaab: '#A855F7',
  default: '#D92D8A',
};

const ShayariCard = React.memo(function ShayariCard({
  item,
  isLight,
  cardBg,
  cardBorder,
  numColor,
  badgeBg,
  badgeBorder,
  badgeText,
  actionBg,
  actionIconColor,
  titleColor,
  lineColor,
  hintColor,
  onPress,
}: {
  item: Shayari;
  isLight: boolean;
  cardBg: string;
  cardBorder: string;
  numColor: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
  actionBg: string;
  actionIconColor: string;
  titleColor: string;
  lineColor: string;
  hintColor: string;
  onPress: (item: Shayari) => void;
}) {
  const stripColor = CATEGORY_STRIP_ACCENTS[item.category] || CATEGORY_STRIP_ACCENTS.default;
  const handlePress = useCallback(() => {
    onPress(item);
  }, [item, onPress]);

  return (
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: cardBg, borderColor: cardBorder },
        WEB_SHAYARI_CARD_PERF,
        pressed && styles.cardPressed,
      ]}
    >
      <View style={styles.cardInner}>
        <View
          pointerEvents="none"
          style={[
            styles.cardTopAccent,
            { backgroundColor: stripColor, opacity: isLight ? 0.55 : 0.72 },
          ]}
        />
        <View style={styles.cardHeader}>
          <Text style={[styles.cardNum, { color: numColor }]}>#{item.id}</Text>
          <View style={styles.cardActionsCluster}>
            <View
              style={[
                styles.categoryBadge,
                { backgroundColor: badgeBg, borderColor: badgeBorder },
              ]}
            >
              <Text style={[styles.categoryText, { color: badgeText }]}>{item.category}</Text>
            </View>
            <LikeButton
              kind="shayari"
              id={item.id}
              title={item.title}
              iconSize={14}
              inactiveColor={actionIconColor}
              buttonStyle={[styles.cardBookmark, { backgroundColor: actionBg }]}
            />
            <BookmarkButton
              kind="shayari"
              id={item.id}
              title={item.title}
              iconSize={14}
              inactiveColor={actionIconColor}
              buttonStyle={[styles.cardBookmark, { backgroundColor: actionBg }]}
            />
          </View>
        </View>
        <Text style={[styles.cardTitle, { color: titleColor }]} numberOfLines={2}>
          {item.title}
        </Text>
        <Text style={[styles.cardLine, { color: lineColor }]} numberOfLines={1}>
          {item.lines[0]}
        </Text>
        <Text style={[styles.cardLine, { color: lineColor }]} numberOfLines={1}>
          {item.lines[1]}
        </Text>
        <Text style={[styles.tapHint, { color: hintColor }]}>Tap to read full shayari →</Text>
      </View>
    </Pressable>
  );
});

function ShayariModal({
  item,
  theme,
  receiptStatus,
  onClose,
  onDisplayed,
  onCompleted,
}: {
  item: Shayari;
  theme: SanctuaryThemeTokens;
  receiptStatus: 'not_opened' | 'opened' | 'read';
  onClose: () => void;
  onDisplayed: (shayariId: number) => void;
  onCompleted: (shayariId: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const colors = CATEGORY_COLORS[item.category] || CATEGORY_COLORS.default;
  const sheetColors: readonly [string, string] = theme.isLight
    ? ['#FFF9FC', '#F7E9F4']
    : ['#1A0030', '#0D0018'];
  const boxColors: readonly [string, string] = theme.isLight
    ? ['rgba(255, 255, 255, 0.88)', 'rgba(252, 240, 248, 0.84)']
    : colors;
  const entranceAnim = useRef(new Animated.Value(0)).current;
  const recordedForRef = useRef<number | null>(null);
  const completedForRef = useRef<number | null>(null);
  const readTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    recordedForRef.current = null;
    completedForRef.current = null;
  }, [item.id]);

  const markReadOnce = useCallback(() => {
    if (completedForRef.current === item.id) return;
    completedForRef.current = item.id;
    if (readTimerRef.current) {
      clearTimeout(readTimerRef.current);
      readTimerRef.current = null;
    }
    onCompleted(item.id);
  }, [item.id, onCompleted]);

  useEffect(() => {
    if (receiptStatus === 'read') return;
    if (readTimerRef.current) clearTimeout(readTimerRef.current);
    readTimerRef.current = setTimeout(() => {
      if (AppState.currentState === 'active') {
        markReadOnce();
      }
    }, 4000);
    return () => {
      if (readTimerRef.current) {
        clearTimeout(readTimerRef.current);
        readTimerRef.current = null;
      }
    };
  }, [item.id, markReadOnce, receiptStatus]);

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

  const accentColor = theme.isLight ? theme.accentPrimary : '#FF1493';
  const closeBg = theme.isLight ? theme.accentSoftBg : 'rgba(255,20,147,0.15)';

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose}>
      <Animated.View
        style={[
          styles.modalOverlay,
          {
            backgroundColor: theme.surfaceModalBackdrop,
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
          colors={sheetColors}
          style={[
            styles.modalContainer,
            {
              paddingBottom: insets.bottom + 30,
              borderWidth: 1,
              borderColor: theme.borderSubtle,
            },
          ]}
        >
          <View style={styles.modalHeader}>
            <View style={styles.modalHeaderTopRow}>
              <View
                style={[
                  styles.categoryBadgeLarge,
                  {
                    backgroundColor: theme.isLight ? theme.badgeBg : colors[0],
                    borderWidth: theme.isLight ? 1 : 0,
                    borderColor: theme.badgeBorder,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.categoryTextLarge,
                    { color: theme.isLight ? theme.goldAccent : '#FFD700' },
                  ]}
                >
                  {item.category}
                </Text>
              </View>
              <View style={styles.modalActionsRow}>
                <LikeButton
                  kind="shayari"
                  id={item.id}
                  title={item.title}
                  iconSize={17}
                  inactiveColor={theme.isLight ? theme.accentSecondary : '#FFB6D9'}
                  buttonStyle={[styles.closeBtn, { backgroundColor: closeBg }]}
                />
                <BookmarkButton
                  kind="shayari"
                  id={item.id}
                  title={item.title}
                  iconSize={17}
                  inactiveColor={theme.isLight ? theme.accentSecondary : '#FFB6D9'}
                  buttonStyle={[styles.closeBtn, { backgroundColor: closeBg }]}
                />
                <TouchableOpacity
                  onPress={onClose}
                  style={[styles.closeBtn, { backgroundColor: closeBg }]}
                  accessibilityRole="button"
                  accessibilityLabel="Close shayari"
                >
                  <AppIcon name="x" size={22} color={accentColor} />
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
            <Text style={[styles.modalNum, { color: accentColor }]}>Shayari #{item.id}</Text>
            <Text style={[styles.modalTitle, { color: theme.isLight ? theme.textPrimary : '#FFD700' }]}>
              {item.title}
            </Text>

            <LinearGradient
              colors={boxColors}
              style={[
                styles.shayariBox,
                { borderColor: theme.isLight ? theme.borderSubtle : 'rgba(255,20,147,0.2)' },
              ]}
            >
              <Text style={[styles.quoteTop, { color: accentColor }]}>"</Text>
              {item.lines.map((line, i) => (
                <Text
                  key={i}
                  style={[styles.shayariLine, { color: theme.isLight ? theme.textPrimary : '#FFE0EE' }]}
                >
                  {line}
                </Text>
              ))}
              <Text style={[styles.quoteBottom, { color: accentColor }]}>"</Text>
            </LinearGradient>

            <Text style={[styles.modalSignature, { color: theme.isLight ? theme.accentSecondary : '#FF69B4' }]}>
              {getShayariSignature(item.id)}
            </Text>
            <View style={{ alignItems: 'center', marginTop: 14 }}>
              {receiptStatus !== 'read' ? (
                <TouchableOpacity
                  onPress={() => {
                    if (Platform.OS !== 'web') Haptics.selectionAsync();
                    markReadOnce();
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    borderRadius: 18,
                    borderWidth: 1,
                    borderColor: accentColor,
                    backgroundColor: closeBg,
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Mark shayari as read"
                >
                  <AppIcon name="check-circle" size={14} color={accentColor} />
                  <Text style={{ fontSize: 12.5, fontWeight: '700', color: accentColor }}>
                    Mark as Read
                  </Text>
                </TouchableOpacity>
              ) : (
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#34D399' }}>
                  ✓ Marked as Read
                </Text>
              )}
            </View>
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
  onOpenReadingActivity,
  theme,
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
  onOpenReadingActivity: () => void;
  theme: SanctuaryThemeTokens;
}) {
  const progressSummary = useMemo(
    () => formatReadingProgressSummary(openedShayariCount, totalCount || 1550, 'Shayari'),
    [openedShayariCount, totalCount],
  );
  const accentColor = theme.isLight ? theme.accentPrimary : '#FFC77D';
  const eyebrowColor = theme.isLight ? theme.accentSecondary : '#FFD0A6';
  const activeChipBg = theme.isLight ? theme.accentPrimary : 'rgba(214, 150, 72, 0.86)';
  const activeChipBorder = theme.isLight ? theme.accentSecondary : 'rgba(255, 226, 180, 0.55)';
  const activeChipText = theme.isLight ? theme.textOnAccent : '#FFFFFF';
  const chipBg = theme.isLight ? theme.surfaceElevated : 'rgba(255, 255, 255, 0.045)';
  const chipBorder = theme.isLight ? theme.borderSubtle : 'rgba(255, 196, 226, 0.18)';

  return (
    <View style={styles.header}>
      <View style={styles.mastheadTop}>
        <View style={styles.mastheadBrandRow}>
          <View
            style={[
              styles.headerIcon,
              {
                backgroundColor: theme.isLight ? theme.badgeBg : 'rgba(255, 205, 130, 0.14)',
                borderColor: theme.isLight ? theme.badgeBorder : 'rgba(255, 214, 150, 0.30)',
              },
            ]}
          >
            <AppIcon name="book-open" size={16} color={theme.isLight ? theme.goldAccent : '#FFD9A0'} />
          </View>
          <Text style={[styles.mastheadEyebrow, { color: eyebrowColor }]}>VERSES FOR ARYA</Text>
        </View>
        <View
          style={[
            styles.mastheadCountPill,
            {
              backgroundColor: theme.isLight ? theme.surfaceElevated : 'rgba(255, 255, 255, 0.05)',
              borderColor: theme.isLight ? theme.borderSubtle : 'rgba(255, 214, 236, 0.18)',
            },
          ]}
        >
          <Text
            style={[
              styles.mastheadCountText,
              { color: theme.isLight ? theme.textSecondary : 'rgba(255, 236, 246, 0.78)' },
            ]}
          >
            {totalCount} VERSES
          </Text>
        </View>
      </View>
      <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>
        Shayari <Text style={[styles.headerTitleAccent, { color: accentColor }]}>for you</Text>
      </Text>
      <Text style={[styles.headerSub, { color: theme.textSecondary }]}>
        Words from the heart, just for you.
      </Text>
      <View style={[styles.mastheadRule, { backgroundColor: theme.divider }]} />
      <View
        style={[
          styles.readingGoalCard,
          {
            backgroundColor: theme.isLight ? theme.surfaceCard : 'rgba(255, 20, 147, 0.08)',
            borderColor: theme.isLight ? theme.borderSubtle : 'rgba(255, 182, 224, 0.25)',
          },
        ]}
        accessible
        accessibilityLabel={`${progressSummary.label}, ${progressSummary.percentText} complete`}
      >
        <View style={styles.readingGoalTop}>
          <Text style={[styles.readingGoalLabel, { color: theme.textPrimary }]}>
            {progressSummary.label}
          </Text>
          <Text style={[styles.readingGoalPct, { color: theme.goldAccent }]}>
            {progressSummary.percentText}
          </Text>
        </View>
        <View style={[styles.readingGoalTrack, { backgroundColor: theme.isLight ? theme.divider : 'rgba(255, 255, 255, 0.1)' }]}>
          <View
            style={[
              styles.readingGoalFill,
              {
                width: `${Math.round(progressSummary.ratio * 100)}%`,
                backgroundColor: theme.isLight ? theme.accentPrimary : '#FF1493',
              },
            ]}
          />
        </View>
        <TouchableOpacity
          onPress={onOpenReadingActivity}
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel="Open Shayari Reading Activity Dashboard"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: 6,
            paddingTop: 6,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: theme.isLight ? theme.borderSubtle : 'rgba(255, 182, 224, 0.2)',
          }}
        >
          <Text style={{ fontSize: 11.5, fontWeight: '700', color: accentColor }}>
            View Reading Activity & Read Receipts
          </Text>
          <AppIcon name="chevron-right" size={14} color={accentColor} />
        </TouchableOpacity>
      </View>
      <View
        style={[
          styles.searchBox,
          {
            backgroundColor: theme.isLight ? theme.surfaceElevated : 'rgba(255, 255, 255, 0.045)',
            borderColor: theme.surfaceInputBorder,
          },
        ]}
      >
        <AppIcon name="search" size={17} color={theme.isLight ? theme.accentSecondary : '#FF8CCB'} />
        <TextInput
          value={search}
          onChangeText={onChangeSearch}
          placeholder="Search by title or text"
          placeholderTextColor={theme.placeholderText}
          style={[styles.searchInput, { color: theme.textPrimary }]}
          returnKeyType="search"
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={onClearSearch} hitSlop={10}>
            <AppIcon name="x-circle" size={17} color={theme.isLight ? theme.accentPrimary : '#FF8CCB'} />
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
              style={[
                styles.categoryFilter,
                {
                  backgroundColor: active ? activeChipBg : chipBg,
                  borderColor: active ? activeChipBorder : chipBorder,
                },
              ]}
            >
              <Text
                style={[
                  styles.categoryFilterText,
                  { color: active ? activeChipText : theme.textSecondary },
                ]}
              >
                {category}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      <View style={{ width: '100%', marginTop: 12 }}>
        <SectionSoundtrackBar section="shayari" />
      </View>
      <Text style={[styles.resultCount, { color: theme.textMuted }]}>
        {filteredCount} {filteredCount === 1 ? 'shayari' : 'shayaris'} found
      </Text>
    </View>
  );
});

function ShayariScreenContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useSanctuaryTheme();
  const { shayariList } = usePrivateContent();
  const { setActiveSection } = useMusicPlayer();
  const {
    openedShayariIds,
    recordShayariContentDisplayed,
    recordShayariReadCompleted,
    getShayariReceiptStatus,
  } = useLettersExperience();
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
  const listRef = useRef<FlatList<Shayari>>(null);
  const scrollbarRef = useRef<DraggableScrollBarHandle | null>(null);
  const scrollToOffset = useCallback((offset: number) => {
    listRef.current?.scrollToOffset({ offset, animated: false });
  }, []);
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

  const cardPalette = useMemo(
    () =>
      theme.isLight
        ? {
            isLight: true,
            cardBg: 'rgba(255, 251, 254, 0.94)',
            cardBorder: theme.borderSubtle,
            numColor: theme.accentSecondary,
            badgeBg: theme.badgeBg,
            badgeBorder: theme.badgeBorder,
            badgeText: theme.goldAccent,
            actionBg: 'rgba(131, 24, 67, 0.06)',
            actionIconColor: theme.textSecondary,
            titleColor: theme.textPrimary,
            lineColor: theme.textSecondary,
            hintColor: theme.accentPrimary,
          }
        : {
            isLight: false,
            cardBg: 'rgba(32, 10, 48, 0.84)',
            cardBorder: 'rgba(255, 206, 160, 0.20)',
            numColor: '#FF6CB7',
            badgeBg: 'rgba(255,215,0,0.14)',
            badgeBorder: 'rgba(255,215,0,0.28)',
            badgeText: '#F5D28A',
            actionBg: 'rgba(255,255,255,0.06)',
            actionIconColor: 'rgba(255, 220, 236, 0.72)',
            titleColor: '#FFE8F0',
            lineColor: '#DFABC5',
            hintColor: '#FF79BD',
          },
    [theme],
  );

  const renderItem = useCallback(
    ({ item }: { item: Shayari }) => (
      <ShayariCard
        item={item}
        isLight={cardPalette.isLight}
        cardBg={cardPalette.cardBg}
        cardBorder={cardPalette.cardBorder}
        numColor={cardPalette.numColor}
        badgeBg={cardPalette.badgeBg}
        badgeBorder={cardPalette.badgeBorder}
        badgeText={cardPalette.badgeText}
        actionBg={cardPalette.actionBg}
        actionIconColor={cardPalette.actionIconColor}
        titleColor={cardPalette.titleColor}
        lineColor={cardPalette.lineColor}
        hintColor={cardPalette.hintColor}
        onPress={handlePress}
      />
    ),
    [cardPalette, handlePress],
  );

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
        onOpenReadingActivity={() => router.push('/reading-activity?tab=shayari' as Href)}
        theme={theme}
      />
    ),
    [categories, filteredShayaris.length, handleClearSearch, openedShayariIds.length, router, search, selectedCategory, shayariList.length, theme],
  );

  const isLowEndAndroid = Platform.OS === 'android' && tier === 'low';

  return (
    <View style={styles.root}>
      <FlatList<Shayari>
        ref={listRef}
        style={[styles.list, WEB_SHAYARI_SCROLL_PERF]}
        data={filteredShayaris}
        onLayout={handleListLayout}
        onContentSizeChange={handleContentSizeChange}
        onScroll={handleListScroll}
        onMomentumScrollEnd={handleListScroll}
        onScrollEndDrag={handleListScroll}
        scrollEventThrottle={16}
        initialNumToRender={isLowEndAndroid ? 10 : 14}
        maxToRenderPerBatch={isLowEndAndroid ? 10 : 16}
        updateCellsBatchingPeriod={16}
        windowSize={isLowEndAndroid ? 9 : 13}
        removeClippedSubviews={false}
        overScrollMode="never"
        keyExtractor={(item) => item.id.toString()}
        renderItem={renderItem}
        contentContainerStyle={listContentContainerStyle}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <View
              style={[
                styles.emptyIcon,
                { backgroundColor: theme.isLight ? theme.badgeBg : 'rgba(255,20,147,0.12)' },
              ]}
            >
              <AppIcon name="book-open" size={26} color={theme.isLight ? theme.accentSecondary : '#F4A8C3'} />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.isLight ? theme.textPrimary : '#FFD700' }]}>
              No shayari found
            </Text>
            <Text style={[styles.emptyText, { color: theme.isLight ? theme.textSecondary : '#CC88AA' }]}>
              Try another word or choose a different category.
            </Text>
          </View>
        }
      />
      {!selected && (
        <DraggableScrollBar
          ref={scrollbarRef}
          contentHeight={listContentHeight}
          viewportHeight={listViewportHeight}
          onScrollTo={scrollToOffset}
          accessibilityLabel="Scroll through shayari"
        />
      )}

      {selected && (
        <ShayariModal
          item={selected}
          theme={theme}
          receiptStatus={getShayariReceiptStatus(selected.id)}
          onClose={() => setSelected(null)}
          onDisplayed={recordShayariContentDisplayed}
          onCompleted={recordShayariReadCompleted}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: 'transparent',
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
  cardTopAccent: {
    position: 'absolute',
    top: 0,
    left: 18,
    right: 18,
    height: 2,
    borderRadius: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  cardActionsCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
