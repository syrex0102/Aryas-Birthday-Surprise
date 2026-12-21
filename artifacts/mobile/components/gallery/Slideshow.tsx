import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, FlatList, PanResponder, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useScreenFocused } from '@/components/TabScene';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import AppIcon from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import SectionSoundtrackBar from '@/components/audio/SectionSoundtrackBar';
import type { GalleryItem } from '@/modules/private-vault/types';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import { GlassIconButton, HeartButton, Photo, SERIF, selectionFeedback } from './shared';
import PrivateVaultImage from '@/modules/private-vault/PrivateVaultImage';

/** Every photo gets the same five seconds of active playback after it loads. */
export const SLIDE_MS = 5000;
const FADE_MS = 260;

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
  const enableKenBurns = !(Platform.OS === 'android' && tier === 'low');
  const total = items.length;
  const compact = viewportHeight < 820;
  // Cinema frame: tall enough to let portraits breathe, capped so the
  // caption overlay and control deck stay visible without scrolling.
  const height = Math.min(Math.round(width * 1.26), Math.round(viewportHeight * 0.6), 510);
  const [layers, setLayers] = useState({
    current: currentSlideIndex ?? 0,
    previous: currentSlideIndex ?? 0,
  });
  const [playing, setPlaying] = useState(true);
  const focused = useScreenFocused();
  const [loadedItemId, setLoadedItemId] = useState<number | null>(null);
  const [entranceCompleteItemId, setEntranceCompleteItemId] = useState<number | null>(null);
  const fade = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(0)).current;
  const stripRef = useRef<FlatList<GalleryItem>>(null);
  const activeItemIdRef = useRef<number | null>(null);
  const currentIndexRef = useRef(layers.current);
  const fullyDisplayedIndexRef = useRef(layers.current);
  const lastPropSlideIndexRef = useRef(currentSlideIndex);
  const displayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const displayStartedAtRef = useRef<number | null>(null);
  const elapsedDisplayMsRef = useRef(0);

  const goTo = useCallback(
    (next: number) => {
      if (total === 0) return;
      const wrapped = (next + total) % total;
      if (wrapped === currentIndexRef.current) return;
      const previousVisible = currentIndexRef.current;
      currentIndexRef.current = wrapped;
      lastPropSlideIndexRef.current = wrapped;
      activeItemIdRef.current = items[wrapped]?.id ?? null;
      if (displayTimerRef.current) clearTimeout(displayTimerRef.current);
      displayTimerRef.current = null;
      displayStartedAtRef.current = null;
      elapsedDisplayMsRef.current = 0;
      progress.stopAnimation();
      progress.setValue(0);
      fade.stopAnimation();
      fade.setValue(0.01);
      setLoadedItemId(null);
      setEntranceCompleteItemId(null);
      setLayers({ current: wrapped, previous: previousVisible });
      onSlideChange?.(wrapped);
    },
    [total, items, onSlideChange, fade, progress],
  );

  const index = Math.min(layers.current, Math.max(total - 1, 0));
  const item = items[index];
  activeItemIdRef.current = item?.id ?? null;

  useEffect(() => {
    if (
      typeof currentSlideIndex === 'number' &&
      currentSlideIndex !== lastPropSlideIndexRef.current &&
      currentSlideIndex >= 0 &&
      currentSlideIndex < total
    ) {
      lastPropSlideIndexRef.current = currentSlideIndex;
      if (currentSlideIndex !== currentIndexRef.current) {
        goTo(currentSlideIndex);
      }
    }
  }, [currentSlideIndex, goTo, total]);

  useEffect(() => {
    const itemId = item?.id;
    if (itemId === undefined || loadedItemId === itemId) return;
    // Failsafe so cached Android images never get stuck invisible if onLoad coalesces or fires synchronously.
    const fallbackTimer = setTimeout(() => {
      if (activeItemIdRef.current === itemId) {
        setLoadedItemId(itemId);
      }
    }, 240);
    return () => clearTimeout(fallbackTimer);
  }, [item?.id, loadedItemId]);

  useEffect(() => {
    if (!unlocked || !focused || total <= 1) return;
    const nextItem = items[(index + 1) % total];
    const prevItem = items[(index - 1 + total) % total];
    if (nextItem) void loadPrivateImage(nextItem.assetId).catch(() => undefined);
    if (prevItem && prevItem.id !== nextItem?.id) {
      void loadPrivateImage(prevItem.assetId).catch(() => undefined);
    }
  }, [focused, index, items, loadPrivateImage, total, unlocked]);

  useEffect(() => {
    const itemId = item?.id;
    if (
      itemId === undefined ||
      !focused ||
      !appForeground ||
      loadedItemId !== itemId ||
      entranceCompleteItemId === itemId
    ) return;

    fade.stopAnimation();
    const animation = Animated.timing(fade, {
      toValue: 1,
      duration: FADE_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished && activeItemIdRef.current === itemId) {
        setEntranceCompleteItemId(itemId);
        fullyDisplayedIndexRef.current = index;
        setLayers((state) => ({ ...state, previous: index }));
      }
    });
    return () => animation.stop();
  }, [item?.id, loadedItemId, entranceCompleteItemId, fade, focused, appForeground, index]);

  useEffect(() => {
    const itemId = item?.id;
    if (
      !playing ||
      !focused ||
      !appForeground ||
      isViewerOpen ||
      total < 2 ||
      itemId === undefined ||
      loadedItemId !== itemId ||
      entranceCompleteItemId !== itemId
    ) return;

    let active = true;
    const startedAt = Date.now() - elapsedDisplayMsRef.current;
    displayStartedAtRef.current = startedAt;
    const elapsed = Math.min(SLIDE_MS, Math.max(0, Date.now() - startedAt));
    const remaining = Math.max(1, SLIDE_MS - elapsed);
    progress.setValue(elapsed / SLIDE_MS);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: remaining,
      easing: Easing.linear,
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();

    const advanceWhenVisibleForFullDuration = () => {
      if (!active) return;
      const timeLeft = SLIDE_MS - (Date.now() - startedAt);
      if (timeLeft > 0) {
        displayTimerRef.current = setTimeout(advanceWhenVisibleForFullDuration, timeLeft);
        return;
      }

      displayTimerRef.current = null;
      displayStartedAtRef.current = null;
      elapsedDisplayMsRef.current = 0;
      animation.stop();
      if (activeItemIdRef.current === itemId) goTo(currentIndexRef.current + 1);
    };
    displayTimerRef.current = setTimeout(advanceWhenVisibleForFullDuration, remaining);

    return () => {
      active = false;
      if (displayTimerRef.current) clearTimeout(displayTimerRef.current);
      displayTimerRef.current = null;
      if (activeItemIdRef.current === itemId && displayStartedAtRef.current === startedAt) {
        elapsedDisplayMsRef.current = Math.min(SLIDE_MS, Math.max(0, Date.now() - startedAt));
      }
      displayStartedAtRef.current = null;
      animation.stop();
    };
  }, [
    playing,
    focused,
    appForeground,
    isViewerOpen,
    index,
    item?.id,
    loadedItemId,
    entranceCompleteItemId,
    total,
    goTo,
    progress,
  ]);

  // Horizontal swipe on the cinema frame moves to the next or previous memory.
  // Vertical drags are left to the parent ScrollView.
  const goToRef = useRef(goTo);
  goToRef.current = goTo;
  const swipeResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, gesture) =>
        Math.abs(gesture.dx) > 14 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.4,
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dx <= -42 || gesture.vx <= -0.35) {
          selectionFeedback();
          goToRef.current(currentIndexRef.current + 1);
        } else if (gesture.dx >= 42 || gesture.vx >= 0.35) {
          selectionFeedback();
          goToRef.current(currentIndexRef.current - 1);
        }
      },
    }),
  ).current;

  const thumbWidth = compact ? 48 : 54;
  const thumbHeight = compact ? 60 : 68;
  const thumbStep = thumbWidth + 8;

  useEffect(() => {
    if (layers.current >= total && total > 0) setLayers({ current: 0, previous: 0 });
  }, [total, layers]);

  useEffect(() => {
    stripRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 });
  }, [index, width]);

  if (!item) return null;

  const previousItem = items[Math.min(layers.previous, total - 1)];
  const liked = isLiked(item.id);
  const pad2 = (value: number) => String(value).padStart(2, '0');
  // Ken Burns: even slides slowly zoom in, odd slides slowly zoom out from
  // slightly closer, so the slideshow breathes instead of only pushing in.
  const zoomIn = index % 2 === 0;
  const zoomScale = progress.interpolate({
    inputRange: [0, 1],
    outputRange: zoomIn ? [1, 1.09] : [1.09, 1],
  });

  return (
    <View style={{ width, alignSelf: 'center', gap: compact ? 10 : 14 }}>
      {/* Ambient bloom behind the cinema frame (skipped on low-tier devices) */}
      {!(Platform.OS === 'android' && tier === 'low') && (
        <View style={[styles.glow, { width: width - 40, top: 24, height: height - 48 }]} pointerEvents="none" />
      )}

      {/* Cinema frame */}
      <View style={[styles.frame, { width, height }]} {...swipeResponder.panHandlers}>
        <LinearGradient
          pointerEvents="none"
          colors={['#1E0A30', '#12051F', '#210A2E']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        {previousItem && previousItem.id !== item.id && (
          <View key={`prev-${previousItem.id}`} style={StyleSheet.absoluteFill}>
            <Photo item={previousItem} transition={0} containPortraits={false} priority="low" />
          </View>
        )}
        <Animated.View
          key={`slide-${item.id}`}
          style={[
            StyleSheet.absoluteFill,
            enableKenBurns ? { opacity: fade, transform: [{ scale: zoomScale }] } : { opacity: fade },
          ]}
        >
          <Photo
            item={item}
            transition={0}
            containPortraits={false}
            priority="high"
            onLoad={() => {
              if (activeItemIdRef.current === item.id) setLoadedItemId(item.id);
            }}
            onError={() => {
              if (activeItemIdRef.current === item.id) setLoadedItemId(item.id);
            }}
          />
        </Animated.View>

        {/* Top vignette for progress + counter legibility */}
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(8,2,16,0.62)', 'rgba(8,2,16,0)']}
          locations={[0, 1]}
          style={styles.topScrim}
        />
        {/* Bottom scrim under the caption overlay */}
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(8,2,16,0)', 'rgba(10,2,20,0.55)', 'rgba(8,2,16,0.92)']}
          locations={[0, 0.45, 1]}
          style={styles.bottomScrim}
        />

        {/* Tap photo to open full screen */}
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => onOpen(index)}
          accessibilityRole="button"
          accessibilityLabel={`Open ${item.title} full screen`}
        />

        {/* Story progress segments */}
        <View style={styles.segments} pointerEvents="box-none">
          {items.map((entry, segment) => (
            <Pressable
              key={entry.id}
              onPress={() => {
                selectionFeedback();
                goTo(segment);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Go to photo ${segment + 1}: ${entry.title}`}
              accessibilityState={{ selected: segment === index }}
              style={styles.segmentButton}
            >
              <View style={styles.segmentTrack}>
                {segment < index && <View style={styles.segmentFillPast} />}
                {segment === index && (
                  <Animated.View style={[styles.segmentFillActive, { transform: [{ scaleX: progress }] }]} />
                )}
              </View>
            </Pressable>
          ))}
        </View>

        {/* Counter + like */}
        <View style={styles.topRow} pointerEvents="box-none">
          <View style={styles.counterPill}>
            <View style={[styles.liveDot, !playing && styles.liveDotPaused]} />
            <Text style={styles.counterText}>
              {pad2(index + 1)} <Text style={styles.counterMuted}>/ {pad2(total)}</Text>
            </Text>
          </View>
          <HeartButton liked={liked} label={item.title} onPress={() => onToggleLike(item.id)} size={compact ? 36 : 38} />
        </View>

        {!playing && (
          <View pointerEvents="none" style={styles.pausedBadge}>
            <AppIcon name="pause" size={13} color="#FFF3F9" />
            <Text style={styles.pausedText}>PAUSED</Text>
          </View>
        )}

        {/* Editorial caption over the bottom of the frame */}
        <View pointerEvents="none" style={styles.captionOverlay}>
          <View style={styles.captionMetaRow}>
            <Text style={styles.captionCategory}>{item.category.toUpperCase()}</Text>
            <View style={styles.captionDot} />
            <Text style={styles.captionMeta}>MEMORY {pad2(index + 1)}</Text>
          </View>
          <Text style={styles.captionTitle} numberOfLines={2}>
            {item.title}
          </Text>
          <Text style={styles.captionText} numberOfLines={compact ? 2 : 3} accessibilityLabel={item.caption}>
            {item.caption}
          </Text>
        </View>
      </View>

      {/* Playback deck */}
      <GlassView radius={26} intensity={46} floating tintColor="rgba(30, 9, 46, 0.72)" style={styles.deck}>
        <View style={styles.deckControls}>
          <GlassIconButton
            label="Previous photo"
            onPress={() => goTo(currentIndexRef.current - 1)}
            size={compact ? 38 : 42}
          >
            <AppIcon name="chevron-left" size={compact ? 18 : 20} color="#FFF1F7" />
          </GlassIconButton>

          <Pressable
            onPress={() => {
              selectionFeedback();
              setPlaying((value) => !value);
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
              colors={['#FF9BCE', '#FF4D94']}
              start={{ x: 0.15, y: 0 }}
              end={{ x: 0.85, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <AppIcon name={playing ? 'pause' : 'play'} size={compact ? 17 : 19} color="#FFFFFF" />
          </Pressable>

          <GlassIconButton
            label="Next photo"
            onPress={() => goTo(currentIndexRef.current + 1)}
            size={compact ? 38 : 42}
          >
            <AppIcon name="chevron-right" size={compact ? 18 : 20} color="#FFF1F7" />
          </GlassIconButton>

          <View style={styles.deckInfo}>
            <Text style={styles.deckEyebrow}>{playing ? 'AUTO PLAY' : 'ON HOLD'}</Text>
            <Text numberOfLines={1} style={styles.deckStatus}>
              {playing ? `${Math.round(SLIDE_MS / 1000)} seconds per memory` : 'Tap play to continue'}
            </Text>
          </View>

          <Pressable
            onPress={() => {
              selectionFeedback();
              onOpen(index);
            }}
            accessibilityRole="button"
            accessibilityLabel="View full screen"
            hitSlop={8}
            style={({ pressed }) => [styles.fullscreenButton, pressed && { opacity: 0.75 }]}
          >
            <AppIcon name="maximize" size={16} color="#FFD2E6" />
          </Pressable>
        </View>
      </GlassView>

      {/* Filmstrip */}
      <View style={styles.filmstripWrap}>
        <View style={styles.filmstripHeader}>
          <Text style={styles.filmstripTitle}>THE REEL</Text>
          <Text style={styles.filmstripCount}>
            {pad2(index + 1)} · {pad2(total)}
          </Text>
        </View>
        {loadedItemId === item.id ? (
        <FlatList
          ref={stripRef}
          data={items}
          horizontal
          showsHorizontalScrollIndicator={false}
          keyExtractor={(entry) => String(entry.id)}
          getItemLayout={(_, thumb) => ({ length: thumbStep, offset: thumb * thumbStep, index: thumb })}
          renderItem={({ item: entry, index: thumb }) => {
            const active = thumb === index;
            return (
              <Pressable
                onPress={() => {
                  selectionFeedback();
                  goTo(thumb);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Show ${entry.title}`}
                accessibilityState={{ selected: active }}
                style={[styles.thumb, { width: thumbWidth, height: thumbHeight }, active && styles.thumbActive]}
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
                {!active && <View style={[StyleSheet.absoluteFill, styles.thumbDim]} />}
                {active && <View pointerEvents="none" style={styles.thumbActivePip} />}
              </Pressable>
            );
          }}
          extraData={index}
          initialNumToRender={3}
          maxToRenderPerBatch={3}
          windowSize={3}
          removeClippedSubviews={Platform.OS === 'android'}
          onScrollToIndexFailed={({ index: failedIndex }) => {
            stripRef.current?.scrollToOffset({ offset: failedIndex * thumbStep, animated: false });
          }}
          contentContainerStyle={styles.filmstrip}
          accessibilityLabel="Slideshow thumbnails"
        />
        ) : (
          <View style={{ height: thumbHeight, marginVertical: 4 }} />
        )}
      </View>

      {/* Section soundtrack, independent of slide timing */}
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
    borderRadius: 48,
    backgroundColor: 'rgba(255,70,150,0.26)',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 25px 70px 18px rgba(255,70,150,0.40)' }
      : Platform.OS === 'ios'
        ? { shadowColor: '#FF4696', shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.32, shadowRadius: 20 }
        : {}),
  },
  frame: {
    alignSelf: 'center',
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: '#14061F',
    borderWidth: 1,
    borderColor: 'rgba(255, 214, 236, 0.24)',
  },
  topScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 96,
  },
  bottomScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '52%',
  },
  segments: {
    position: 'absolute',
    top: 12,
    left: 14,
    right: 14,
    flexDirection: 'row',
    gap: 3,
  },
  segmentButton: {
    flex: 1,
    height: 18,
    justifyContent: 'center',
  },
  segmentTrack: {
    height: 2.5,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
    overflow: 'hidden',
  },
  segmentFillPast: {
    height: '100%',
    width: '100%',
    backgroundColor: 'rgba(255, 208, 230, 0.86)',
  },
  segmentFillActive: {
    height: '100%',
    width: '100%',
    backgroundColor: '#FFFFFF',
    transformOrigin: 'left',
  },
  topRow: {
    position: 'absolute',
    top: 24,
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
    backgroundColor: 'rgba(14, 4, 26, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255, 220, 240, 0.24)',
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FF6BB0',
  },
  liveDotPaused: {
    backgroundColor: 'rgba(255, 210, 230, 0.55)',
  },
  counterText: {
    color: '#FFF4F9',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    fontVariant: ['tabular-nums'],
  },
  counterMuted: {
    color: 'rgba(255, 226, 240, 0.62)',
    fontWeight: '700',
  },
  pausedBadge: {
    position: 'absolute',
    alignSelf: 'center',
    top: '44%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: 'rgba(14, 4, 26, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 220, 240, 0.30)',
  },
  pausedText: {
    color: '#FFF3F9',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  captionOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 14,
    gap: 5,
  },
  captionMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  captionCategory: {
    color: '#FFB6D8',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.6,
  },
  captionDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: 'rgba(255, 214, 234, 0.6)',
  },
  captionMeta: {
    color: 'rgba(255, 228, 242, 0.72)',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  captionTitle: {
    color: '#FFFBFD',
    fontSize: 24,
    lineHeight: 29,
    fontWeight: '700',
    fontFamily: SERIF,
    textShadowColor: 'rgba(8, 0, 16, 0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  captionText: {
    color: 'rgba(255, 238, 247, 0.90)',
    fontSize: 13,
    lineHeight: 19,
  },
  deck: {
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: 'rgba(255, 186, 224, 0.22)',
  },
  deckControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  playButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.72)',
  },
  playButtonCompact: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  deckInfo: {
    flex: 1,
    minWidth: 0,
    marginLeft: 4,
  },
  deckEyebrow: {
    color: '#FFB6D8',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  deckStatus: {
    color: 'rgba(255, 236, 246, 0.82)',
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 2,
  },
  fullscreenButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 130, 190, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 192, 224, 0.26)',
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
    color: '#F0AFCB',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.8,
  },
  filmstripCount: {
    color: 'rgba(255, 226, 240, 0.72)',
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
    borderColor: 'rgba(255, 224, 240, 0.16)',
    backgroundColor: '#1A0828',
  },
  thumbActive: {
    borderColor: '#FFB0D6',
    borderWidth: 2.2,
    transform: [{ scale: 1.05 }],
  },
  thumbDim: {
    backgroundColor: 'rgba(10, 2, 20, 0.42)',
  },
  thumbActivePip: {
    position: 'absolute',
    bottom: 4,
    alignSelf: 'center',
    width: 16,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#FFE5F2',
  },
});
