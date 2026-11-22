import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, FlatList, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import AppIcon from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import type { GalleryItem } from '@/data/gallery';
import { GlassIconButton, HeartButton, Photo, SERIF, selectionFeedback } from './shared';

/** Every photo gets the same five seconds of active playback after it loads. */
export const SLIDE_MS = 5000;
const FADE_MS = 800;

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
  const { appForeground } = useAdaptivePerformance();
  const total = items.length;
  const compact = viewportHeight < 820;
  // Perfectly proportioned frame height so the photo shines with full visibility
  const height = Math.min(Math.round(width * 1.25), Math.round(viewportHeight * 0.54), 480);
  const [layers, setLayers] = useState({
    current: currentSlideIndex ?? 0,
    previous: currentSlideIndex ?? 0,
  });
  const [playing, setPlaying] = useState(true);
  const [focused, setFocused] = useState(true);
  const [loadedItemId, setLoadedItemId] = useState<number | null>(null);
  const fade = useRef(new Animated.Value(1)).current;
  const progress = useRef(new Animated.Value(0)).current;
  const stripRef = useRef<FlatList<GalleryItem>>(null);
  const animStartTime = useRef<number>(Date.now());
  const animElapsedFraction = useRef<number>(0);

  // Sync if currentSlideIndex from parent changes (e.g. exiting full screen)
  useEffect(() => {
    if (typeof currentSlideIndex === 'number' && currentSlideIndex !== layers.current && currentSlideIndex < total) {
      setLayers((state) => ({ current: currentSlideIndex, previous: state.current }));
    }
  }, [currentSlideIndex, total]);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const goTo = useCallback(
    (next: number) => {
      if (total === 0) return;
      const wrapped = (next + total) % total;
      setLayers((state) => ({ current: wrapped, previous: state.current }));
      onSlideChange?.(wrapped);
    },
    [total, onSlideChange],
  );

  const index = Math.min(layers.current, Math.max(total - 1, 0));
  const item = items[index];

  useEffect(() => {
    fade.setValue(0);
    if (!focused || !appForeground || loadedItemId !== item?.id) return;

    const animation = Animated.timing(fade, {
      toValue: 1,
      duration: FADE_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished) {
        setLayers((state) => ({ ...state, previous: state.current }));
      }
    });
    return () => animation.stop();
  }, [index, item?.id, loadedItemId, fade, focused, appForeground]);

  useEffect(() => {
    progress.setValue(0);
    animElapsedFraction.current = 0;
    setLoadedItemId(null);
  }, [index, item?.id, progress]);

  useEffect(() => {
    if (!playing || !focused || !appForeground || isViewerOpen || total < 2 || loadedItemId !== item?.id) return;
    const start = animElapsedFraction.current >= 1 ? 0 : animElapsedFraction.current;
    progress.setValue(start);
    animStartTime.current = Date.now() - start * SLIDE_MS;
    const remaining = Math.max(1, SLIDE_MS * (1 - start));
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: remaining,
      easing: Easing.linear,
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start(({ finished }) => {
      if (finished) {
        animElapsedFraction.current = 0;
        goTo(index + 1);
      }
    });
    return () => {
      animElapsedFraction.current = Math.min(1, Math.max(0, (Date.now() - animStartTime.current) / SLIDE_MS));
      animation.stop();
    };
  }, [playing, focused, appForeground, isViewerOpen, index, item?.id, loadedItemId, total, goTo, progress]);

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

      {/* Main Slideshow Photo Frame: 100% visible without any captions or controls blocking the photo */}
      <View style={[styles.frame, { width, height }]}>
        {previousItem && previousItem.id !== item.id && (
          <View style={StyleSheet.absoluteFill}>
            <Photo
              item={previousItem}
              transition={0}
              containPortraits={false}
              cachePolicy="memory-disk"
              priority="low"
            />
          </View>
        )}
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              opacity: fade,
              transform: [
                {
                  scale: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [1, 1.035],
                  }),
                },
              ],
            },
          ]}
        >
          <Photo
            item={item}
            transition={0}
            containPortraits={false}
            cachePolicy="memory-disk"
            priority="high"
            onLoad={() => setLoadedItemId(item.id)}
            onError={() => setLoadedItemId(item.id)}
          />
        </Animated.View>

        {/* Subtle top gradient so story segments and like button stay legible without darkening the photo */}
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(10,2,20,0.48)', 'rgba(10,2,20,0)']}
          locations={[0, 0.20]}
          style={StyleSheet.absoluteFill}
        />

        {/* Tap photo to open full screen */}
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => onOpen(index)}
          accessibilityRole="button"
          accessibilityLabel={`Open ${item.title} full screen`}
        />

        {/* Top Story Segments */}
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
                {segment < index && <View style={[styles.segmentFill, { width: '100%' }]} />}
                {segment === index && (
                  <Animated.View
                    style={[
                      styles.segmentFill,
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

        {/* Top Row: Counter Badge and Heart Like Button */}
        <View style={styles.topRow} pointerEvents="box-none">
          <GlassView radius={16} intensity={40} style={styles.counterChip}>
            <Text style={styles.counterText}>
              {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
            </Text>
          </GlassView>
          <HeartButton liked={liked} label={item.title} onPress={() => onToggleLike(item.id)} />
        </View>
      </View>

      {/* Dedicated Photo Controls & Story Card: Cleanly placed below the photo so it NEVER obscures Arya */}
      <GlassView
        radius={22}
        intensity={45}
        floating
        style={styles.detailsCard}
      >
        {/* Controls Row */}
        <View style={styles.controlsRow}>
          <View style={styles.categoryBadge}>
            <Text style={styles.captionKicker}>{item.category.toUpperCase()}</Text>
          </View>

          <View style={styles.playbackGroup}>
            <GlassIconButton label="Previous photo" onPress={() => goTo(index - 1)} size={compact ? 32 : 36}>
              <AppIcon name="chevron-left" size={compact ? 17 : 19} color="#FFF1F7" />
            </GlassIconButton>
            <Pressable
              onPress={() => {
                selectionFeedback();
                setPlaying((value) => !value);
              }}
              accessibilityRole="button"
              accessibilityLabel={playing ? 'Pause slideshow' : 'Play slideshow'}
              style={({ pressed }) => [styles.playOuter, compact && styles.playOuterCompact, pressed && { transform: [{ scale: 0.94 }] }]}
            >
              <LinearGradient
                colors={['rgba(255,190,220,0.95)', 'rgba(255,92,160,0.85)']}
                start={{ x: 0.2, y: 0 }}
                end={{ x: 0.8, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <LinearGradient
                pointerEvents="none"
                colors={['rgba(255,255,255,0.75)', 'rgba(255,255,255,0)']}
                locations={[0, 0.55]}
                style={styles.playSheen}
              />
              <AppIcon name={playing ? 'pause' : 'play'} size={compact ? 16 : 18} color="#FFFFFF" />
            </Pressable>
            <GlassIconButton label="Next photo" onPress={() => goTo(index + 1)} size={compact ? 32 : 36}>
              <AppIcon name="chevron-right" size={compact ? 17 : 19} color="#FFF1F7" />
            </GlassIconButton>
            <View style={styles.controlDivider} />
            <GlassIconButton label="View full screen" onPress={() => onOpen(index)} size={compact ? 32 : 36}>
              <AppIcon name="maximize" size={compact ? 15 : 16} color="#FFF1F7" />
            </GlassIconButton>
          </View>
        </View>

        <View style={styles.cardDivider} />

        {/* Photo Story & Details */}
        <View style={styles.storyWrap}>
          <View style={styles.captionHeaderRow}>
            <Text style={styles.captionTitle} numberOfLines={1}>
              {item.title}
            </Text>
            <Pressable
              onPress={() => {
                selectionFeedback();
                onOpen(index);
              }}
              accessibilityRole="button"
              accessibilityLabel="Tap to open full screen"
              style={styles.expandPrompt}
            >
              <Text style={styles.expandPromptText}>Full view</Text>
              <AppIcon name="arrow-up-right" size={13} color="#FFB8D3" />
            </Pressable>
          </View>
          <Text
            style={styles.captionText}
            accessibilityLabel={item.caption}
          >
            {item.caption}
          </Text>
        </View>
      </GlassView>

      {/* Thumbnail Filmstrip */}
      <FlatList
        ref={stripRef}
        data={items}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyExtractor={(entry) => String(entry.id)}
        getItemLayout={(_, thumb) => ({ length: 64, offset: thumb * 64, index: thumb })}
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
              style={[styles.thumb, active && styles.thumbActive]}
            >
              <Image
                source={entry.source}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                contentPosition="top"
                cachePolicy="disk"
                allowDownscaling
                priority="low"
                recyclingKey={String(entry.id)}
                accessible={false}
              />
              {!active && <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(10,2,20,0.35)' }]} />}
            </Pressable>
          );
        }}
        extraData={index}
        initialNumToRender={5}
        maxToRenderPerBatch={4}
        windowSize={3}
        removeClippedSubviews={Platform.OS === 'android'}
        onScrollToIndexFailed={({ index: failedIndex }) => {
          stripRef.current?.scrollToOffset({ offset: failedIndex * 64, animated: false });
        }}
        contentContainerStyle={styles.filmstrip}
        accessibilityLabel="Slideshow thumbnails"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  glow: {
    position: 'absolute',
    alignSelf: 'center',
    borderRadius: 40,
    backgroundColor: 'rgba(255,70,150,0.38)',
    ...(Platform.OS === 'web'
      ? {
          boxShadow: '0 25px 70px 18px rgba(255,70,150,0.48)',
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
  filmstrip: {
    gap: 10,
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  thumb: {
    width: 54,
    height: 70,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.18)',
    opacity: 0.88,
  },
  thumbActive: {
    borderColor: '#FF8DBA',
    borderWidth: 2.5,
    transform: [{ scale: 1.08 }],
    opacity: 1,
    shadowColor: '#FF69B4',
    shadowOpacity: 0.5,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: Platform.OS === 'android' ? 0 : 4,
  },
  frame: {
    alignSelf: 'center',
    borderRadius: 32,
    overflow: 'hidden',
    backgroundColor: '#1A0B26',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  segments: {
    position: 'absolute',
    top: 12,
    left: 14,
    right: 14,
    flexDirection: 'row',
    gap: 4,
  },
  segmentButton: {
    flex: 1,
    height: 24,
    justifyContent: 'center',
  },
  segmentTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.28)',
    overflow: 'hidden',
  },
  segmentFill: {
    height: '100%',
    width: '100%',
    backgroundColor: '#FFFFFF',
    transformOrigin: 'left',
  },
  topRow: {
    position: 'absolute',
    top: 26,
    left: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  counterChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  counterText: {
    color: '#FFF1F7',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  playOuter: {
    width: 42,
    height: 42,
    borderRadius: 21,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.7)',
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
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  playSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '60%',
  },
  controlDivider: {
    width: 1,
    height: 20,
    backgroundColor: 'rgba(255,255,255,0.22)',
    marginHorizontal: 2,
  },
  detailsCard: {
    alignSelf: 'stretch',
    paddingHorizontal: 16,
    paddingVertical: 13,
    gap: 10,
    backgroundColor: 'rgba(26, 8, 38, 0.52)',
    borderWidth: 1,
    borderColor: 'rgba(255, 140, 195, 0.20)',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  playbackGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
  },
  storyWrap: {
    gap: 4,
  },
  captionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  categoryBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 105, 180, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 215, 0.35)',
  },
  captionKicker: {
    color: '#FFB8D3',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  expandPrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  expandPromptText: {
    color: '#FFB8D3',
    fontSize: 10,
    fontWeight: '700',
  },
  captionTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    lineHeight: 23,
    fontWeight: '700',
    fontFamily: SERIF,
  },
  captionText: {
    color: 'rgba(255, 240, 247, 0.88)',
    fontSize: 12,
    lineHeight: 17,
  },
});
