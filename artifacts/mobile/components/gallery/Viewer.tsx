import React, { useCallback, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import AppIcon from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import type { GalleryItem } from '@/data/gallery';
import { GlassIconButton, HeartButton, SERIF } from './shared';

type Props = {
  items: GalleryItem[];
  initialIndex: number;
  isLiked: (id: number) => boolean;
  onToggleLike: (id: number) => void;
  onClose: () => void;
};

export default function Viewer({ items, initialIndex, isLiked, onToggleLike, onClose }: Props) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<GalleryItem>>(null);
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const activeItem = items[activeIndex];

  const onScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const next = Math.round(event.nativeEvent.contentOffset.x / width);
      setActiveIndex(Math.min(items.length - 1, Math.max(0, next)));
    },
    [items.length, width],
  );

  const goTo = useCallback(
    (next: number) => {
      if (next < 0 || next >= items.length) return;
      listRef.current?.scrollToIndex({ index: next, animated: true });
      setActiveIndex(next);
    },
    [items.length],
  );

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <StatusBar barStyle="light-content" />
        <FlatList
          ref={listRef}
          data={items}
          horizontal
          pagingEnabled
          initialScrollIndex={initialIndex}
          getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
          keyExtractor={(item) => String(item.id)}
          renderItem={({ item }) => (
            <View style={{ width, height }}>
              <Image
                source={item.source}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                blurRadius={40}
                cachePolicy="memory-disk"
                recyclingKey={String(item.id)}
                accessible={false}
              />
              <View style={styles.dim} />
              <Image
                source={item.source}
                style={StyleSheet.absoluteFill}
                contentFit="contain"
                cachePolicy="memory-disk"
                recyclingKey={String(item.id)}
                accessibilityLabel={item.title}
              />
            </View>
          )}
          onMomentumScrollEnd={onScrollEnd}
          showsHorizontalScrollIndicator={false}
          initialNumToRender={2}
          windowSize={3}
          accessibilityLabel="Swipe between photos"
        />

        <LinearGradient
          pointerEvents="none"
          colors={['rgba(10,2,20,0.6)', 'rgba(10,2,20,0)', 'rgba(10,2,20,0)', 'rgba(10,2,20,0.7)']}
          locations={[0, 0.2, 0.6, 1]}
          style={StyleSheet.absoluteFill}
        />

        <View style={[styles.topBar, { top: insets.top + 10 }]} pointerEvents="box-none">
          <GlassIconButton label="Close photo viewer" onPress={onClose}>
            <AppIcon name="x" size={20} color="#FFF1F7" />
          </GlassIconButton>
          <GlassView radius={18} intensity={50} style={styles.counter}>
            <Text style={styles.counterText}>
              {String(activeIndex + 1).padStart(2, '0')} / {String(items.length).padStart(2, '0')}
            </Text>
          </GlassView>
          <HeartButton
            size={44}
            liked={isLiked(activeItem.id)}
            label={activeItem.title}
            onPress={() => onToggleLike(activeItem.id)}
          />
        </View>

        <View style={[styles.bottom, { bottom: Math.max(insets.bottom, 12) + 10 }]} pointerEvents="box-none">
          <GlassView radius={26} intensity={55} floating style={styles.card}>
            <Text style={styles.kicker}>{activeItem.category.toUpperCase()}</Text>
            <Text style={styles.title} numberOfLines={1}>{activeItem.title}</Text>
            <Text style={styles.caption} numberOfLines={2} accessibilityLabel={activeItem.caption}>
              {activeItem.caption}
            </Text>
            <View style={styles.nav}>
              <GlassIconButton
                label="Previous photo"
                onPress={() => goTo(activeIndex - 1)}
                disabled={activeIndex === 0}
                size={38}
              >
                <Text style={styles.arrow}>‹</Text>
              </GlassIconButton>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${((activeIndex + 1) / items.length) * 100}%` }]} />
              </View>
              <GlassIconButton
                label="Next photo"
                onPress={() => goTo(activeIndex + 1)}
                disabled={activeIndex === items.length - 1}
                size={38}
              >
                <Text style={styles.arrow}>›</Text>
              </GlassIconButton>
            </View>
          </GlassView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0D0616',
  },
  dim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(13,6,22,0.55)',
  },
  topBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  counter: {
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  counterText: {
    color: '#FFF1F7',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  bottom: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  card: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 520,
    padding: 12,
    gap: 2,
  },
  kicker: {
    color: '#FFB8D3',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '700',
    fontFamily: SERIF,
  },
  caption: {
    color: 'rgba(255,240,247,0.9)',
    fontSize: 12,
    lineHeight: 16,
  },
  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  track: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.25)',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    backgroundColor: '#FF8AB8',
  },
  arrow: {
    color: '#FFF1F7',
    fontSize: 28,
    lineHeight: 32,
    fontWeight: '600',
    includeFontPadding: false,
  },
});
