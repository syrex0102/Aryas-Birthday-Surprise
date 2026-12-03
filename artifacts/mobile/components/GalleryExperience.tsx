import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useGalleryView, type GalleryViewMode } from '@/components/gallery/GalleryViewContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon, { type AppIconName } from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import { useLikes } from '@/context/LikesContext';
import type { GalleryItem } from '@/modules/private-vault/types';
import { usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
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

type GalleryFilter = 'All' | GalleryItem['category'] | 'Loved';

const MODES: { value: GalleryViewMode; label: string; icon: AppIconName }[] = [
  { value: 'slideshow', label: 'Slideshow', icon: 'play' },
  { value: 'collage', label: 'Collage', icon: 'grid' },
  { value: 'masonry', label: 'Masonry', icon: 'image' },
  { value: 'prints', label: 'Prints', icon: 'star' },
];

const MODE_GUTTER = 5;
const MODE_GAP = 2;
const MODE_SETTLE_SPRING = { damping: 26, stiffness: 320, mass: 0.3 };

const FILTERS: { value: GalleryFilter; label: string }[] = [
  { value: 'All', label: 'All moments' },
  { value: 'Portraits', label: 'Portraits' },
  { value: 'Together', label: 'Together' },
  { value: 'Keepsakes', label: 'Keepsakes' },
  { value: 'Loved', label: 'Loved' },
];

const SECTION_COPY: Record<GalleryViewMode, { eyebrow: string; title: string; accent: string; note: string }> = {
  slideshow: {
    eyebrow: 'NOW PLAYING',
    title: 'Her story,',
    accent: 'one by one.',
    note: `Each photo gets ${SLIDE_MS / 1000} full seconds after it appears. Tap it to see the details.`,
  },
  collage: {
    eyebrow: 'THE MEMORY BOARD',
    title: 'A scrapbook',
    accent: 'of us.',
    note: 'One favorite frame, with little moments gathered around it.',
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
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { isLiked, toggleLike, likedIds } = useLikes();
  const { mode, setMode } = useGalleryView();
  const { galleryItems } = usePrivateContent();
  const [filter, setFilter] = useState<GalleryFilter>('All');

  const isShortScreen = screenHeight < 820;
  const [viewer, setViewer] = useState<{ items: GalleryItem[]; index: number } | null>(null);
  const [slideshowIndex, setSlideshowIndex] = useState(0);

  const pageWidth = Math.min(screenWidth, MAX_CONTENT_WIDTH);
  const contentWidth = pageWidth - PAGE_PADDING * 2;
  const barTop = insets.top + (Platform.OS === 'web' ? 12 : 6);
  const barHeight = 60;
  const barWidth = Math.min(contentWidth, 400);

  const initialAvailableWidth = barWidth - MODE_GUTTER * 2 - MODE_GAP * (MODES.length - 1);
  const initialSegmentWidth = Math.max(0, initialAvailableWidth / MODES.length);
  const initialSegmentStep = initialSegmentWidth + MODE_GAP;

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
  const open = useCallback((index: number) => {
    setSlideshowIndex(index);
    setViewer({ items, index });
  }, [items]);
  const closeViewer = useCallback((lastIndex?: number) => {
    if (typeof lastIndex === 'number') {
      setSlideshowIndex(lastIndex);
    }
    setViewer(null);
  }, []);
  const modeCount = MODES.length;
  const activeModeIndex = MODES.findIndex((entry) => entry.value === mode);
  const modeSegmentWidth = useSharedValue(initialSegmentWidth);
  const modeSegmentStep = useSharedValue(initialSegmentStep);
  const modePosition = useSharedValue(activeModeIndex);
  const dragStartModePos = useSharedValue(activeModeIndex);
  const lastHapticMode = useSharedValue(activeModeIndex);
  const dragInProgress = useRef(false);
  const requestedModeIndex = useRef<number | null>(null);
  const dragResetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (dragInProgress.current) return;
    if (requestedModeIndex.current !== null) {
      if (requestedModeIndex.current === activeModeIndex) requestedModeIndex.current = null;
      return;
    }
    modePosition.value = withSpring(activeModeIndex, MODE_SETTLE_SPRING);
  }, [activeModeIndex, modePosition]);

  useEffect(
    () => () => {
      if (dragResetTimer.current) clearTimeout(dragResetTimer.current);
    },
    [],
  );

  const onModeTrackLayout = useCallback((event: LayoutChangeEvent) => {
    const layoutW = event.nativeEvent.layout.width;
    if (layoutW > 0) {
      const availableWidth = layoutW - MODE_GUTTER * 2 - MODE_GAP * (modeCount - 1);
      const segmentWidth = Math.max(0, availableWidth / modeCount);
      modeSegmentWidth.value = segmentWidth;
      modeSegmentStep.value = segmentWidth + MODE_GAP;
    }
  }, [modeCount, modeSegmentStep, modeSegmentWidth]);

  const selectMode = useCallback((index: number) => {
    const entry = MODES[index];
    if (!entry || entry.value === mode) return;
    selectionFeedback();
    setMode(entry.value);
  }, [mode, setMode]);

  const markModeDrag = useCallback(() => {
    dragInProgress.current = true;
    requestedModeIndex.current = null;
    selectionFeedback();
  }, []);

  const triggerModeHaptic = useCallback(() => {
    selectionFeedback();
  }, []);

  const completeModeDrag = useCallback((index: number) => {
    selectMode(index);
    if (dragResetTimer.current) clearTimeout(dragResetTimer.current);
    dragResetTimer.current = setTimeout(() => {
      dragResetTimer.current = null;
      dragInProgress.current = false;
    }, 120);
  }, [selectMode]);

  const onModePress = useCallback((index: number) => {
    if (dragInProgress.current) return;
    const entry = MODES[index];
    if (!entry || entry.value === mode) return;
    requestedModeIndex.current = index;
    modePosition.value = withSpring(index, MODE_SETTLE_SPRING);
    selectMode(index);
  }, [mode, selectMode]);

  const modeGesture = useMemo(
    () => Gesture.Pan()
      .activeOffsetX([-8, 8])
      .failOffsetY([-12, 12])
      .onStart(() => {
        dragStartModePos.value = modePosition.value;
        lastHapticMode.value = Math.round(modePosition.value);
        runOnJS(markModeDrag)();
      })
      .onUpdate((event) => {
        const step = modeSegmentStep.value;
        if (step <= 0) return;

        // Direct 1:1 translation tracking from exact grab point with zero lag
        const rawPos = dragStartModePos.value + event.translationX / step;
        const clampedPos = Math.max(0, Math.min(modeCount - 1, rawPos));
        modePosition.value = clampedPos;

        const hoverIndex = Math.max(0, Math.min(modeCount - 1, Math.round(clampedPos)));
        if (hoverIndex !== lastHapticMode.value) {
          lastHapticMode.value = hoverIndex;
          runOnJS(triggerModeHaptic)();
        }
      })
      .onFinalize((event) => {
        const step = modeSegmentStep.value;
        if (step <= 0) return;

        const velocityBonus = Math.max(-0.6, Math.min(0.6, event.velocityX / 2200));
        const nextIndex = Math.max(0, Math.min(modeCount - 1, Math.round(modePosition.value + velocityBonus)));

        modePosition.value = withSpring(nextIndex, MODE_SETTLE_SPRING);
        runOnJS(completeModeDrag)(nextIndex);
      }),
    [completeModeDrag, dragStartModePos, markModeDrag, modeCount, modePosition, modeSegmentStep, triggerModeHaptic, lastHapticMode],
  );

  const modeIndicatorStyle = useAnimatedStyle(() => {
    const baseWidth = modeSegmentWidth.value;
    if (baseWidth <= 0) return {};

    return {
      width: baseWidth,
      transform: [
        { translateX: modePosition.value * modeSegmentStep.value },
      ],
    };
  });

  const copy = SECTION_COPY[mode];

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" />

      <ScrollView
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: barTop + barHeight + (isShortScreen ? 8 : 16),
            paddingBottom: Math.max(insets.bottom, 12) + 120,
            gap: isShortScreen ? 10 : 18,
          },
        ]}
      >
        <View style={[styles.page, { width: pageWidth, gap: isShortScreen ? 10 : 16 }]}>
          {!isShortScreen && (
            <GlassView radius={28} intensity={40} floating tintColor="rgba(255,90,150,0.10)" style={styles.hero}>
              <View style={styles.heroTop}>
                <Text style={styles.heroEyebrow}>ANUP × ARYA</Text>
                <Text style={styles.heroCount}>{galleryItems.length} MOMENTS</Text>
              </View>
              <Text style={styles.heroTitle}>
                Our story, <Text style={styles.heroAccent}>in frames.</Text>
              </Text>
              <Text style={styles.heroQuote}>“In every little moment, I find my forever with you.”</Text>
            </GlassView>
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

          <SectionHeading
            eyebrow={copy.eyebrow}
            title={copy.title}
            accent={copy.accent}
            note={isShortScreen ? undefined : copy.note}
          />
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
          <View style={[styles.page, { width: pageWidth, gap: isShortScreen ? 10 : 16 }]}>
            {mode === 'slideshow' && (
              <Slideshow
                key={filter + items.length}
                items={items}
                width={contentWidth}
                isLiked={checkLiked}
                onToggleLike={toggle}
                onOpen={open}
                isViewerOpen={viewer !== null}
                currentSlideIndex={slideshowIndex}
                onSlideChange={setSlideshowIndex}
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
          <EmotionalLines width={contentWidth} mode={mode} />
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
        <GlassView
          radius={30}
          intensity={50}
          floating
          tintColor="rgba(255,255,255,0.06)"
          style={[styles.modeBar, { width: Math.min(contentWidth, 400), height: barHeight }]}
        >
          <GestureDetector gesture={modeGesture}>
            <Animated.View
              collapsable={false}
              onLayout={onModeTrackLayout}
              style={styles.modeTrack}
            >
              <Animated.View pointerEvents="none" style={[styles.modeIndicator, modeIndicatorStyle]}>
                <LinearGradient
                  colors={[
                    'rgba(255, 255, 255, 0.44)',
                    'rgba(255, 175, 218, 0.28)',
                    'rgba(255, 85, 168, 0.18)',
                    'rgba(255, 255, 255, 0.20)',
                  ]}
                  locations={[0, 0.32, 0.72, 1]}
                  style={StyleSheet.absoluteFillObject}
                />
                <LinearGradient
                  pointerEvents="none"
                  colors={['rgba(255, 255, 255, 0.85)', 'rgba(255, 255, 255, 0.15)', 'transparent']}
                  locations={[0, 0.5, 1]}
                  style={styles.modeIndicatorCaustic}
                />
                <View pointerEvents="none" style={styles.modeIndicatorRim} />
                <View pointerEvents="none" style={styles.modeIndicatorHighlight} />
                <View pointerEvents="none" style={styles.modeIndicatorBottomGlow} />
              </Animated.View>
              {MODES.map((entry, index) => {
                const selected = entry.value === mode;
                return (
                  <Pressable
                    key={entry.value}
                    onPress={() => onModePress(index)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${entry.label} view`}
                    style={({ pressed }) => [styles.modeButton, pressed && { opacity: 0.8 }]}
                  >
                    <AppIcon name={entry.icon} size={16} color={selected ? '#FFFFFF' : '#F3CBDF'} />
                    <Text style={[styles.modeLabel, selected && { color: '#FFFFFF' }]}>{entry.label}</Text>
                  </Pressable>
                );
              })}
            </Animated.View>
          </GestureDetector>
        </GlassView>
      </View>


      {viewer && (
        <Viewer
          items={viewer.items}
          initialIndex={viewer.index}
          isLiked={checkLiked}
          onToggleLike={toggle}
          onClose={closeViewer}
          allowAutoplay={mode === 'slideshow'}
          initialPlaying={mode === 'slideshow'}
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
    padding: 18,
    gap: 8,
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
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '700',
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
    alignItems: 'stretch',
    justifyContent: 'center',
    padding: 0,
  },
  modeTrack: {
    flex: 1,
    width: '100%',
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: MODE_GAP,
    padding: MODE_GUTTER,
  },
  modeIndicator: {
    position: 'absolute',
    left: MODE_GUTTER,
    top: MODE_GUTTER,
    bottom: MODE_GUTTER,
    zIndex: 0,
    overflow: 'hidden',
    borderRadius: 25,
    borderWidth: 1.2,
    borderColor: 'rgba(255, 235, 248, 0.65)',
    backgroundColor: 'rgba(255, 140, 195, 0.16)',
    shadowColor: '#FF69B4',
    shadowOpacity: 0.42,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 2 },
    elevation: Platform.OS === 'android' ? 0 : 5,
    ...(Platform.OS === 'web'
      ? ({
          boxShadow:
            '0 6px 20px rgba(255, 75, 160, 0.45), inset 0 1.5px 2px rgba(255, 255, 255, 0.75), inset 0 -1.5px 2px rgba(255, 120, 200, 0.30)',
        } as ViewStyle)
      : {}),
  },
  modeIndicatorCaustic: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '52%',
    borderRadius: 25,
  },
  modeIndicatorRim: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.48)',
    borderRadius: 25,
  },
  modeIndicatorHighlight: {
    position: 'absolute',
    left: '12%',
    right: '12%',
    top: 2,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
  },
  modeIndicatorBottomGlow: {
    position: 'absolute',
    left: '14%',
    right: '14%',
    bottom: 2,
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 140, 205, 0.55)',
  },
  modeButton: {
    zIndex: 1,
    minWidth: 44,
    flex: 1,
    borderRadius: 25,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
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
