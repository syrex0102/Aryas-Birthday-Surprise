import React, { useCallback, useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon, { type AppIconName } from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import { useLikes } from '@/context/LikesContext';
import { galleryItems, type GalleryItem } from '@/data/gallery';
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

type ViewMode = 'slideshow' | 'collage' | 'masonry' | 'prints';
type GalleryFilter = 'All' | GalleryItem['category'] | 'Loved';

const featuredPhoto = galleryItems.find(photo => photo.id === 12);

const MODES: { value: ViewMode; label: string; icon: AppIconName }[] = [
  { value: 'slideshow', label: 'Slideshow', icon: 'play' },
  { value: 'collage', label: 'Collage', icon: 'grid' },
  { value: 'masonry', label: 'Masonry', icon: 'image' },
  { value: 'prints', label: 'Prints', icon: 'star' },
];

const FILTERS: { value: GalleryFilter; label: string }[] = [
  { value: 'All', label: 'All moments' },
  { value: 'Portraits', label: 'Portraits' },
  { value: 'Together', label: 'Together' },
  { value: 'Keepsakes', label: 'Keepsakes' },
  { value: 'Loved', label: 'Loved' },
];

const SECTION_COPY: Record<ViewMode, { eyebrow: string; title: string; accent: string; note: string }> = {
  slideshow: {
    eyebrow: 'NOW PLAYING',
    title: 'Her story,',
    accent: 'one by one.',
    note: `Every photo stays for ${SLIDE_MS / 1000} seconds. Tap the picture to see it full screen.`,
  },
  collage: {
    eyebrow: 'THE COLLAGE',
    title: 'All of her,',
    accent: 'together.',
    note: 'A mosaic of favourite frames. Tap any tile to open it.',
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
  const { width: screenWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { isLiked, toggleLike, likedIds } = useLikes();
  const [mode, setMode] = useState<ViewMode>('slideshow');
  const [filter, setFilter] = useState<GalleryFilter>('All');
  const [viewer, setViewer] = useState<{ items: GalleryItem[]; index: number } | null>(null);

  const pageWidth = Math.min(screenWidth, mode === 'slideshow' ? 940 : MAX_CONTENT_WIDTH);
  const contentWidth = pageWidth - PAGE_PADDING * 2;
  const barTop = insets.top + (Platform.OS === 'web' ? 12 : 6);
  const barHeight = 60;

  const items = useMemo(() => {
    if (filter === 'All') return galleryItems;
    if (filter === 'Loved') return galleryItems.filter((item) => likedIds.photo.includes(item.id));
    return galleryItems.filter((item) => item.category === filter);
  }, [filter, likedIds.photo]);

  const counts = useMemo<Record<GalleryFilter, number>>(
    () => ({
      All: galleryItems.length,
      Portraits: galleryItems.filter((item) => item.category === 'Portraits').length,
      Together: galleryItems.filter((item) => item.category === 'Together').length,
      Keepsakes: galleryItems.filter((item) => item.category === 'Keepsakes').length,
      Loved: likedIds.photo.length,
    }),
    [likedIds.photo],
  );

  const checkLiked = useCallback((id: number) => isLiked('photo', id), [isLiked]);
  const toggle = useCallback((id: number) => toggleLike('photo', id), [toggleLike]);
  const open = useCallback((index: number) => setViewer({ items, index }), [items]);

  const copy = SECTION_COPY[mode];

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: barTop + barHeight + 16, paddingBottom: Math.max(insets.bottom, 12) + 120 },
        ]}
      >
        <View style={[styles.page, { width: pageWidth }]}>
          <View style={styles.hero}>
            <View style={styles.heroTop}>
              <Text style={styles.heroEyebrow}>ANUP × ARYA</Text>
              <Text style={styles.heroCount}>{galleryItems.length} MOMENTS</Text>
            </View>
            <Text style={styles.heroTitle}>
              Our story, <Text style={styles.heroAccent}>in frames.</Text>
            </Text>
            <Text style={styles.heroQuote}>“In every little moment, I find my forever with you.”</Text>
          </View>

          {featuredPhoto && (filter === 'All' || filter === 'Portraits') && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Open featured photo: ${featuredPhoto.title}`}
              onPress={() => open(items.indexOf(featuredPhoto))}
              style={styles.featured}
            >
              <Image source={featuredPhoto.source} contentFit="cover" contentPosition={{ top: '35%' }} style={styles.featuredImage} />
              <View style={styles.featuredCopy}>
                <Text style={styles.heroEyebrow}>FEATURED PHOTO</Text>
                <Text style={styles.emptyTitle}>{featuredPhoto.title}</Text>
                <Text style={styles.heroQuote}>{featuredPhoto.caption}</Text>
              </View>
            </Pressable>
          )}

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filters}
            accessibilityLabel="Gallery filters"
          >
            {FILTERS.map((entry) => {
              const selected = entry.value === filter;
              return (
                <Pressable
                  key={entry.value}
                  onPress={() => {
                    selectionFeedback();
                    setFilter(entry.value);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${entry.label}, ${counts[entry.value]} photos`}
                >
                  <GlassView
                    radius={20}
                    intensity={40}
                    tintColor={selected ? 'rgba(255,120,175,0.55)' : 'rgba(255,255,255,0.06)'}
                    style={styles.chip}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{entry.label}</Text>
                    <Text style={[styles.chipCount, selected && styles.chipTextSelected]}>{counts[entry.value]}</Text>
                  </GlassView>
                </Pressable>
              );
            })}
          </ScrollView>

          <SectionHeading eyebrow={copy.eyebrow} title={copy.title} accent={copy.accent} note={copy.note} />
        </View>

        {items.length === 0 ? (
          <View style={[styles.page, { width: pageWidth }]}>
            <GlassView radius={26} intensity={40} style={styles.empty}>
              <AppIcon name="heart" size={28} color="#FF8AB8" />
              <Text style={styles.emptyTitle}>Your keepsakes start here</Text>
              <Text style={styles.emptyCopy}>Tap the heart on any photo and it will wait for you in Loved.</Text>
              <Pressable
                onPress={() => setFilter('All')}
                accessibilityRole="button"
                style={styles.browse}
              >
                <Text style={styles.browseText}>Browse all moments</Text>
              </Pressable>
            </GlassView>
          </View>
        ) : mode === 'prints' ? (
          <View style={{ width: pageWidth }}>
            <Polaroids items={items} width={pageWidth} isLiked={checkLiked} onToggleLike={toggle} onOpen={open} />
          </View>
        ) : (
          <View style={[styles.page, { width: pageWidth }]}>
            {mode === 'slideshow' && (
              <Slideshow
                key={filter + items.length}
                suspended={!!viewer}
                items={items}
                width={contentWidth}
                isLiked={checkLiked}
                onToggleLike={toggle}
                onOpen={open}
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
          <EmotionalLines width={contentWidth} />
        </View>

        <View style={[styles.page, styles.closing, { width: pageWidth }]}>
          <Text style={styles.closingQuote}>Every picture is a little piece of forever.</Text>
          <Text style={styles.closingSignature}>WITH LOVE, ANUP</Text>
        </View>
      </ScrollView>

      <LinearGradient
        pointerEvents="none"
        colors={['rgba(18,4,30,0.92)', 'rgba(18,4,30,0.6)', 'rgba(18,4,30,0)']}
        locations={[0, 0.55, 1]}
        style={[styles.topScrim, { height: barTop + barHeight + 28 }]}
      />

      <View style={[styles.floatingBar, { top: barTop }]} pointerEvents="box-none">
        <GlassView radius={30} intensity={22} clear floating style={[styles.modeBar, { width: Math.min(contentWidth, 400), height: barHeight }]}>
          {MODES.map((entry) => {
            const selected = entry.value === mode;
            return (
              <Pressable
                key={entry.value}
                onPress={() => {
                  selectionFeedback();
                  setMode(entry.value);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`${entry.label} view`}
                style={({ pressed }) => [styles.modeButton, selected && styles.modeButtonSelected, pressed && { opacity: 0.8 }]}
              >
                <AppIcon name={entry.icon} size={18} color={selected ? '#FFD35C' : '#FAF4F1'} />
                <Text style={[styles.modeLabel, selected && { color: '#FFD35C' }]}>{entry.label}</Text>
              </Pressable>
            );
          })}
        </GlassView>
      </View>

      {viewer && (
        <Viewer
          items={viewer.items}
          initialIndex={viewer.index}
          isLiked={checkLiked}
          onToggleLike={toggle}
          onClose={() => setViewer(null)}
        />
      )}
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
  hero: {
    paddingTop: 12,
    paddingBottom: 18,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(225,196,172,.26)',
    gap: 10,
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroEyebrow: {
    color: '#FFB8D3',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
  },
  heroCount: {
    color: 'rgba(255,240,247,0.7)',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.6,
  },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 42,
    lineHeight: 50,
    fontWeight: '500',
    fontFamily: SERIF,
  },
  heroAccent: {
    color: '#FF8AB8',
    fontStyle: 'italic',
  },
  heroQuote: {
    color: 'rgba(255,240,247,0.82)',
    fontSize: 13,
    lineHeight: 20,
    fontStyle: 'italic',
  },
  featured: { flexDirection: 'row', overflow: 'hidden', borderRadius: 20, backgroundColor: '#271425', borderWidth: 1, borderColor: 'rgba(255,184,211,0.25)' },
  featuredImage: { width: '36%', maxWidth: 180, minHeight: 176, alignSelf: 'stretch' },
  featuredCopy: { flex: 1, padding: 16, justifyContent: 'center', gap: 8 },
  filters: {
    gap: 8,
    paddingVertical: 2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  chipText: {
    color: '#FFD9E8',
    fontSize: 12,
    fontWeight: '700',
  },
  chipCount: {
    color: 'rgba(255,217,232,0.6)',
    fontSize: 11,
    fontWeight: '800',
  },
  chipTextSelected: {
    color: '#FFFFFF',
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
    gap: 6,
    paddingTop: 8,
  },
  closingQuote: {
    color: 'rgba(255,240,247,0.85)',
    fontSize: 15,
    fontStyle: 'italic',
    fontFamily: SERIF,
    textAlign: 'center',
  },
  closingSignature: {
    color: '#FF8AB8',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 2,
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
  modeBar: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 2,
    padding: 5,
  },
  modeButton: {
    minWidth: 44,
    flex: 1,
    borderRadius: 25,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  modeButtonSelected: {
    backgroundColor: 'rgba(15,10,18,.48)',
    borderColor: 'rgba(255,255,255,.18)',
  },
  modeLabel: {
    color: '#F3CBDF',
    fontSize: 11,
    fontWeight: '800',
    textShadowColor: 'rgba(20,0,30,0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
});
