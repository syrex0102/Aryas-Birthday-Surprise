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
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useGalleryView, type GalleryViewMode } from '@/components/gallery/GalleryViewContext';
import { useScreenFocused } from '@/components/TabScene';
import SectionSoundtrackBar from '@/components/audio/SectionSoundtrackBar';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon, { type AppIconName } from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import { useLikes } from '@/context/LikesContext';
import type { GalleryItem } from '@/modules/private-vault/types';
import { usePrivateAccess, usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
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
const MODE_SETTLE_MS = 135;
const MODE_SETTLE_EASING = Easing.out(Easing.cubic);
const HAPTIC_THROTTLE_MS = 35;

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
    note: `Each memory lingers for ${SLIDE_MS / 1000} quiet seconds. Tap any frame for full screen.`,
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
  const { loadPrivateImage, unlocked } = usePrivateAccess();
  const { setActiveSection } = useMusicPlayer();
  const isFocused = useScreenFocused();
  const [filter, setFilter] = useState<GalleryFilter>('All');

  useEffect(() => {
    if (isFocused) {
      setActiveSection(mode === 'slideshow' ? 'slideshow' : 'gallery');
    }
  }, [isFocused, mode, setActiveSection]);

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
  }, [filter, galleryItems, likedIds.photo]);

  // Warm the slideshow photos so the reel opens on a ready frame.
  useEffect(() => {
    if (!isFocused || !unlocked || items.length === 0) return;
    const activeIndex = Math.min(Math.max(slideshowIndex, 0), items.length - 1);
    const current = items[activeIndex];
    if (!current) return;
    void loadPrivateImage(current.assetId, mode === 'slideshow' ? 'high' : 'low').catch(() => undefined);
    if (mode !== 'slideshow') return;
    const next = items[(activeIndex + 1) % items.length];
    const prev = items[(activeIndex - 1 + items.length) % items.length];
    if (next) void loadPrivateImage(next.assetId, 'normal').catch(() => undefined);
    if (prev && prev.id !== next?.id) {
      void loadPrivateImage(prev.assetId, 'normal').catch(() => undefined);
    }
  }, [isFocused, items, loadPrivateImage, mode, slideshowIndex, unlocked]);

  const counts = useMemo<Record<GalleryFilter, number>>(
    () => ({
      All: galleryItems.length,
      Portraits: galleryItems.filter((item) => item.category === 'Portraits').length,
      Together: galleryItems.filter((item) => item.category === 'Together').length,
      Keepsakes: galleryItems.filter((item) => item.category === 'Keepsakes').length,
      Loved: likedIds.photo.length,
    }),
    [galleryItems, likedIds.photo],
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
  const [modePillWidth, setModePillWidth] = useState(initialSegmentWidth);
  const modeSegmentStep = useSharedValue(initialSegmentStep);
  const modePosition = useSharedValue(activeModeIndex);
  const dragStartModePos = useSharedValue(activeModeIndex);
  const lastHapticMode = useSharedValue(activeModeIndex);
  const didStartPan = useSharedValue(false);
  const isDraggingRef = useRef(false);
  const activeModeIndexRef = useRef(activeModeIndex);
  activeModeIndexRef.current = activeModeIndex;
  const pendingModeIndexRef = useRef<number | null>(null);
  const lastHapticAtRef = useRef(0);
  const setModeRef = useRef(setMode);
  setModeRef.current = setMode;

  useEffect(() => {
    if (isDraggingRef.current) return;
    if (pendingModeIndexRef.current !== null) {
      if (pendingModeIndexRef.current === activeModeIndex) {
        pendingModeIndexRef.current = null;
      }
      return;
    }
    modePosition.value = withTiming(activeModeIndex, {
      duration: MODE_SETTLE_MS,
      easing: MODE_SETTLE_EASING,
    });
  }, [activeModeIndex, modePosition]);

  const onModeTrackLayout = useCallback((event: LayoutChangeEvent) => {
    const layoutW = event.nativeEvent.layout.width;
    if (layoutW > 0) {
      const availableWidth = layoutW - MODE_GUTTER * 2 - MODE_GAP * (modeCount - 1);
      const segmentWidth = Math.max(0, availableWidth / modeCount);
      modeSegmentStep.value = segmentWidth + MODE_GAP;
      setModePillWidth((current) => (Math.abs(current - segmentWidth) > 0.5 ? segmentWidth : current));
    }
  }, [modeCount, modeSegmentStep]);

  const triggerThrottledHaptic = useCallback(() => {
    const now = Date.now();
    if (now - lastHapticAtRef.current < HAPTIC_THROTTLE_MS) return;
    lastHapticAtRef.current = now;
    selectionFeedback();
  }, []);

  const commitModeIndex = useCallback((index: number) => {
    const entry = MODES[index];
    if (!entry) return;
    const currentTarget = pendingModeIndexRef.current ?? activeModeIndexRef.current;
    if (index === currentTarget) return;
    pendingModeIndexRef.current = index === activeModeIndexRef.current ? null : index;
    triggerThrottledHaptic();
    setModeRef.current(entry.value);
  }, [triggerThrottledHaptic]);

  const markModeDragStart = useCallback(() => {
    isDraggingRef.current = true;
    pendingModeIndexRef.current = null;
    triggerThrottledHaptic();
  }, [triggerThrottledHaptic]);

  const completeModeDrag = useCallback((index: number) => {
    isDraggingRef.current = false;
    commitModeIndex(index);
  }, [commitModeIndex]);

  const cancelModeDrag = useCallback(() => {
    isDraggingRef.current = false;
    const settleIndex = pendingModeIndexRef.current ?? activeModeIndexRef.current;
    modePosition.value = withTiming(settleIndex, {
      duration: MODE_SETTLE_MS,
      easing: MODE_SETTLE_EASING,
    });
  }, [modePosition]);

  const onWebModePress = useCallback((index: number) => {
    if (isDraggingRef.current) return;
    modePosition.value = withTiming(index, {
      duration: MODE_SETTLE_MS,
      easing: MODE_SETTLE_EASING,
    });
    commitModeIndex(index);
  }, [commitModeIndex, modePosition]);

  const modeGesture = useMemo(() => {
    const panGesture = Gesture.Pan()
      .activeOffsetX([-8, 8])
      .failOffsetY([-12, 12])
      .onStart(() => {
        didStartPan.value = true;
        dragStartModePos.value = modePosition.value;
        lastHapticMode.value = Math.round(modePosition.value);
        runOnJS(markModeDragStart)();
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
          runOnJS(triggerThrottledHaptic)();
        }
      })
      .onEnd((event) => {
        didStartPan.value = false;
        const step = modeSegmentStep.value;
        if (step <= 0) {
          runOnJS(cancelModeDrag)();
          return;
        }

        const velocityBonus = Math.max(-0.6, Math.min(0.6, event.velocityX / 2200));
        const nextIndex = Math.max(0, Math.min(modeCount - 1, Math.round(modePosition.value + velocityBonus)));

        modePosition.value = withTiming(nextIndex, {
          duration: MODE_SETTLE_MS,
          easing: MODE_SETTLE_EASING,
        });
        runOnJS(completeModeDrag)(nextIndex);
      })
      .onFinalize((_event, success) => {
        if (!didStartPan.value) return;
        didStartPan.value = false;
        if (!success) {
          runOnJS(cancelModeDrag)();
        }
      });

    if (Platform.OS === 'web') {
      return panGesture;
    }

    const tapGesture = Gesture.Tap()
      .maxDuration(250)
      .maxDistance(12)
      .onEnd((event, success) => {
        if (!success) return;
        const step = modeSegmentStep.value;
        if (step <= 0) return;
        const rawIndex = Math.floor((event.x - MODE_GUTTER) / step);
        const nextIndex = Math.max(0, Math.min(modeCount - 1, rawIndex));
        modePosition.value = withTiming(nextIndex, {
          duration: MODE_SETTLE_MS,
          easing: MODE_SETTLE_EASING,
        });
        runOnJS(commitModeIndex)(nextIndex);
      });

    return Gesture.Race(panGesture, tapGesture);
  }, [
    cancelModeDrag,
    commitModeIndex,
    completeModeDrag,
    didStartPan,
    dragStartModePos,
    lastHapticMode,
    markModeDragStart,
    modeCount,
    modePosition,
    modeSegmentStep,
    triggerThrottledHaptic,
  ]);

  const modeIndicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: modePosition.value * modeSegmentStep.value }],
  }));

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
          <View style={styles.masthead}>
            <View style={styles.mastheadTop}>
              <Text style={styles.mastheadBrand}>ANUP × ARYA</Text>
              <View style={styles.mastheadCountPill}>
                <View style={styles.mastheadDot} />
                <Text style={styles.mastheadCount}>{galleryItems.length} MOMENTS</Text>
              </View>
            </View>
            <Text style={styles.mastheadTitle}>
              Our story,{isShortScreen ? ' ' : '\n'}
              <Text style={styles.mastheadAccent}>in frames.</Text>
            </Text>
            {!isShortScreen && (
              <Text style={styles.mastheadQuote}>“In every little moment, I find my forever with you.”</Text>
            )}
            <View style={styles.mastheadRule} />
          </View>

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
                    setSlideshowIndex(0);
                    setFilter(entry.value);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${entry.label}, ${counts[entry.value]} photos`}
                  style={({ pressed }) => [
                    styles.chip,
                    selected && styles.chipSelected,
                    pressed && { opacity: 0.82 },
                  ]}
                >
                  {selected && (
                    <LinearGradient
                      pointerEvents="none"
                      colors={['rgba(255, 150, 202, 0.85)', 'rgba(214, 56, 146, 0.85)']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={[StyleSheet.absoluteFill, { borderRadius: 20 }]}
                    />
                  )}
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{entry.label}</Text>
                  <View style={[styles.chipCountBubble, selected && styles.chipCountBubbleSelected]}>
                    <Text style={[styles.chipCount, selected && styles.chipTextSelected]}>{counts[entry.value]}</Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>

          {mode !== 'slideshow' && <SectionSoundtrackBar section="gallery" />}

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
                onPress={() => {
                  setSlideshowIndex(0);
                  setFilter('All');
                }}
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
              <Animated.View
                pointerEvents="none"
                style={[styles.modeIndicator, { width: modePillWidth }, modeIndicatorStyle]}
              >
                <LinearGradient
                  colors={['rgba(255, 130, 192, 0.92)', 'rgba(216, 56, 148, 0.90)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFillObject}
                />
                <View pointerEvents="none" style={styles.modeIndicatorRim} />
                <View pointerEvents="none" style={styles.modeIndicatorHighlight} />
              </Animated.View>
              {MODES.map((entry, index) => {
                const selected = entry.value === mode;
                const iconColor = selected ? '#FFFFFF' : '#F3CBDF';
                const label = (
                  <>
                    <AppIcon name={entry.icon} size={16} color={iconColor} />
                    <Text style={[styles.modeLabel, selected && { color: '#FFFFFF' }]}>{entry.label}</Text>
                  </>
                );

                if (Platform.OS === 'web') {
                  return (
                    <Pressable
                      key={entry.value}
                      onPress={() => onWebModePress(index)}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`${entry.label} view`}
                      style={({ pressed }) => [styles.modeButton, pressed && { opacity: 0.8 }]}
                    >
                      {label}
                    </Pressable>
                  );
                }

                return (
                  <View
                    key={entry.value}
                    accessible
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${entry.label} view`}
                    accessibilityActions={[{ name: 'activate' }]}
                    onAccessibilityAction={(event) => {
                      if (event.nativeEvent.actionName === 'activate') {
                        commitModeIndex(index);
                      }
                    }}
                    style={styles.modeButton}
                  >
                    {label}
                  </View>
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
  masthead: {
    paddingHorizontal: 2,
    paddingTop: 2,
    gap: 8,
  },
  mastheadTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  mastheadBrand: {
    color: '#FFB8D3',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 2.6,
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
    borderColor: 'rgba(255, 214, 236, 0.18)',
  },
  mastheadDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#FF6BB0',
  },
  mastheadCount: {
    color: 'rgba(255,240,247,0.78)',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  mastheadTitle: {
    color: '#FFF8FB',
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '700',
    fontFamily: SERIF,
    letterSpacing: -0.3,
  },
  mastheadAccent: {
    color: '#FF8AB8',
    fontStyle: 'italic',
  },
  mastheadQuote: {
    color: 'rgba(255,240,247,0.74)',
    fontSize: 13,
    lineHeight: 20,
    fontStyle: 'italic',
    maxWidth: 340,
  },
  mastheadRule: {
    height: 1,
    backgroundColor: 'rgba(255, 200, 230, 0.14)',
    marginTop: 4,
  },
  filters: {
    gap: 8,
    paddingVertical: 2,
    paddingHorizontal: 1,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingLeft: 14,
    paddingRight: 8,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 210, 234, 0.18)',
    backgroundColor: 'rgba(255, 255, 255, 0.045)',
    overflow: 'hidden',
  },
  chipSelected: {
    borderColor: 'rgba(255, 210, 238, 0.55)',
  },
  chipText: {
    color: '#FFD9E8',
    fontSize: 12,
    fontWeight: '700',
  },
  chipCountBubble: {
    minWidth: 22,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  chipCountBubbleSelected: {
    backgroundColor: 'rgba(28, 6, 40, 0.32)',
  },
  chipCount: {
    color: 'rgba(255,217,232,0.72)',
    fontSize: 10.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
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
    borderWidth: 1,
    borderColor: 'rgba(255, 235, 248, 0.55)',
  },
  modeIndicatorRim: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    borderRadius: 25,
  },
  modeIndicatorHighlight: {
    position: 'absolute',
    left: '14%',
    right: '14%',
    top: 2,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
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
