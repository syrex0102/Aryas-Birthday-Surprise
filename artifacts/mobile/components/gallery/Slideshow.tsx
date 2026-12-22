import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  FlatList,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useScreenFocused } from '@/components/TabScene';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import AppIcon from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import SectionSoundtrackBar from '@/components/audio/SectionSoundtrackBar';
import type { GalleryItem } from '@/modules/private-vault/types';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import PrivateVaultImage from '@/modules/private-vault/PrivateVaultImage';
import { GlassIconButton, HeartButton, Photo, SERIF, selectionFeedback } from './shared';

/** Default slide duration exported for GalleryExperience copy. */
export const SLIDE_MS = 5000;
const SPEED_OPTIONS_MS = [3000, 5000, 8000] as const;
const CROSSFADE_MS = 420;
const MAX_SEGMENTS = 14;

type Props = {
  items: GalleryItem[];
  width: number;
  isLiked: (id: number) => boolean;
  onToggleLike: (id: number) => void;
  onOpen: (index: number) => void;
  isViewerOpen: boolean;
  currentSlideIndex?: number;
  onSlideChange?: (index: number) => void;
};

type SlideState = {
  current: number;
  previous: number | null;
  revision: number;
};

export default function Slideshow({
  items,
  width,
  isLiked,
  onToggleLike,
  onOpen,
  isViewerOpen,
  currentSlideIndex,
  onSlideChange,
}: Props) {
  const { height: viewportHeight } = useWindowDimensions();
  const { appForeground, tier } = useAdaptivePerformance();
  const { loadPrivateImage, unlocked } = usePrivateAccess();
  const focused = useScreenFocused();

  const total = items.length;
  const compact = viewportHeight < 820;
  const enableKenBurns = !(Platform.OS === 'android' && tier === 'low');
  const frameHeight = Math.min(Math.round(width * 1.24), Math.round(viewportHeight * 0.58), 500);

  const initialIndex =
    typeof currentSlideIndex === 'number' && currentSlideIndex >= 0 && currentSlideIndex < total
      ? currentSlideIndex
      : 0;

  const [slide, setSlide] = useState<SlideState>({
    current: initialIndex,
    previous: null,
    revision: 0,
  });
  const [playing, setPlaying] = useState(true);
  const [shuffle, setShuffle] = useState(false);
  const [durationMs, setDurationMs] = useState<number>(SLIDE_MS);
  const [progressTrackWidth, setProgressTrackWidth] = useState(Math.max(1, width - 28));

  const fadeAnim = useRef(new Animated.Value(1)).current;
  const progressAnim = useRef(new Animated.Value(0)).current;
  const kenBurnsAnim = useRef(new Animated.Value(0)).current;

  const stripRef = useRef<FlatList<GalleryItem>>(null);
  const currentIndexRef = useRef(initialIndex);
  const lastPropIndexRef = useRef<number | undefined>(currentSlideIndex);
  const elapsedMsRef = useRef(0);
  const startedAtRef = useRef<number | null>(null);
  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shuffleRef = useRef(shuffle);
  shuffleRef.current = shuffle;
  const totalRef = useRef(total);
  totalRef.current = total;
  const onSlideChangeRef = useRef(onSlideChange);
  onSlideChangeRef.current = onSlideChange;

  const currentIndex = Math.min(Math.max(slide.current, 0), Math.max(total - 1, 0));
  const currentItem = items[currentIndex];
  const previousItem =
    slide.previous !== null && slide.previous >= 0 && slide.previous < total && slide.previous !== currentIndex
      ? items[slide.previous]
      : null;

  const clearAdvanceTimer = useCallback(() => {
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, []);

  const pickNextIndex = useCallback((fromIndex: number, step: 1 | -1) => {
    const count = totalRef.current;
    if (count <= 1) return 0;
    if (shuffleRef.current && count > 2 && step === 1) {
      let candidate = fromIndex;
      for (let attempt = 0; attempt < 6 && candidate === fromIndex; attempt += 1) {
        candidate = Math.floor(Math.random() * count);
      }
      if (candidate === fromIndex) candidate = (fromIndex + 1) % count;
      return candidate;
    }
    return (fromIndex + step + count) % count;
  }, []);

  const goTo = useCallback(
    (rawNext: number) => {
      const count = totalRef.current;
      if (count === 0) return;
      const wrapped = ((rawNext % count) + count) % count;
      if (wrapped === currentIndexRef.current) return;

      const prev = currentIndexRef.current;
      currentIndexRef.current = wrapped;
      lastPropIndexRef.current = wrapped;
      elapsedMsRef.current = 0;
      startedAtRef.current = null;
      clearAdvanceTimer();
      progressAnim.stopAnimation();
      progressAnim.setValue(0);
      fadeAnim.stopAnimation();
      fadeAnim.setValue(0);
      kenBurnsAnim.stopAnimation();
      kenBurnsAnim.setValue(0);

      setSlide((s) => ({
        current: wrapped,
        previous: prev,
        revision: s.revision + 1,
      }));
      onSlideChangeRef.current?.(wrapped);
    },
    [clearAdvanceTimer, fadeAnim, kenBurnsAnim, progressAnim],
  );

  const goToRef = useRef(goTo);
  goToRef.current = goTo;
  const pickNextRef = useRef(pickNextIndex);
  pickNextRef.current = pickNextIndex;

  // Keep index safely inside bounds if filter shrinks items.
  useEffect(() => {
    if (total === 0) return;
    if (currentIndexRef.current >= total) {
      currentIndexRef.current = 0;
      setSlide((s) => ({ current: 0, previous: null, revision: s.revision + 1 }));
    }
  }, [total]);

  // Respond to external index updates (e.g. closing the full-screen viewer on another photo).
  useEffect(() => {
    if (
      typeof currentSlideIndex === 'number' &&
      currentSlideIndex !== lastPropIndexRef.current &&
      currentSlideIndex >= 0 &&
      currentSlideIndex < total
    ) {
      lastPropIndexRef.current = currentSlideIndex;
      if (currentSlideIndex !== currentIndexRef.current) {
        goTo(currentSlideIndex);
      }
    }
  }, [currentSlideIndex, goTo, total]);

  // Prefetch neighbors so crossfades are instantaneous.
  useEffect(() => {
    if (!unlocked || !focused || total <= 1) return;
    const next1 = items[(currentIndex + 1) % total];
    const next2 = total > 2 ? items[(currentIndex + 2) % total] : undefined;
    const prev1 = items[(currentIndex - 1 + total) % total];
    if (next1) void loadPrivateImage(next1.assetId, 'normal').catch(() => undefined);
    if (next2 && next2.id !== next1?.id) {
      void loadPrivateImage(next2.assetId, 'low').catch(() => undefined);
    }
    if (prev1 && prev1.id !== next1?.id) {
      void loadPrivateImage(prev1.assetId, 'normal').catch(() => undefined);
    }
  }, [currentIndex, focused, items, loadPrivateImage, total, unlocked]);

  // Silky crossfade without stalling on cached Android image onLoad callbacks.
  useEffect(() => {
    if (slide.previous === null) {
      fadeAnim.setValue(1);
      return;
    }
    const anim = Animated.timing(fadeAnim, {
      toValue: 1,
      duration: CROSSFADE_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start(({ finished }) => {
      if (finished) {
        setSlide((prev) => (prev.revision === slide.revision ? { ...prev, previous: null } : prev));
      }
    });
    return () => anim.stop();
  }, [fadeAnim, slide.previous, slide.revision]);

  // Playback loop: progress bar + Ken Burns + auto-advance with exact pause/resume accounting.
  useEffect(() => {
    if (!playing || !focused || !appForeground || isViewerOpen || total < 2 || !currentItem) {
      return;
    }

    const activeElapsed = Math.min(durationMs, Math.max(0, elapsedMsRef.current));
    const remaining = Math.max(16, durationMs - activeElapsed);
    const startedAt = Date.now() - activeElapsed;
    startedAtRef.current = startedAt;

    progressAnim.setValue(activeElapsed / durationMs);
    const progressJob = Animated.timing(progressAnim, {
      toValue: 1,
      duration: remaining,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    progressJob.start();

    let kbJob: Animated.CompositeAnimation | null = null;
    if (enableKenBurns) {
      kenBurnsAnim.setValue(activeElapsed / durationMs);
      kbJob = Animated.timing(kenBurnsAnim, {
        toValue: 1,
        duration: remaining,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      });
      kbJob.start();
    }

    advanceTimerRef.current = setTimeout(() => {
      advanceTimerRef.current = null;
      startedAtRef.current = null;
      elapsedMsRef.current = 0;
      const next = pickNextRef.current(currentIndexRef.current, 1);
      goToRef.current(next);
    }, remaining);

    return () => {
      clearAdvanceTimer();
      progressJob.stop();
      kbJob?.stop();
      if (startedAtRef.current === startedAt) {
        elapsedMsRef.current = Math.min(durationMs, Math.max(0, Date.now() - startedAt));
        startedAtRef.current = null;
      }
    };
  }, [
    appForeground,
    clearAdvanceTimer,
    currentItem,
    durationMs,
    enableKenBurns,
    focused,
    isViewerOpen,
    kenBurnsAnim,
    playing,
    progressAnim,
    slide.revision,
    total,
  ]);

  // Keep the active thumbnail gently centered inside the permanently mounted reel.
  useEffect(() => {
    if (total === 0) return;
    stripRef.current?.scrollToIndex({
      index: currentIndex,
      animated: true,
      viewPosition: 0.5,
    });
  }, [currentIndex, total, width]);

  // Cleanup on unmount.
  useEffect(() => clearAdvanceTimer, [clearAdvanceTimer]);

  // Swipe left/right gesture on the cinema frame; vertical drags pass straight to ScrollView.
  const swipeResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, gesture) =>
        Math.abs(gesture.dx) > 14 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.4,
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dx <= -40 || gesture.vx <= -0.35) {
          selectionFeedback();
          goToRef.current(pickNextRef.current(currentIndexRef.current, 1));
        } else if (gesture.dx >= 40 || gesture.vx >= 0.35) {
          selectionFeedback();
          goToRef.current(pickNextRef.current(currentIndexRef.current, -1));
        }
      },
    }),
  ).current;

  const handleCycleSpeed = useCallback(() => {
    selectionFeedback();
    elapsedMsRef.current = 0;
    startedAtRef.current = null;
    setDurationMs((prev) => {
      const idx = SPEED_OPTIONS_MS.indexOf(prev as (typeof SPEED_OPTIONS_MS)[number]);
      return SPEED_OPTIONS_MS[(idx + 1) % SPEED_OPTIONS_MS.length];
    });
  }, []);

  const handleProgressLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 1) setProgressTrackWidth(w);
  }, []);

  const thumbWidth = compact ? 48 : 54;
  const thumbHeight = compact ? 62 : 70;
  const thumbGap = 8;
  const thumbStep = thumbWidth + thumbGap;

  const getThumbLayout = useCallback(
    (_: ArrayLike<GalleryItem> | null | undefined, idx: number) => ({
      length: thumbStep,
      offset: idx * thumbStep,
      index: idx,
    }),
    [thumbStep],
  );

  const renderThumb = useCallback(
    ({ item: entry, index: thumb }: { item: GalleryItem; index: number }) => {
      const active = thumb === currentIndex;
      return (
        <Pressable
          onPress={() => {
            selectionFeedback();
            goTo(thumb);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Show ${entry.title}`}
          accessibilityState={{ selected: active }}
          style={[
            styles.thumb,
            { width: thumbWidth, height: thumbHeight },
            active && styles.thumbActive,
          ]}
        >
          <PrivateVaultImage
            assetId={entry.assetId}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            contentPosition={entry.focus ? { top: entry.focus, left: '50%' } : 'top'}
            allowDownscaling
            decodeFormat={Platform.OS === 'android' && entry.category !== 'Keepsakes' ? 'rgb' : 'argb'}
            transition={0}
            priority="low"
            recyclingKey={String(entry.id)}
            accessible={false}
          />
          {!active && <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.thumbDim]} />}
          {active && <View pointerEvents="none" style={styles.thumbActivePip} />}
        </Pressable>
      );
    },
    [currentIndex, goTo, thumbHeight, thumbWidth],
  );

  const useSegments = total <= MAX_SEGMENTS;
  const singleSegmentWidth = useMemo(() => {
    if (!useSegments || total <= 1) return progressTrackWidth;
    const totalGap = (total - 1) * 4;
    return Math.max(1, (progressTrackWidth - totalGap) / total);
  }, [progressTrackWidth, total, useSegments]);

  const activeBarTranslateX = useMemo(
    () =>
      progressAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [-singleSegmentWidth / 2, 0],
      }),
    [progressAnim, singleSegmentWidth],
  );

  const continuousFillWidth = Math.max(1, progressTrackWidth);
  const continuousTranslateX = useMemo(
    () =>
      progressAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [-continuousFillWidth / 2, 0],
      }),
    [continuousFillWidth, progressAnim],
  );

  // Ken Burns transforms (alternates gentle zoom-in / zoom-out + subtle drift).
  const zoomIn = currentIndex % 2 === 0;
  const kbScale = useMemo(
    () =>
      kenBurnsAnim.interpolate({
        inputRange: [0, 1],
        outputRange: zoomIn ? [1.0, 1.08] : [1.08, 1.0],
      }),
    [kenBurnsAnim, zoomIn],
  );
  const kbShiftX = useMemo(
    () =>
      kenBurnsAnim.interpolate({
        inputRange: [0, 1],
        outputRange: zoomIn ? [0, -6] : [-6, 0],
      }),
    [kenBurnsAnim, zoomIn],
  );

  if (!currentItem) return null;

  const liked = isLiked(currentItem.id);
  const pad2 = (value: number) => String(value).padStart(2, '0');
  const continuousRatio = total > 0 ? (currentIndex + 1) / total : 0;

  return (
    <View style={{ width, alignSelf: 'center', gap: compact ? 10 : 14 }}>
      {/* Soft magenta ambient glow behind cinema frame */}
      {!(Platform.OS === 'android' && tier === 'low') && (
        <View
          pointerEvents="none"
          style={[styles.glow, { width: width - 36, top: 20, height: frameHeight - 40 }]}
        />
      )}

      {/* Main Cinema Stage */}
      <View style={[styles.frame, { width, height: frameHeight }]} {...swipeResponder.panHandlers}>
        <LinearGradient
          pointerEvents="none"
          colors={['#1E0632', '#10031E', '#210733']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        {/* Back buffer: keeps previous frame crisp while next frame crossfades in */}
        {previousItem && (
          <View key={`back-${previousItem.id}`} style={StyleSheet.absoluteFill}>
            <Photo item={previousItem} transition={0} containPortraits={false} priority="normal" />
          </View>
        )}

        {/* Front buffer: active frame with silky fade + Ken Burns */}
        <Animated.View
          key={`front-${currentItem.id}`}
          style={[
            StyleSheet.absoluteFill,
            enableKenBurns
              ? {
                  opacity: fadeAnim,
                  transform: [{ scale: kbScale }, { translateX: kbShiftX }],
                }
              : { opacity: fadeAnim },
          ]}
        >
          <Photo item={currentItem} transition={0} containPortraits={false} priority="high" />
        </Animated.View>

        {/* Top & Bottom Vignettes */}
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(10, 2, 20, 0.72)', 'rgba(10, 2, 20, 0)']}
          locations={[0, 1]}
          style={styles.topScrim}
        />
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(10, 2, 20, 0)', 'rgba(13, 0, 24, 0.56)', 'rgba(10, 2, 20, 0.94)']}
          locations={[0, 0.44, 1]}
          style={styles.bottomScrim}
        />

        {/* Tap zones: left 24% prev, center open fullscreen, right 24% next */}
        <View style={styles.tapZoneRow} pointerEvents="box-none">
          <Pressable
            style={styles.tapZoneSide}
            onPress={() => {
              selectionFeedback();
              goTo(pickNextIndex(currentIndex, -1));
            }}
            accessibilityRole="button"
            accessibilityLabel="Previous photo"
          />
          <Pressable
            style={styles.tapZoneCenter}
            onPress={() => {
              selectionFeedback();
              onOpen(currentIndex);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Open ${currentItem.title} full screen`}
          />
          <Pressable
            style={styles.tapZoneSide}
            onPress={() => {
              selectionFeedback();
              goTo(pickNextIndex(currentIndex, 1));
            }}
            accessibilityRole="button"
            accessibilityLabel="Next photo"
          />
        </View>

        {/* Progress Bar (Android-safe left-anchored transform, zero transformOrigin glitches) */}
        <View style={styles.progressWrap} onLayout={handleProgressLayout} pointerEvents="box-none">
          {useSegments ? (
            <View style={styles.segments}>
              {items.map((entry, segment) => {
                const past = segment < currentIndex;
                const active = segment === currentIndex;
                return (
                  <Pressable
                    key={entry.id}
                    onPress={() => {
                      selectionFeedback();
                      goTo(segment);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Go to photo ${segment + 1}: ${entry.title}`}
                    accessibilityState={{ selected: active }}
                    style={styles.segmentButton}
                  >
                    <View style={styles.segmentTrack}>
                      {past && <View style={styles.segmentFillPast} />}
                      {active && (
                        <Animated.View
                          style={[
                            styles.segmentFillActive,
                            {
                              width: singleSegmentWidth,
                              transform: [{ translateX: activeBarTranslateX }, { scaleX: progressAnim }],
                            },
                          ]}
                        />
                      )}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <View style={styles.continuousTrack}>
              <View
                style={[
                  styles.continuousPast,
                  { width: `${Math.round(continuousRatio * 100)}%` },
                ]}
              />
              <Animated.View
                style={[
                  styles.continuousActive,
                  {
                    width: continuousFillWidth,
                    transform: [{ translateX: continuousTranslateX }, { scaleX: progressAnim }],
                  },
                ]}
              />
            </View>
          )}
        </View>

        {/* Top Counter + Heart */}
        <View style={styles.topRow} pointerEvents="box-none">
          <View style={styles.counterPill}>
            <View style={[styles.liveDot, !playing && styles.liveDotPaused]} />
            <Text style={styles.counterText}>
              {pad2(currentIndex + 1)} <Text style={styles.counterMuted}>/ {pad2(total)}</Text>
            </Text>
          </View>
          <HeartButton
            liked={liked}
            label={currentItem.title}
            onPress={() => onToggleLike(currentItem.id)}
            size={compact ? 36 : 40}
          />
        </View>

        {/* Pause Pill */}
        {!playing && (
          <View pointerEvents="none" style={styles.pausedBadge}>
            <AppIcon name="pause" size={12} color="#FFD700" />
            <Text style={styles.pausedText}>PAUSED</Text>
          </View>
        )}

        {/* Caption Overlay */}
        <View pointerEvents="none" style={styles.captionOverlay}>
          <View style={styles.captionMetaRow}>
            <Text style={styles.captionCategory}>{currentItem.category.toUpperCase()}</Text>
            <View style={styles.captionDot} />
            <Text style={styles.captionMeta}>MEMORY {pad2(currentIndex + 1)}</Text>
          </View>
          <Text style={styles.captionTitle} numberOfLines={2}>
            {currentItem.title}
          </Text>
          <Text
            style={styles.captionText}
            numberOfLines={compact ? 2 : 3}
            accessibilityLabel={currentItem.caption}
          >
            {currentItem.caption}
          </Text>
        </View>
      </View>

      {/* Control Deck */}
      <GlassView
        radius={26}
        intensity={46}
        floating
        tintColor="rgba(30, 8, 48, 0.78)"
        style={styles.deck}
      >
        <View style={styles.deckControls}>
          <GlassIconButton
            label="Previous photo"
            onPress={() => goTo(pickNextIndex(currentIndex, -1))}
            size={compact ? 36 : 40}
          >
            <AppIcon name="chevron-left" size={compact ? 17 : 19} color="#FFE8F0" />
          </GlassIconButton>

          <Pressable
            onPress={() => {
              selectionFeedback();
              setPlaying((p) => !p);
            }}
            accessibilityRole="button"
            accessibilityLabel={playing ? 'Pause slideshow' : 'Play slideshow'}
            style={({ pressed }) => [
              styles.playButton,
              compact && styles.playButtonCompact,
              pressed && { transform: [{ scale: 0.94 }] },
            ]}
          >
            <LinearGradient
              colors={['#FF69B4', '#FF1493']}
              start={{ x: 0.1, y: 0 }}
              end={{ x: 0.9, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <AppIcon name={playing ? 'pause' : 'play'} size={compact ? 16 : 18} color="#FFFFFF" />
          </Pressable>

          <GlassIconButton
            label="Next photo"
            onPress={() => goTo(pickNextIndex(currentIndex, 1))}
            size={compact ? 36 : 40}
          >
            <AppIcon name="chevron-right" size={compact ? 17 : 19} color="#FFE8F0" />
          </GlassIconButton>

          <View style={styles.deckInfo}>
            <Text style={styles.deckEyebrow}>
              {playing ? (shuffle ? 'SHUFFLE ON' : 'AUTO PLAY') : 'ON HOLD'}
            </Text>
            <Text numberOfLines={1} style={styles.deckStatus}>
              {playing ? `${durationMs / 1000}s per memory` : 'Tap play to resume'}
            </Text>
          </View>

          {/* Pacing Chip (3s / 5s / 8s) */}
          <Pressable
            onPress={handleCycleSpeed}
            accessibilityRole="button"
            accessibilityLabel={`Slide duration ${durationMs / 1000} seconds. Tap to change.`}
            style={({ pressed }) => [styles.deckChip, pressed && { opacity: 0.75 }]}
          >
            <Text style={styles.deckChipText}>{durationMs / 1000}s</Text>
          </Pressable>

          {/* Shuffle Toggle */}
          <Pressable
            onPress={() => {
              selectionFeedback();
              setShuffle((s) => !s);
            }}
            accessibilityRole="switch"
            accessibilityState={{ checked: shuffle }}
            accessibilityLabel={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
            style={({ pressed }) => [
              styles.iconPillBtn,
              shuffle && styles.iconPillBtnActive,
              pressed && { opacity: 0.75 },
            ]}
          >
            <AppIcon name="shuffle" size={14} color={shuffle ? '#FFD700' : '#FFE8F0'} />
          </Pressable>

          {/* Full Screen */}
          <Pressable
            onPress={() => {
              selectionFeedback();
              onOpen(currentIndex);
            }}
            accessibilityRole="button"
            accessibilityLabel="View full screen"
            style={({ pressed }) => [styles.iconPillBtn, pressed && { opacity: 0.75 }]}
          >
            <AppIcon name="maximize" size={14} color="#FFD2E6" />
          </Pressable>
        </View>
      </GlassView>

      {/* Permanently Mounted Memory Filmstrip (zero remount jank!) */}
      <View style={styles.filmstripWrap}>
        <View style={styles.filmstripHeader}>
          <Text style={styles.filmstripTitle}>MEMORY REEL</Text>
          <Text style={styles.filmstripCount}>
            {pad2(currentIndex + 1)} · {pad2(total)}
          </Text>
        </View>
        <FlatList
          ref={stripRef}
          data={items}
          horizontal
          showsHorizontalScrollIndicator={false}
          keyExtractor={(entry) => String(entry.id)}
          getItemLayout={getThumbLayout}
          renderItem={renderThumb}
          extraData={currentIndex}
          initialNumToRender={7}
          maxToRenderPerBatch={6}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          onScrollToIndexFailed={({ index: failedIndex }) => {
            stripRef.current?.scrollToOffset({
              offset: Math.max(0, failedIndex * thumbStep - width / 2 + thumbWidth / 2),
              animated: false,
            });
          }}
          contentContainerStyle={styles.filmstrip}
          accessibilityLabel="Slideshow thumbnails"
        />
      </View>

      {/* Section Soundtrack */}
      <SectionSoundtrackBar
        section="slideshow"
        variant="slideshow"
        subtitleOverride="Plays smoothly across all slideshow memories"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  glow: {
    position: 'absolute',
    alignSelf: 'center',
    borderRadius: 44,
    backgroundColor: 'rgba(255, 20, 147, 0.24)',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 24px 64px 16px rgba(255,20,147,0.34)' }
      : Platform.OS === 'ios'
        ? {
            shadowColor: '#FF1493',
            shadowOffset: { width: 0, height: 12 },
            shadowOpacity: 0.34,
            shadowRadius: 22,
          }
        : {}),
  },
  frame: {
    alignSelf: 'center',
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: '#14061F',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 105, 180, 0.32)',
  },
  topScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 100,
  },
  bottomScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '54%',
  },
  tapZoneRow: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
  },
  tapZoneSide: {
    width: '24%',
    height: '100%',
  },
  tapZoneCenter: {
    flex: 1,
    height: '100%',
  },
  progressWrap: {
    position: 'absolute',
    top: 12,
    left: 14,
    right: 14,
  },
  segments: {
    flexDirection: 'row',
    gap: 4,
  },
  segmentButton: {
    flex: 1,
    height: 16,
    justifyContent: 'center',
  },
  segmentTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    overflow: 'hidden',
  },
  segmentFillPast: {
    height: '100%',
    width: '100%',
    backgroundColor: 'rgba(255, 215, 0, 0.85)',
  },
  segmentFillActive: {
    height: '100%',
    backgroundColor: '#FFFFFF',
  },
  continuousTrack: {
    height: 3.5,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.20)',
    overflow: 'hidden',
  },
  continuousPast: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 215, 0, 0.45)',
  },
  continuousActive: {
    height: '100%',
    backgroundColor: '#FF69B4',
  },
  topRow: {
    position: 'absolute',
    top: 28,
    left: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  counterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(13, 0, 24, 0.62)',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.34)',
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FF1493',
  },
  liveDotPaused: {
    backgroundColor: '#FFD700',
  },
  counterText: {
    color: '#FFE8F0',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    fontVariant: ['tabular-nums'],
  },
  counterMuted: {
    color: 'rgba(255, 232, 240, 0.62)',
    fontWeight: '700',
  },
  pausedBadge: {
    position: 'absolute',
    alignSelf: 'center',
    top: '44%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: 'rgba(13, 0, 24, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.45)',
  },
  pausedText: {
    color: '#FFE8F0',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  captionOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 14,
    gap: 4,
  },
  captionMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  captionCategory: {
    color: '#FFD700',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.6,
  },
  captionDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: 'rgba(255, 215, 0, 0.65)',
  },
  captionMeta: {
    color: 'rgba(255, 232, 240, 0.74)',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  captionTitle: {
    color: '#FFFFFF',
    fontSize: 23,
    lineHeight: 28,
    fontWeight: '700',
    fontFamily: SERIF,
    textShadowColor: 'rgba(10, 0, 20, 0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  captionText: {
    color: 'rgba(255, 232, 240, 0.90)',
    fontSize: 13,
    lineHeight: 19,
  },
  deck: {
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 105, 180, 0.28)',
  },
  deckControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  playButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 215, 0, 0.65)',
  },
  playButtonCompact: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  deckInfo: {
    flex: 1,
    minWidth: 0,
    marginLeft: 2,
  },
  deckEyebrow: {
    color: '#FFD700',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  deckStatus: {
    color: 'rgba(255, 232, 240, 0.85)',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  deckChip: {
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 215, 0, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.36)',
  },
  deckChipText: {
    color: '#FFD700',
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  iconPillBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 105, 180, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 192, 224, 0.28)',
  },
  iconPillBtnActive: {
    backgroundColor: 'rgba(255, 215, 0, 0.2)',
    borderColor: 'rgba(255, 215, 0, 0.55)',
  },
  filmstripWrap: {
    gap: 7,
  },
  filmstripHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  filmstripTitle: {
    color: '#FFD700',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.8,
  },
  filmstripCount: {
    color: 'rgba(255, 232, 240, 0.72)',
    fontSize: 10.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  filmstrip: {
    gap: 8,
    paddingHorizontal: 2,
    paddingVertical: 4,
  },
  thumb: {
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 224, 240, 0.18)',
    backgroundColor: '#1A0828',
  },
  thumbActive: {
    borderColor: '#FFD700',
    borderWidth: 2.2,
    transform: [{ scale: 1.05 }],
  },
  thumbDim: {
    backgroundColor: 'rgba(13, 0, 24, 0.44)',
  },
  thumbActivePip: {
    position: 'absolute',
    bottom: 4,
    alignSelf: 'center',
    width: 16,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#FFD700',
  },
});
