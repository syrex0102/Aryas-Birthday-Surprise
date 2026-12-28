import TabScene, { useScreenFocused } from '@/components/TabScene';
import SectionSoundtrackBar from '@/components/audio/SectionSoundtrackBar';
import LetterReaderModal from '@/components/LetterReaderModal';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, Modal, NativeScrollEvent, NativeSyntheticEvent, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import GlassGradient from '@/components/GlassGradient';
import AppIcon from '@/components/AppIcon';
import { useBookmarks, BookmarkKind } from '@/context/BookmarksContext';
import BookmarkButton from '@/components/BookmarkButton';
import LikeButton from '@/components/LikeButton';
import DraggableScrollBar, { DraggableScrollBarHandle } from '@/components/DraggableScrollBar';
import PillSegmentedTabs, { SECTION_TAB_PALETTES } from '@/components/ui/PillSegmentedTabs';
import { getShayariSignature } from '@/services/letters/shayariSignatures';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import type { LoveLetter, Shayari } from '@/modules/private-vault/types';
import { usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';

const CATEGORY_COLORS: Record<string, [string, string]> = {
  Mohabbat: ['rgba(255,20,147,0.25)', 'rgba(255,20,147,0.08)'], Ishq: ['rgba(220,20,60,0.25)', 'rgba(220,20,60,0.08)'],
  Husn: ['rgba(255,165,0,0.25)', 'rgba(255,165,0,0.08)'], Pyaar: ['rgba(255,105,180,0.25)', 'rgba(255,105,180,0.08)'],
  Yaad: ['rgba(147,112,219,0.25)', 'rgba(147,112,219,0.08)'], Ehsaas: ['rgba(64,224,208,0.2)', 'rgba(64,224,208,0.05)'],
  Intezaar: ['rgba(100,149,237,0.25)', 'rgba(100,149,237,0.08)'], Wafa: ['rgba(50,205,50,0.2)', 'rgba(50,205,50,0.05)'],
  Jashn: ['rgba(255,215,0,0.25)', 'rgba(255,215,0,0.08)'], Dua: ['rgba(255,182,193,0.25)', 'rgba(255,182,193,0.08)'],
  Khwaab: ['rgba(186,85,211,0.25)', 'rgba(186,85,211,0.08)'], default: ['rgba(255,20,147,0.15)', 'rgba(255,20,147,0.05)'],
};

type SavedItem = { kind: 'letter'; item: LoveLetter } | { kind: 'shayari'; item: Shayari };

function ReaderModal({ saved, onClose }: { saved: SavedItem; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const theme = useSanctuaryTheme();
  const isLetter = saved.kind === 'letter';
  const title = saved.item.title;
  const colors = isLetter
    ? (theme.isLight ? theme.surfaceCardGradient : (['#1A0030', '#0D0018'] as [string, string]))
    : (CATEGORY_COLORS[(saved.item as Shayari).category] || CATEGORY_COLORS.default);
  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose}>
      <View style={[styles.modalOverlay, { backgroundColor: theme.surfaceModalBackdrop }]}>
        <LinearGradient
          colors={theme.isLight ? [theme.surfaceModalSheet, theme.bgPage] : ['#1A0030', '#0D0018']}
          style={[styles.modal, { paddingBottom: insets.bottom + 20 }]}
        >
          <View style={[styles.modalHeader, { borderBottomColor: theme.borderSubtle }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.kicker, { color: theme.accentPrimary }]}>{isLetter ? `Letter #${(saved.item as LoveLetter).id}` : `Shayari #${(saved.item as Shayari).id}`}</Text>
              <Text style={[styles.modalTitle, { color: theme.isLight ? theme.textPrimary : '#FFD700' }]}>{title}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              <LikeButton kind={saved.kind} id={saved.item.id} title={title} iconSize={16} buttonStyle={[styles.actionButton, { backgroundColor: theme.accentSoftBg }]} inactiveColor={theme.isLight ? theme.textSecondary : '#FFE5F1'} />
              <BookmarkButton kind={saved.kind} id={saved.item.id} title={title} iconSize={16} buttonStyle={[styles.actionButton, { backgroundColor: theme.accentSoftBg }]} inactiveColor={theme.isLight ? theme.textSecondary : '#FFE5F1'} />
              <TouchableOpacity onPress={onClose} style={[styles.actionButton, { backgroundColor: theme.accentSoftBg }]} accessibilityRole="button" accessibilityLabel="Close reader">
                <AppIcon name="x" size={21} color={theme.accentPrimary} />
              </TouchableOpacity>
            </View>
          </View>
          <ScrollView style={styles.reader} contentContainerStyle={styles.readerContent} showsVerticalScrollIndicator>
            {isLetter ? (
              <>
                <View style={[styles.readerIcon, { backgroundColor: theme.accentSoftBg }]}><AppIcon name="mail" size={26} color={theme.accentPrimary} /></View>
                {(saved.item as LoveLetter).content.split('\n').map((line, index) => (
                  <Text key={index} style={line.trim() ? [styles.letterLine, { color: theme.textPrimary }] : { height: 10 }}>{line}</Text>
                ))}
              </>
            ) : (
              <>
                <View style={[styles.categoryBadge, { backgroundColor: theme.isLight ? theme.badgeBg : colors[0] }]}><Text style={[styles.categoryText, { color: theme.isLight ? theme.badgeText : '#FFD700' }]}>{(saved.item as Shayari).category}</Text></View>
                <LinearGradient colors={theme.isLight ? theme.surfaceCardGradient : colors} style={[styles.poemBox, theme.isLight && { borderWidth: 1, borderColor: theme.borderSubtle }]}>
                  {(saved.item as Shayari).lines.map((line, index) => <Text key={index} style={[styles.poemLine, { color: theme.textPrimary }]}>{line}</Text>)}
                </LinearGradient>
                <Text style={[styles.signature, { color: theme.accentSecondary }]}>{getShayariSignature(saved.item.id)}</Text>
              </>
            )}
          </ScrollView>
        </LinearGradient>
      </View>
    </Modal>
  );
}

function BookmarksScreenContent() {
  const insets = useSafeAreaInsets();
  const isFocused = useScreenFocused();
  const theme = useSanctuaryTheme();
  const { setActiveSection } = useMusicPlayer();
  const { bookmarkedIds } = useBookmarks();
  const { loveLetters, shayariList } = usePrivateContent();
  const [filter, setFilter] = useState<'all' | BookmarkKind>('all');
  const [active, setActive] = useState<SavedItem | null>(null);

  useEffect(() => {
    if (isFocused) {
      setActiveSection('bookmarks');
    }
  }, [isFocused, setActiveSection]);
  const [contentHeight, setContentHeight] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const scrollbarRef = useRef<DraggableScrollBarHandle | null>(null);
  const scrollToOffset = useCallback((offset: number) => scrollRef.current?.scrollTo({ y: offset, animated: false }), []);
  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => scrollbarRef.current?.setScrollOffset(event.nativeEvent.contentOffset.y), []);
  const handleLayout = useCallback((event: LayoutChangeEvent) => setViewportHeight(event.nativeEvent.layout.height), []);

  const letters = useMemo(() => {
    const idSet = new Set(bookmarkedIds.letter);
    return loveLetters.filter((letter) => idSet.has(letter.id));
  }, [bookmarkedIds.letter, loveLetters]);
  const shayaris = useMemo(() => {
    const idSet = new Set(bookmarkedIds.shayari);
    return shayariList.filter((item) => idSet.has(item.id));
  }, [bookmarkedIds.shayari, shayariList]);
  const total = letters.length + shayaris.length;
  const showLetters = filter !== 'shayari';
  const showShayari = filter !== 'letter';

  return (
    <View style={styles.root}>
      <ScrollView
        ref={scrollRef}
        style={styles.scrollView}
        removeClippedSubviews={Platform.OS === 'android'}
        onLayout={handleLayout}
        onContentSizeChange={(_, height) => setContentHeight(height)}
        onScroll={handleScroll}
        scrollEventThrottle={Platform.OS === 'android' ? 64 : 16}
        contentContainerStyle={[styles.scroll, { paddingTop: Platform.OS === 'web' ? 67 + insets.top : insets.top + 10, paddingBottom: insets.bottom + 100 + (Platform.OS === 'web' ? 34 : 0) }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={[styles.mastheadEyebrow, { color: theme.goldAccent }]}>KEPT CLOSE</Text>
          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Bookmarks <Text style={[styles.titleAccent, { color: theme.accentSecondary }]}>to keep</Text>
            </Text>
            <View style={[styles.count, { backgroundColor: theme.accentPrimary }]}><Text style={[styles.countText, { color: theme.textOnAccent }]}>{total}</Text></View>
          </View>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>Letters and shayari you&apos;ve saved to revisit.</Text>
          <View style={[styles.mastheadRule, { backgroundColor: theme.divider }]} />
        </View>

        <View style={styles.soundtrackWrap}>
          <SectionSoundtrackBar section="bookmarks" />
        </View>

        <PillSegmentedTabs
          value={filter}
          onChange={setFilter}
          palette={SECTION_TAB_PALETTES.bookmarks}
          accessibilityLabel="Bookmarks filter"
          style={styles.filters}
          items={[
            { id: 'all', label: 'All', count: total },
            { id: 'letter', label: 'Letters', count: letters.length },
            { id: 'shayari', label: 'Shayari', count: shayaris.length },
          ]}
        />

        {total === 0 && (
          <View style={styles.empty}>
            <View style={[styles.emptyIcon, { backgroundColor: theme.accentSoftBg }]}><AppIcon name="bookmark" size={26} color={theme.accentPrimary} /></View>
            <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>No bookmarks yet</Text>
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>Tap the bookmark icon on any letter or shayari to keep it here. Likes are collected separately in the Liked tab.</Text>
          </View>
        )}

        {showLetters && letters.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.isLight ? theme.textPrimary : '#FFD700' }]}>Letters <Text style={[styles.sectionCount, { color: theme.accentPrimary }]}>({letters.length})</Text></Text>
            {letters.map((letter) => (
              <TouchableOpacity key={letter.id} onPress={() => setActive({ kind: 'letter', item: letter })} activeOpacity={0.86} style={[styles.card, { borderColor: theme.borderSubtle }]}>
                <GlassGradient colors={theme.isLight ? theme.surfaceCardGradient : ['rgba(255,20,147,0.18)', 'rgba(60,0,80,0.6)']} style={styles.letterCard}>
                  <View style={styles.cardTop}><Text style={[styles.cardNum, { color: theme.accentPrimary }]}>LETTER #{letter.id}</Text><BookmarkButton kind="letter" id={letter.id} title={letter.title} buttonStyle={[styles.cardBookmark, { backgroundColor: theme.accentSoftBg }]} inactiveColor={theme.isLight ? theme.textSecondary : '#FFE5F1'} /></View>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>{letter.title}</Text>
                  <Text style={[styles.cardPreview, { color: theme.textSecondary }]} numberOfLines={3}>{letter.content.split('\n').filter(Boolean).slice(0, 2).join(' ') || letter.content.slice(0, 120)}</Text>
                  <View style={styles.readHint}><Text style={[styles.readHintText, { color: theme.accentPrimary }]}>Tap to read letter</Text><AppIcon name="arrow-up-right" size={14} color={theme.accentPrimary} /></View>
                </GlassGradient>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {showShayari && shayaris.length > 0 && (
          <View style={[styles.section, letters.length > 0 && showLetters && styles.sectionSpaced]}>
            <Text style={[styles.sectionTitle, { color: theme.isLight ? theme.textPrimary : '#FFD700' }]}>Shayari <Text style={[styles.sectionCount, { color: theme.accentPrimary }]}>({shayaris.length})</Text></Text>
            {shayaris.map((item) => {
              const colors = CATEGORY_COLORS[item.category] || CATEGORY_COLORS.default;
              return (
                <TouchableOpacity key={item.id} onPress={() => setActive({ kind: 'shayari', item })} activeOpacity={0.86} style={[styles.card, { borderColor: theme.borderSubtle }]}>
                  <GlassGradient colors={theme.isLight ? theme.surfaceCardGradient : colors} style={styles.poemCard}>
                    <View style={styles.cardTop}><Text style={[styles.cardNum, { color: theme.accentPrimary }]}>SHAYARI #{item.id}</Text><View style={styles.shayariActions}><View style={[styles.categoryBadge, { backgroundColor: theme.isLight ? theme.badgeBg : colors[0] }]}><Text style={[styles.categoryText, { color: theme.isLight ? theme.badgeText : '#FFD700' }]}>{item.category}</Text></View><BookmarkButton kind="shayari" id={item.id} title={item.title} buttonStyle={[styles.cardBookmark, { backgroundColor: theme.accentSoftBg }]} inactiveColor={theme.isLight ? theme.textSecondary : '#FFE5F1'} /></View></View>
                    <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>{item.title}</Text>
                    {item.lines.slice(0, 3).map((line, index) => <Text key={index} style={[styles.poemPreview, { color: theme.textSecondary }]} numberOfLines={1}>{line}</Text>)}
                    <View style={styles.readHint}><Text style={[styles.readHintText, { color: theme.accentPrimary }]}>Tap to read shayari</Text><AppIcon name="arrow-up-right" size={14} color={theme.accentPrimary} /></View>
                  </GlassGradient>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>
      {!active && <DraggableScrollBar ref={scrollbarRef} contentHeight={contentHeight} viewportHeight={viewportHeight} onScrollTo={scrollToOffset} accessibilityLabel="Scroll through bookmarks" style={styles.scrollbar} />}
      {active?.kind === 'letter' && <LetterReaderModal letter={active.item} onClose={() => setActive(null)} />}
      {active?.kind === 'shayari' && <ReaderModal saved={active} onClose={() => setActive(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent' }, scrollView: { flex: 1 }, scroll: { paddingHorizontal: 16 },
  header: { alignItems: 'stretch', paddingTop: 18, paddingBottom: 8 },
  mastheadEyebrow: { color: '#FFD0A6', fontSize: 10, fontWeight: '800', letterSpacing: 2 },
  mastheadRule: { height: 1, backgroundColor: 'rgba(255, 200, 230, 0.14)', marginTop: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 8 },
  title: { flex: 1, color: '#FFF8FB', fontSize: 32, lineHeight: 38, fontWeight: '700', fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif', letterSpacing: -0.2 },
  titleAccent: { color: '#FFC77D', fontStyle: 'italic' },
  count: { minWidth: 30, height: 26, paddingHorizontal: 9, borderRadius: 13, backgroundColor: 'rgba(214, 150, 72, 0.88)', alignItems: 'center', justifyContent: 'center' },
  countText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' }, subtitle: { color: 'rgba(255, 236, 246, 0.72)', fontSize: 13, lineHeight: 19, marginTop: 4 },
  soundtrackWrap: { marginBottom: 16 },
  filters: { marginBottom: 18 },
  empty: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 30 }, emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(255,20,147,0.12)', alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  emptyTitle: { color: '#FFE5F1', fontSize: 17, fontWeight: '700', marginBottom: 8 }, emptyText: { color: '#CC88AA', fontSize: 14, lineHeight: 22, textAlign: 'center' },
  section: { marginBottom: 4 }, sectionSpaced: { marginTop: 20 }, sectionTitle: { color: '#FFD700', fontSize: 16, fontWeight: '800', marginBottom: 12 }, sectionCount: { color: '#FF8CCB', fontSize: 13, fontWeight: '700' },
  card: { borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,20,147,0.25)', marginBottom: 12 }, letterCard: { padding: 16, minHeight: 150 }, poemCard: { padding: 16 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }, cardNum: { color: '#FF8CCB', fontSize: 10, fontWeight: '800', letterSpacing: 0.9 },
  cardBookmark: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  cardTitle: { color: '#FFE5F1', fontSize: 16, fontWeight: '700', lineHeight: 22, marginBottom: 6 }, cardPreview: { color: '#E2A9C6', fontSize: 13, lineHeight: 20 },
  readHint: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 5, marginTop: 12 }, readHintText: { color: '#FF8CCB', fontSize: 11, fontWeight: '700' },
  shayariActions: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }, categoryBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, flexShrink: 1 }, categoryText: { color: '#FFD700', fontWeight: '700', fontSize: 11 }, poemPreview: { color: '#CC88AA', fontSize: 13, lineHeight: 21, fontStyle: 'italic' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end' }, modal: { borderTopLeftRadius: 26, borderTopRightRadius: 26, maxHeight: '88%', minHeight: '60%', paddingTop: 8 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(255,20,147,0.15)' }, kicker: { color: '#FF1493', fontSize: 12, fontWeight: '700', marginBottom: 3 }, modalTitle: { color: '#FFD700', fontSize: 18, fontWeight: '800' },
  actionButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,20,147,0.13)', alignItems: 'center', justifyContent: 'center', marginLeft: 8 }, reader: { flex: 1, paddingHorizontal: 24 }, readerContent: { paddingTop: 22, paddingBottom: 26 }, readerIcon: { width: 58, height: 58, borderRadius: 29, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,20,147,0.12)', marginBottom: 18 }, letterLine: { color: '#FFE0EE', fontSize: 15, lineHeight: 26 },
  poemBox: { borderRadius: 18, padding: 20, marginTop: 20 }, poemLine: { color: '#FFE0EE', fontSize: 15, lineHeight: 28, fontStyle: 'italic' }, signature: { color: '#FF69B4', fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: 18 }, scrollbar: { top: 136, bottom: 104 },
});

export default function BookmarksScreen() {
  return (
    <TabScene>
      <PrivateContentGate>
        <BookmarksScreenContent />
      </PrivateContentGate>
    </TabScene>
  );
}
