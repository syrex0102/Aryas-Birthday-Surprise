import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import AppIcon, { type AppIconName } from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import type { GalleryItem } from '@/data/gallery';
import { HeartButton, SERIF, selectionFeedback } from './shared';

export const SLIDE_MS = 5000;
type Props = {
  items: GalleryItem[];
  width: number;
  isLiked: (id: number) => boolean;
  onToggleLike: (id: number) => void;
  onOpen: (index: number) => void;
  suspended?: boolean;
};
const gold = '#FFD35C';
function Control({
  label,
  icon,
  onPress,
  active = false,
}: {
  label: string;
  icon: AppIconName;
  onPress: () => void;
  active?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        selectionFeedback();
        onPress();
      }}
      style={({ pressed }) => [
        styles.control,
        active && styles.selected,
        pressed && { opacity: 0.7 },
      ]}
    >
      <AppIcon name={icon} size={20} color={active ? gold : '#fff7ed'} />
    </Pressable>
  );
}
export default function Slideshow({
  items,
  width,
  isLiked,
  onToggleLike,
  onOpen,
  suspended,
}: Props) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [focused, setFocused] = useState(false);
  const strip = useRef<ScrollView>(null);
  const progress = useRef(new Animated.Value(0)).current;
  const elapsed = useRef(0);
  const total = items.length;
  const go = useCallback(
    (next: number) => setIndex((next + total) % total),
    [total],
  );
  const { height } = useWindowDimensions();
  const wide = width >= 700;
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  useEffect(() => {
    elapsed.current = 0;
    progress.setValue(0);
    strip.current?.scrollTo({
      x: Math.max(0, index * 66 - width / 2 + 30),
      animated: true,
    });
  }, [index, progress, width]);
  useEffect(() => {
    const id = progress.addListener(({ value }) => {
      elapsed.current = value;
    });
    return () => progress.removeListener(id);
  }, [progress]);
  useEffect(() => {
    if (!playing || !focused || suspended || total < 2) return;
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: Math.max(1, (1 - elapsed.current) * SLIDE_MS),
      easing: Easing.linear,
      useNativeDriver: false,
    });
    animation.start(({ finished }) => {
      if (finished) go(index + 1);
    });
    return () => animation.stop();
  }, [playing, focused, suspended, total, go, index, progress]);
  const item = items[index];
  if (!item) return null;
  return (
    <View style={{ width, gap: 12 }}>
      <View style={[styles.exhibit, wide && { flexDirection: 'row' }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${item.title} full screen`}
          onPress={() => onOpen(index)}
          style={[
            styles.stage,
            {
              height: Math.min(height * 0.52, 480),
              width: wide ? '55%' : '100%',
            },
          ]}
        >
          <Image
            source={item.source}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
            transition={220}
            accessibilityLabel={item.title}
          />
        </Pressable>
        <View
          style={[
            styles.notes,
            wide && { flex: 1, padding: 28, justifyContent: 'center' },
          ]}
        >
          <View style={styles.row}>
            <Text style={styles.kicker}>
              FRAME {String(index + 1).padStart(2, '0')} /{' '}
              {String(total).padStart(2, '0')}
            </Text>
            <HeartButton
              liked={isLiked(item.id)}
              label={item.title}
              onPress={() => onToggleLike(item.id)}
            />
          </View>
          <Text style={styles.category}>{item.category.toUpperCase()}</Text>
          <Text style={styles.title}>{item.title}</Text>
          <Text style={styles.caption}>{item.caption}</Text>
          <View style={styles.track}>
            <Animated.View
              style={[
                styles.fill,
                {
                  width: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['0%', '100%'],
                  }),
                },
              ]}
            />
          </View>
          <GlassView
            radius={30}
            intensity={22}
            clear
            floating
            style={styles.controls}
          >
            <Control
              label="Previous photo"
              icon="chevron-left"
              onPress={() => go(index - 1)}
            />
            <Control
              label={playing ? 'Pause slideshow' : 'Play slideshow'}
              icon={playing ? 'pause' : 'play'}
              active
              onPress={() => setPlaying((v) => !v)}
            />
            <Control
              label="Next photo"
              icon="chevron-right"
              onPress={() => go(index + 1)}
            />
            <View style={styles.divider} />
            <Control
              label="View full screen"
              icon="maximize"
              onPress={() => onOpen(index)}
            />
          </GlassView>
        </View>
      </View>
      <ScrollView
        horizontal
        ref={strip}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.film}
        accessibilityLabel="Slideshow thumbnails"
      >
        {items.map((entry, i) => (
          <Pressable
            key={entry.id}
            accessibilityRole="button"
            accessibilityLabel={`Show ${entry.title}`}
            accessibilityState={{ selected: i === index }}
            onPress={() => go(i)}
            style={[styles.thumb, i === index && { borderColor: gold }]}
          >
            <Image
              source={entry.source}
              style={styles.thumbImage}
              contentFit="cover"
              contentPosition="top"
            />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({
  exhibit: {
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#52404b',
    backgroundColor: '#231a24',
  },
  stage: { backgroundColor: '#100d12' },
  notes: { padding: 18, gap: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  kicker: {
    color: '#d6c6cf',
    fontSize: 10,
    letterSpacing: 2,
    fontWeight: '700',
  },
  category: {
    color: '#e6c889',
    fontSize: 10,
    letterSpacing: 1.7,
    fontWeight: '700',
  },
  title: { fontFamily: SERIF, fontSize: 32, color: '#fff7ef' },
  caption: { color: '#e0cfd7', fontSize: 15, lineHeight: 23 },
  track: { height: 2, backgroundColor: '#544450', marginVertical: 12 },
  fill: { height: 2, backgroundColor: '#ddbd7f' },
  controls: {
    alignSelf: 'flex-start',
    padding: 4,
    flexDirection: 'row',
    alignItems: 'center',
  },
  control: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selected: { backgroundColor: 'rgba(0,0,0,.35)' },
  divider: { height: 18, width: 1, backgroundColor: '#685a62' },
  film: { gap: 8, padding: 2 },
  thumb: {
    width: 58,
    height: 64,
    padding: 2,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  thumbImage: { flex: 1, borderRadius: 5 },
});
