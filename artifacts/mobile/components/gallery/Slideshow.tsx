import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import AppIcon from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import type { GalleryItem } from '@/data/gallery';
import { GlassIconButton, HeartButton, Photo, SERIF, selectionFeedback } from './shared';

/** Every photo is shown for exactly this long, whichever way you reach it. */
export const SLIDE_MS = 4000;
const FADE_MS = 700;

type Props = {
  items: GalleryItem[];
  width: number;
  isLiked: (id: number) => boolean;
  onToggleLike: (id: number) => void;
  onOpen: (index: number) => void;
};

export default function Slideshow({ items, width, isLiked, onToggleLike, onOpen }: Props) {
  const total = items.length;
  const height = Math.min(Math.round(width * 1.28), 660);
  const [layers, setLayers] = useState({ current: 0, previous: 0 });
  const [playing, setPlaying] = useState(true);
  const [focused, setFocused] = useState(true);
  const fade = useRef(new Animated.Value(1)).current;
  const progress = useRef(new Animated.Value(0)).current;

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
    },
    [total],
  );

  const index = Math.min(layers.current, Math.max(total - 1, 0));
  const item = items[index];

  useEffect(() => {
    fade.setValue(0);
    const animation = Animated.timing(fade, {
      toValue: 1,
      duration: FADE_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [index, fade]);

  useEffect(() => {
    progress.setValue(0);
  }, [index, progress]);

  useEffect(() => {
    if (!playing || !focused || total < 2) return;
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: SLIDE_MS,
      easing: Easing.linear,
      useNativeDriver: false,
    });
    animation.start(({ finished }) => {
      if (finished) goTo(index + 1);
    });
    return () => animation.stop();
  }, [playing, focused, index, total, goTo, progress]);

  useEffect(() => {
    if (layers.current >= total && total > 0) setLayers({ current: 0, previous: 0 });
  }, [total, layers]);

  if (!item) return null;

  const previousItem = items[Math.min(layers.previous, total - 1)];
  const liked = isLiked(item.id);

  return (
    <View style={[styles.frame, { width, height }]}>
      {previousItem && previousItem.id !== item.id && (
        <View style={StyleSheet.absoluteFill}>
          <Photo item={previousItem} transition={0} />
        </View>
      )}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]}>
        <Photo item={item} transition={0} />
      </Animated.View>

      <LinearGradient
        pointerEvents="none"
        colors={['rgba(10,2,20,0.55)', 'rgba(10,2,20,0)', 'rgba(10,2,20,0)', 'rgba(10,2,20,0.7)']}
        locations={[0, 0.2, 0.55, 1]}
        style={StyleSheet.absoluteFill}
      />

      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => onOpen(index)}
        accessibilityRole="button"
        accessibilityLabel={`Open ${item.title} full screen`}
      />

      <View style={styles.segments} pointerEvents="none">
        {items.map((entry, segment) => (
          <View key={entry.id} style={styles.segmentTrack}>
            {segment < index && <View style={[styles.segmentFill, { width: '100%' }]} />}
            {segment === index && (
              <Animated.View
                style={[
                  styles.segmentFill,
                  { width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) },
                ]}
              />
            )}
          </View>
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
        <GlassView radius={22} intensity={50} floating style={styles.captionCard}>
          <Text style={styles.captionKicker}>{item.category.toUpperCase()}</Text>
          <Text style={styles.captionTitle} numberOfLines={1}>{item.title}</Text>
          <Text style={styles.captionText} numberOfLines={2}>{item.caption}</Text>
        </GlassView>

        <GlassView radius={30} intensity={55} floating style={styles.controls}>
          <GlassIconButton label="Previous photo" onPress={() => goTo(index - 1)} size={42}>
            <Text style={styles.arrow}>‹</Text>
          </GlassIconButton>
          <Pressable
            onPress={() => {
              selectionFeedback();
              setPlaying((value) => !value);
            }}
            accessibilityRole="button"
            accessibilityLabel={playing ? 'Pause slideshow' : 'Play slideshow'}
            style={({ pressed }) => [styles.playButton, pressed && { opacity: 0.8 }]}
          >
            <AppIcon name={playing ? 'pause' : 'play'} size={20} color="#3B0F2A" />
          </Pressable>
          <GlassIconButton label="Next photo" onPress={() => goTo(index + 1)} size={42}>
            <Text style={styles.arrow}>›</Text>
          </GlassIconButton>
        </GlassView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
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
  segmentTrack: {
    flex: 1,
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
    left: 14,
    right: 14,
    bottom: 14,
    gap: 12,
    alignItems: 'center',
  },
  captionCard: {
    alignSelf: 'stretch',
    padding: 14,
    gap: 3,
  },
  captionKicker: {
    color: '#FFB8D3',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.6,
  },
  captionTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
    fontFamily: SERIF,
  },
  captionText: {
    color: 'rgba(255,240,247,0.86)',
    fontSize: 12,
    lineHeight: 18,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  playButton: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,236,245,0.96)',
  },
  arrow: {
    color: '#FFF1F7',
    fontSize: 28,
    lineHeight: 32,
    fontWeight: '600',
    includeFontPadding: false,
  },
});
