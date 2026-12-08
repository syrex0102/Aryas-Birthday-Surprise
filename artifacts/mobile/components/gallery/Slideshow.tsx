import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, FlatList, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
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
  // Perfectly proportioned frame height so the photo shines with full visibility
  const height = Math.min(Math.round(width * 1.25), Math.round(viewportHeight * 0.54), 480);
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

  const thumbWidth = compact ? 50 : 54;
  const thumbHeight = compact ? 66 : 72;
  const thumbStep = thumbWidth + 9;

  useEffect(() => {
    if (layers.current >= total && total > 0) setLayers({ current: 0, previous: 0 });
  }, [total, layers]);

  useEffect(() => {
    stripRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 });
  }, [index, width]);

  if (!item) return null;

  const previousItem = items[Math.min(layers.previous, total - 1)];
  const liked = isLiked(item.id);

  return (
    <View style={{ width, alignSelf: 'center', gap: 12 }}>
      {/* Soft Ambient Glow behind the frame */}
      <View style={[styles.glow, { width: width - 24, top: 20, height: height - 30 }]} pointerEvents="none" />

      {/* Main Slideshow Photo Frame: full unobstructed photography */}
      <View style={[styles.frame, { width, height }]}>
        <LinearGradient
          pointerEvents="none"
          colors={['#2A0F3B', '#180726', '#260C32']}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        {previousItem && previousItem.id !== item.id && (
          <View key={`prev-${previousItem.id}`} style={StyleSheet.absoluteFill}>
            <Photo
              item={previousItem}
              transition={0}
              containPortraits={false}
              priority="low"
            />
          </View>
        )}
        <Animated.View
          key={`slide-${item.id}`}
          style={[
            StyleSheet.absoluteFill,
            enableKenBurns
              ? {
                  opacity: fade,
                  transform: [
                    {
                      scale: progress.interpolate({
                        inputRange: [0, 1],
                        outputRange: [1, 1.035],
                      }),
                    },
                  ],
                }
              : { opacity: fade },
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

        {/* Subtle edge vignettes so story bars and counter read crisply without dimming Arya */}
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(12,3,24,0.52)', 'rgba(12,3,24,0)']}
          locations={[0, 0.24]}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(12,3,24,0)', 'rgba(14,4,26,0.30)']}
          locations={[0.8, 1]}
          style={StyleSheet.absoluteFill}
        />

        {/* Tap photo to open full screen */}
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => onOpen(index)}
          accessibilityRole="button"
          accessibilityLabel={`Open ${item.title} full screen`}
        />

        {/* Delicate Top Story Progress Segments */}
        <View style={styles.segments}>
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
                {segment < index && <View style={[styles.segmentFillPast, { width: '100%' }]} />}
                {segment === index && (
                  <Animated.View
                    style={[
                      styles.segmentFillActive,
                      {
                        width: '100%',
                        transform: [{ scaleX: progress }],
                      },
                    ]}
                  />
                )}
              </View>
            </Pressable>
          ))}
        </View>

        {/* Top Row: Counter Pill and Floating Heart Button */}
        <View style={styles.topRow} pointerEvents="box-none">
          <GlassView radius={16} intensity={42} style={styles.counterChip}>
            <View style={[styles.liveDot, !playing && styles.liveDotPaused]} />
            <Text style={styles.counterText}>
              {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
            </Text>
          </GlassView>
          <HeartButton liked={liked} label={item.title} onPress={() => onToggleLike(item.id)} />
        </View>
      </View>

      {/* Frosted Small Slideshow Memory Filmstrip */}
      <GlassView
        radius={22}
        intensity={42}
        tintColor="rgba(30, 8, 44, 0.74)"
        style={styles.filmstripDock}
      >
        <View style={styles.filmstripHeader}>
          <View style={styles.filmstripLabelRow}>
            <View style={styles.filmstripSparkDot} />
            <Text style={styles.filmstripEyebrow}>MEMORIES STRIP</Text>
          </View>
          <Text style={styles.filmstripCount}>
            {String(index + 1).padStart(2, '0')} of {String(total).padStart(2, '0')}
          </Text>
        </View>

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
                {!active && <View style={[StyleSheet.absoluteFill, styles.thumbDim]} />}
                {active && (
                  <>
                    <View pointerEvents="none" style={styles.thumbActiveTopGleam} />
                    <View style={styles.thumbActivePip} />
                  </>
                )}
              </Pressable>
            );
          }}
          extraData={index}
          initialNumToRender={4}
          maxToRenderPerBatch={3}
          windowSize={3}
          removeClippedSubviews={Platform.OS === 'android'}
          onScrollToIndexFailed={({ index: failedIndex }) => {
            stripRef.current?.scrollToOffset({ offset: failedIndex * thumbStep, animated: false });
          }}
          contentContainerStyle={styles.filmstrip}
          accessibilityLabel="Slideshow thumbnails"
        />
      </GlassView>

      {/* Editorial Memory Story & Playback Card: clean, spacious, never duplicates text */}
      <GlassView
        radius={24}
        intensity={48}
        floating
        tintColor="rgba(34, 10, 48, 0.72)"
        style={styles.detailsCard}
      >
        <View style={styles.topMetaRow}>
          <View style={styles.categoryBadge}>
            <View style={styles.categoryDot} />
            <Text style={styles.captionKicker}>{item.category.toUpperCase()}</Text>
          </View>
          <View style={styles.statusChip}>
            <Text style={styles.statusChipText}>
              {playing ? `Auto · ${Math.round(SLIDE_MS / 1000)}s` : 'Paused'}
            </Text>
          </View>
        </View>

        <View style={styles.storyWrap}>
          <Text style={styles.captionTitle} numberOfLines={2}>
            {item.title}
          </Text>
          <Text style={styles.captionText} accessibilityLabel={item.caption}>
            {item.caption}
          </Text>
        </View>

        <View style={styles.cardDivider} />

        <View style={styles.controlsRow}>
          <View style={styles.playbackGroup}>
            <GlassIconButton
              label="Previous photo"
              onPress={() => goTo(currentIndexRef.current - 1)}
              size={compact ? 36 : 40}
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
                styles.playOuter,
                compact && styles.playOuterCompact,
                pressed && { transform: [{ scale: 0.94 }] },
              ]}
            >
              <LinearGradient
                colors={['#FF9BCE', '#FF4D94']}
                start={{ x: 0.15, y: 0 }}
                end={{ x: 0.85, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <LinearGradient
                pointerEvents="none"
                colors={['rgba(255,255,255,0.65)', 'rgba(255,255,255,0)']}
                locations={[0, 0.52]}
                style={styles.playSheen}
              />
              <AppIcon name={playing ? 'pause' : 'play'} size={compact ? 16 : 18} color="#FFFFFF" />
            </Pressable>
            <GlassIconButton
              label="Next photo"
              onPress={() => goTo(currentIndexRef.current + 1)}
              size={compact ? 36 : 40}
            >
              <AppIcon name="chevron-right" size={compact ? 18 : 20} color="#FFF1F7" />
            </GlassIconButton>
          </View>

          <Pressable
            onPress={() => {
              selectionFeedback();
              onOpen(index);
            }}
            accessibilityRole="button"
            accessibilityLabel="View full screen"
            style={({ pressed }) => [styles.expandPill, pressed && { opacity: 0.8 }]}
          >
            <AppIcon name="maximize" size={14} color="#FFD2E6" />
            <Text style={styles.expandPillText}>Full screen</Text>
          </Pressable>
        </View>
      </GlassView>

      {/* Slideshow Soundtrack Bar — completely independent of photo transitions */}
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
    borderRadius: 40,
    backgroundColor: 'rgba(255,70,150,0.34)',
    ...(Platform.OS === 'web'
      ? {
          boxShadow: '0 25px 70px 18px rgba(255,70,150,0.45)',
        }
      : Platform.OS === 'ios'
        ? {
            shadowColor: '#FF4696',
            shadowOffset: { width: 0, height: 12 },
            shadowOpacity: 0.35,
            shadowRadius: 20,
          }
        : {}),
  },
  filmstripDock: {
    paddingTop: 10,
    paddingBottom: 9,
    paddingHorizontal: 10,
    gap: 7,
    borderWidth: 1,
    borderColor: 'rgba(255, 186, 224, 0.24)',
  },
  filmstripHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  filmstripLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  filmstripSparkDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FF8BC6',
  },
  filmstripEyebrow: {
    color: '#F6BFD9',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  filmstripCount: {
    color: '#FFD7E8',
    fontSize: 10.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  filmstrip: {
    gap: 9,
    paddingHorizontal: 3,
    paddingVertical: 4,
  },
  thumb: {
    borderRadius: 15,
    overflow: 'hidden',
    borderWidth: 1.4,
    borderColor: 'rgba(255, 224, 240, 0.20)',
    backgroundColor: '#1E092C',
  },
  thumbActive: {
    borderColor: '#FFA6D0',
    borderWidth: 2.3,
    transform: [{ scale: 1.07 }],
    shadowColor: '#FF69B4',
    shadowOpacity: 0.5,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: Platform.OS === 'android' ? 0 : 4,
  },
  thumbDim: {
    backgroundColor: 'rgba(12, 3, 24, 0.34)',
  },
  thumbActiveTopGleam: {
    position: 'absolute',
    top: 0,
    left: 6,
    right: 6,
    height: 1.5,
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
  },
  thumbActivePip: {
    position: 'absolute',
    bottom: 4,
    alignSelf: 'center',
    width: 16,
    height: 3.2,
    borderRadius: 2,
    backgroundColor: '#FFE5F2',
  },
  frame: {
    alignSelf: 'center',
    borderRadius: 30,
    overflow: 'hidden',
    backgroundColor: '#1A0B26',
    borderWidth: 1,
    borderColor: 'rgba(255, 204, 232, 0.28)',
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
    height: 22,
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
    backgroundColor: 'rgba(255, 198, 224, 0.82)',
  },
  segmentFillActive: {
    height: '100%',
    width: '100%',
    backgroundColor: '#FFFFFF',
    transformOrigin: 'left',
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
  counterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 7,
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
  playOuter: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.72)',
    ...(Platform.OS === 'web'
      ? {
          boxShadow: '0 8px 22px rgba(255,70,150,0.55), inset 0 1px 1px rgba(255,255,255,0.8)',
        }
      : Platform.OS === 'ios'
        ? {
            shadowColor: '#FF4696',
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.4,
            shadowRadius: 8,
          }
        : {}),
  },
  playOuterCompact: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  playSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '58%',
  },
  detailsCard: {
    alignSelf: 'stretch',
    paddingHorizontal: 17,
    paddingVertical: 15,
    gap: 11,
    backgroundColor: 'rgba(28, 8, 42, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 165, 210, 0.24)',
  },
  topMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  categoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 105, 180, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 188, 222, 0.32)',
  },
  categoryDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#FF98C9',
  },
  captionKicker: {
    color: '#FFC6DF',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  statusChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
  },
  statusChipText: {
    color: 'rgba(255, 228, 240, 0.78)',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  storyWrap: {
    gap: 6,
  },
  captionTitle: {
    color: '#FFF9FC',
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700',
    fontFamily: SERIF,
  },
  captionText: {
    color: 'rgba(255, 236, 246, 0.90)',
    fontSize: 13.5,
    lineHeight: 20,
  },
  cardDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 200, 228, 0.14)',
    marginTop: 2,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  playbackGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  expandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 130, 190, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 192, 224, 0.28)',
  },
  expandPillText: {
    color: '#FFE0EF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
});
