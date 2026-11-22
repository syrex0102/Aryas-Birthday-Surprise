import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  FlatList,
  Modal,
  Platform,
  Pressable,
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
import { GlassIconButton, HeartButton, SERIF, selectionFeedback } from './shared';

const SLIDE_DURATION = 5000;

type Props = {
  items: GalleryItem[];
  initialIndex: number;
  isLiked: (id: number) => boolean;
  onToggleLike: (id: number) => void;
  onClose: (lastIndex?: number) => void;
  initialPlaying?: boolean;
};

export default function Viewer({
  items,
  initialIndex,
  isLiked,
  onToggleLike,
  onClose,
  initialPlaying = true,
}: Props) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<GalleryItem>>(null);
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [isPlaying, setIsPlaying] = useState(initialPlaying);
  const [isUserScrolling, setIsUserScrolling] = useState(false);
  const activeIndexRef = useRef(initialIndex);
  activeIndexRef.current = activeIndex;
  const loadedIndexesRef = useRef(new Set<number>());
  const scrollSettleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [readyIndex, setReadyIndex] = useState<number | null>(
    loadedIndexesRef.current.has(initialIndex) ? initialIndex : null,
  );

  const progressAnim = useRef(new Animated.Value(0)).current;
  const activeItem = items[activeIndex] || items[0];

  const goTo = useCallback(
    (next: number) => {
      if (items.length === 0) return;
      const wrapped = (next + items.length) % items.length;
      setActiveIndex(wrapped);
      activeIndexRef.current = wrapped;
      setReadyIndex(loadedIndexesRef.current.has(wrapped) ? wrapped : null);
      progressAnim.setValue(0);
      listRef.current?.scrollToOffset({ offset: wrapped * width, animated: true });
    },
    [items.length, width, progressAnim],
  );

  const onScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (scrollSettleTimer.current) {
        clearTimeout(scrollSettleTimer.current);
        scrollSettleTimer.current = null;
      }
      setIsUserScrolling(false);
      const next = Math.round(event.nativeEvent.contentOffset.x / width);
      const clamped = Math.min(items.length - 1, Math.max(0, next));
      if (clamped !== activeIndexRef.current) {
        setActiveIndex(clamped);
        activeIndexRef.current = clamped;
        setReadyIndex(loadedIndexesRef.current.has(clamped) ? clamped : null);
        progressAnim.setValue(0);
      }
    },
    [items.length, width, progressAnim],
  );

  const onScrollBeginDrag = useCallback(() => {
    if (scrollSettleTimer.current) {
      clearTimeout(scrollSettleTimer.current);
      scrollSettleTimer.current = null;
    }
    setIsUserScrolling(true);
    progressAnim.stopAnimation();
    progressAnim.setValue(0);
  }, [progressAnim]);

  const onScrollEndDrag = useCallback(() => {
    scrollSettleTimer.current = setTimeout(() => {
      scrollSettleTimer.current = null;
      setIsUserScrolling(false);
    }, 250);
  }, []);

  const onMomentumScrollBegin = useCallback(() => {
    if (scrollSettleTimer.current) {
      clearTimeout(scrollSettleTimer.current);
      scrollSettleTimer.current = null;
    }
    setIsUserScrolling(true);
  }, []);

  // Auto-advance slideshow timer in full screen - exact SLIDE_DURATION per photo
  useEffect(() => {
    if (!isPlaying || isUserScrolling || items.length <= 1 || readyIndex !== activeIndex) {
      progressAnim.stopAnimation();
      return;
    }

    progressAnim.setValue(0);
    const animation = Animated.timing(progressAnim, {
      toValue: 1,
      duration: SLIDE_DURATION,
      easing: Easing.linear,
      useNativeDriver: Platform.OS !== 'web',
    });

    const timer = setTimeout(() => {
      goTo(activeIndexRef.current + 1);
    }, SLIDE_DURATION);

    animation.start();

    return () => {
      clearTimeout(timer);
      animation.stop();
    };
  }, [activeIndex, isPlaying, isUserScrolling, items.length, readyIndex, goTo, progressAnim]);

  useEffect(
    () => () => {
      if (scrollSettleTimer.current) clearTimeout(scrollSettleTimer.current);
    },
    [],
  );

  const markImageReady = useCallback((index: number) => {
    loadedIndexesRef.current.add(index);
    if (activeIndexRef.current === index) {
      setReadyIndex(index);
    }
  }, []);

  const togglePlay = useCallback(() => {
    selectionFeedback();
    setIsPlaying((prev) => !prev);
  }, []);

  const handleClose = useCallback(() => {
    onClose(activeIndex);
  }, [onClose, activeIndex]);

  if (!activeItem) return null;

  return (
    <Modal visible animationType="fade" onRequestClose={handleClose} statusBarTranslucent>
      <View style={styles.root}>
        <StatusBar barStyle="light-content" />

        <FlatList
          ref={listRef}
          data={items}
          horizontal
          pagingEnabled
          decelerationRate="fast"
          disableIntervalMomentum
          initialScrollIndex={initialIndex}
          getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
          keyExtractor={(item) => String(item.id)}
          renderItem={({ item, index }) => (
            <View style={{ width, height, justifyContent: 'center', alignItems: 'center' }}>
              {/* Glowing ambient background on iOS/Web; skipped on Android to conserve GPU memory */}
              {Platform.OS !== 'android' && (
                <Image
                  source={item.source}
                  style={[StyleSheet.absoluteFill, { opacity: 0.30 }]}
                  contentFit="cover"
                  blurRadius={32}
                  cachePolicy="disk"
                  priority="low"
                />
              )}
              {/* Full resolution contained image */}
              <Image
                source={item.source}
                style={StyleSheet.absoluteFill}
                contentFit="contain"
                cachePolicy="memory-disk"
                allowDownscaling
                recyclingKey={String(item.id)}
                priority={Math.abs(index - activeIndex) <= 1 ? 'high' : 'low'}
                accessibilityLabel={item.title}
                onLoad={() => markImageReady(index)}
                onError={() => markImageReady(index)}
              />
            </View>
          )}
          onScrollBeginDrag={onScrollBeginDrag}
          onScrollEndDrag={onScrollEndDrag}
          onMomentumScrollBegin={onMomentumScrollBegin}
          onMomentumScrollEnd={onScrollEnd}
          onScrollToIndexFailed={(info) => {
            listRef.current?.scrollToOffset({ offset: info.index * width, animated: false });
          }}
          showsHorizontalScrollIndicator={false}
          initialNumToRender={2}
          maxToRenderPerBatch={2}
          windowSize={3}
          removeClippedSubviews={Platform.OS === 'android'}
          accessibilityLabel="Swipe between photos"
        />

        <LinearGradient
          pointerEvents="none"
          colors={['rgba(10,2,20,0.65)', 'rgba(10,2,20,0)', 'rgba(10,2,20,0)', 'rgba(10,2,20,0.72)']}
          locations={[0, 0.18, 0.60, 1]}
          style={StyleSheet.absoluteFill}
        />

        {/* Top Story Progress Segments */}
        <View style={[styles.segments, { top: insets.top + 8 }]} pointerEvents="box-none">
          {items.map((entry, segment) => (
            <Pressable
              key={entry.id}
              onPress={() => {
                selectionFeedback();
                goTo(segment);
              }}
              style={styles.segmentButton}
              accessibilityRole="button"
              accessibilityLabel={`Go to photo ${segment + 1}`}
            >
              <View style={styles.segmentTrack}>
                {segment < activeIndex && <View style={[styles.segmentFill, { width: '100%' }]} />}
                {segment === activeIndex && (
                  <Animated.View
                    style={[
                      styles.segmentFill,
                      {
                        width: '100%',
                        transform: [{ scaleX: progressAnim }],
                      },
                    ]}
                  />
                )}
              </View>
            </Pressable>
          ))}
        </View>

        {/* Top Control Bar */}
        <View style={[styles.topBar, { top: insets.top + 24 }]} pointerEvents="box-none">
          <GlassIconButton label="Close photo viewer" onPress={handleClose}>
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

        {/* Bottom Caption and Playback Navigation Bar */}
        <View style={[styles.bottom, { bottom: Math.max(insets.bottom, 12) + 8 }]} pointerEvents="box-none">
          <GlassView radius={24} intensity={55} floating style={styles.card}>
            <Text style={styles.kicker}>{activeItem.category.toUpperCase()}</Text>
            <Text style={styles.title} numberOfLines={1}>{activeItem.title}</Text>
            <Text style={styles.caption} numberOfLines={2} accessibilityLabel={activeItem.caption}>
              {activeItem.caption}
            </Text>
            <View style={styles.nav}>
              <GlassIconButton
                label="Previous photo"
                onPress={() => {
                  selectionFeedback();
                  goTo(activeIndex - 1);
                }}
                size={38}
              >
                <Text style={styles.arrow}>‹</Text>
              </GlassIconButton>

              <Pressable
                onPress={togglePlay}
                accessibilityRole="button"
                accessibilityLabel={isPlaying ? 'Pause slideshow' : 'Play slideshow'}
                style={({ pressed }) => [
                  styles.playButton,
                  pressed && { transform: [{ scale: 0.94 }] },
                ]}
              >
                <LinearGradient
                  colors={['rgba(255,190,220,0.95)', 'rgba(255,92,160,0.85)']}
                  start={{ x: 0.2, y: 0 }}
                  end={{ x: 0.8, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <AppIcon name={isPlaying ? 'pause' : 'play'} size={18} color="#FFFFFF" />
              </Pressable>

              <View style={styles.track}>
                <Animated.View
                  style={[
                    styles.fill,
                    {
                      width: '100%',
                      transform: [{ scaleX: progressAnim }],
                    },
                  ]}
                />
              </View>

              <GlassIconButton
                label="Next photo"
                onPress={() => {
                  selectionFeedback();
                  goTo(activeIndex + 1);
                }}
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
  segments: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    gap: 4,
    zIndex: 10,
  },
  segmentButton: {
    flex: 1,
    height: 18,
    justifyContent: 'center',
  },
  segmentTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.25)',
    overflow: 'hidden',
  },
  segmentFill: {
    height: '100%',
    width: '100%',
    backgroundColor: '#FF8AB8',
    transformOrigin: 'left',
  },
  topBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 10,
  },
  counter: {
    paddingHorizontal: 14,
    paddingVertical: 8,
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
    zIndex: 10,
  },
  card: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 520,
    paddingHorizontal: 14,
    paddingVertical: 10,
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
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '700',
    fontFamily: SERIF,
  },
  caption: {
    color: 'rgba(255,240,247,0.9)',
    fontSize: 11,
    lineHeight: 15,
  },
  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  playButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.7)',
  },
  track: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.25)',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    width: '100%',
    backgroundColor: '#FF8AB8',
    transformOrigin: 'left',
  },
  arrow: {
    color: '#FFF1F7',
    fontSize: 26,
    lineHeight: 30,
    fontWeight: '600',
    includeFontPadding: false,
  },
});
