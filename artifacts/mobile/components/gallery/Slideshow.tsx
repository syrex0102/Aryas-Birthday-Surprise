import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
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
  const height = Math.min(Math.round(width * 1.25), Math.round(viewportHeight * 0.62), 560);
  const [layers, setLayers] = useState({
    current: currentSlideIndex ?? 0,
    previous: currentSlideIndex ?? 0,
  });
  const [playing, setPlaying] = useState(true);
  const [focused, setFocused] = useState(true);
  const fade = useRef(new Animated.Value(1)).current;
  const progress = useRef(new Animated.Value(0)).current;
  const stripRef = useRef<ScrollView>(null);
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
    if (!focused || !appForeground) return;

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
  }, [index, fade, focused, appForeground]);

  useEffect(() => {
    progress.setValue(0);
    animElapsedFraction.current = 0;
  }, [index, progress]);

  useEffect(() => {
    if (!playing || !focused || !appForeground || isViewerOpen || total < 2) return;
    const start = animElapsedFraction.current >= 1 ? 0 : animElapsedFraction.current;
    progress.setValue(start);
    animStartTime.current = Date.now() - start * SLIDE_MS;
    const remaining = Math.max(1, SLIDE_MS * (1 - start));
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: remaining,
      easing: Easing.linear,
      useNativeDriver: false,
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
  }, [playing, focused, appForeground, isViewerOpen, index, total, goTo, progress]);

  useEffect(() => {
    if (layers.current >= total && total > 0) setLayers({ current: 0, previous: 0 });
  }, [total, layers]);

  useEffect(() => {
    stripRef.current?.scrollTo({ x: Math.max(0, index * 64 - width / 2 + 27), animated: true });
  }, [index, width]);

  if (!item) return null;

  const previousItem = items[Math.min(layers.previous, total - 1)];
  const liked = isLiked(item.id);

  return (
    <View style={{ width, alignSelf: 'center', gap: 16 }}>
    <View style={[styles.glow, { width: width - 24, top: 24, height: height - 40 }]} pointerEvents="none" />
    <View style={[styles.frame, { width, height }]}>
      {previousItem && previousItem.id !== item.id && (
        <View style={StyleSheet.absoluteFill}>
          <Photo item={previousItem} transition={0} containPortraits={false} />
        </View>
      )}
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            opacity: fade,
            transform: Platform.OS === 'android' ? undefined : [
              {
                scale: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [1, 1.05],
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
        />
      </Animated.View>

      <LinearGradient
        pointerEvents="none"
        colors={['rgba(10,2,20,0.45)', 'rgba(10,2,20,0)', 'rgba(10,2,20,0)', 'rgba(10,2,20,0.68)']}
        locations={[0, 0.16, 0.58, 1]}
        style={StyleSheet.absoluteFill}
      />

      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => onOpen(index)}
        accessibilityRole="button"
        accessibilityLabel={`Open ${item.title} full screen`}
      />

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
                      width: progress.interpolate({
                        inputRange: [0, 1],
                        outputRange: ['0%', '100%'],
                      }),
                    },
                  ]}
                />
              )}
            </View>
          </Pressable>
        ))}
      </View>

      <View style={styles.topRow} pointerEvents="box-none">
        <GlassView radius={16} intensity={40} style={styles.counterChip}>
          <Text style={styles.counterText}>
            {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
          </Text>
        </GlassView>
        <HeartButton liked={liked} label={item.title} onPress={() => onToggleLike(item.id)} />
      </View>

      <View style={styles.bottom} pointerEvents="box-none">
        <GlassView
          radius={compact ? 18 : 20}
          intensity={50}
          floating
          style={[styles.captionCard, compact && styles.captionCardCompact]}
        >
          <Text style={[styles.captionKicker, compact && styles.captionKickerCompact]}>
            {item.category.toUpperCase()}
          </Text>
          <Text style={[styles.captionTitle, compact && styles.captionTitleCompact]} numberOfLines={1}>
            {item.title}
          </Text>
          <Text
            style={[styles.captionText, compact && styles.captionTextCompact]}
            numberOfLines={1}
            accessibilityLabel={item.caption}
          >
            {item.caption}
          </Text>
        </GlassView>

        <GlassView
          radius={34}
          intensity={60}
          floating
          style={[styles.controls, compact && styles.controlsCompact]}
        >
          <GlassIconButton label="Previous photo" onPress={() => goTo(index - 1)} size={compact ? 34 : 38}>
            <AppIcon name="chevron-left" size={compact ? 18 : 22} color="#FFF1F7" />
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
            <AppIcon name={playing ? 'pause' : 'play'} size={compact ? 18 : 22} color="#FFFFFF" />
          </Pressable>
          <GlassIconButton label="Next photo" onPress={() => goTo(index + 1)} size={compact ? 34 : 38}>
            <AppIcon name="chevron-right" size={compact ? 18 : 22} color="#FFF1F7" />
          </GlassIconButton>
          <View style={styles.controlDivider} />
          <GlassIconButton label="View full screen" onPress={() => onOpen(index)} size={compact ? 34 : 38}>
            <AppIcon name="maximize" size={compact ? 16 : 18} color="#FFF1F7" />
          </GlassIconButton>
        </GlassView>
      </View>
    </View>

    <ScrollView
      ref={stripRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.filmstrip}
      accessibilityLabel="Slideshow thumbnails"
    >
      {items.map((entry, thumb) => {
        const active = thumb === index;
        return (
          <Pressable
            key={entry.id}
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
              recyclingKey={String(entry.id)}
              accessible={false}
            />
            {!active && <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(10,2,20,0.35)' }]} />}
          </Pressable>
        );
      })}
    </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  glow: {
    position: 'absolute',
    alignSelf: 'center',
    borderRadius: 40,
    backgroundColor: 'rgba(255,70,150,0.45)',
    boxShadow: '0 30px 80px 20px rgba(255,70,150,0.55)',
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
    opacity: 0.9,
  },
  thumbActive: {
    borderColor: '#FF8DBA',
    borderWidth: 2.5,
    transform: [{ scale: 1.08 }],
    opacity: 1,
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
    backgroundColor: '#FFFFFF',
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
    paddingVertical: 8,
  },
  counterText: {
    color: '#FFF1F7',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  bottom: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 10,
    gap: 8,
    alignItems: 'center',
  },
  captionCard: {
    alignSelf: 'stretch',
    paddingHorizontal: 12,
    paddingVertical: 7,
    gap: 1,
  },
  captionCardCompact: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    gap: 1,
  },
  captionKicker: {
    color: '#FFB8D3',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  captionKickerCompact: {
    fontSize: 8,
    letterSpacing: 1.2,
  },
  captionTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
    fontFamily: SERIF,
  },
  captionTitleCompact: {
    fontSize: 15,
    lineHeight: 19,
  },
  captionText: {
    color: 'rgba(255,240,247,0.9)',
    fontSize: 11,
    lineHeight: 15,
  },
  captionTextCompact: {
    fontSize: 10,
    lineHeight: 13,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  controlsCompact: {
    gap: 6,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  playOuter: {
    width: 50,
    height: 50,
    borderRadius: 25,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.7)',
    boxShadow: '0 8px 24px rgba(255,70,150,0.55), inset 0 1px 1px rgba(255,255,255,0.8)',
  },
  playOuterCompact: {
    width: 42,
    height: 42,
    borderRadius: 21,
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
    height: 26,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
});
