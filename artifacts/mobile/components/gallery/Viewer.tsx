import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  ActivityIndicator,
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import AppIcon from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import type { GalleryItem } from '@/modules/private-vault/types';
import PrivateVaultImage from '@/modules/private-vault/PrivateVaultImage';
import { GlassIconButton, HeartButton, SERIF, selectionFeedback } from './shared';
import { SLIDE_MS } from './Slideshow';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';

type Props = {
  items: GalleryItem[];
  initialIndex: number;
  isLiked: (id: number) => boolean;
  onToggleLike: (id: number) => void;
  onClose: (lastIndex?: number) => void;
  allowAutoplay?: boolean;
  initialPlaying?: boolean;
};

export default function Viewer({
  items,
  initialIndex,
  isLiked,
  onToggleLike,
  onClose,
  allowAutoplay = true,
  initialPlaying = allowAutoplay,
}: Props) {
  const theme = useSanctuaryTheme();
  const { width, height } = useWindowDimensions();
  const glassInkPrimary = theme.isLight ? theme.textPrimary : '#FFF1F7';
  const glassTitleColor = theme.isLight ? theme.textPrimary : '#FFFFFF';
  const glassKickerColor = theme.isLight ? theme.accentSecondary : '#FFB8D3';
  const glassCaptionColor = theme.isLight ? theme.textSecondary : 'rgba(255,240,247,0.92)';
  const trackBg = theme.isLight ? 'rgba(92,38,74,0.18)' : 'rgba(255,255,255,0.25)';
  const { appForeground } = useAdaptivePerformance();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<GalleryItem>>(null);
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [isPlaying, setIsPlaying] = useState(allowAutoplay && initialPlaying);
  const [isUserScrolling, setIsUserScrolling] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [modalEntered, setModalEntered] = useState(false);
  const [failedIndexes, setFailedIndexes] = useState<Set<number>>(() => new Set());
  const activeIndexRef = useRef(initialIndex);
  const loadedIndexesRef = useRef(new Set<number>());
  const pendingAutoIndexRef = useRef<number | null>(null);
  const pendingScrollTargetRef = useRef<number | null>(null);
  const scrollSettleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const displayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const displayStartedAtRef = useRef<number | null>(null);
  const elapsedDisplayMsRef = useRef(0);
  const scrollOffsetRef = useRef(initialIndex * width);
  const [readyIndex, setReadyIndex] = useState<number | null>(null);

  const progressAnim = useRef(new Animated.Value(0)).current;
  const activeItem = items[activeIndex] || items[0];

  const clearScrollSettleTimer = useCallback(() => {
    if (scrollSettleTimer.current) clearTimeout(scrollSettleTimer.current);
    scrollSettleTimer.current = null;
  }, []);

  const settleAtOffset = useCallback(
    (offset: number) => {
      const next = Math.min(items.length - 1, Math.max(0, Math.round(offset / width)));
      if (pendingScrollTargetRef.current !== null && pendingScrollTargetRef.current !== next) return;
      clearScrollSettleTimer();
      scrollOffsetRef.current = offset;
      activeIndexRef.current = next;
      setActiveIndex(next);
      setReadyIndex(loadedIndexesRef.current.has(next) ? next : null);
      setIsUserScrolling(false);
      setIsTransitioning(false);
      pendingScrollTargetRef.current = null;
      if (pendingAutoIndexRef.current === next) pendingAutoIndexRef.current = null;
    },
    [clearScrollSettleTimer, items.length, width],
  );

  const goTo = useCallback(
    (next: number) => {
      if (items.length === 0) return;
      const wrapped = (next + items.length) % items.length;
      if (wrapped === activeIndexRef.current) return;
      pendingAutoIndexRef.current = null;
      elapsedDisplayMsRef.current = 0;
      displayStartedAtRef.current = null;
      if (displayTimerRef.current) clearTimeout(displayTimerRef.current);
      displayTimerRef.current = null;
      pendingScrollTargetRef.current = wrapped;
      setActiveIndex(wrapped);
      activeIndexRef.current = wrapped;
      setIsTransitioning(true);
      setIsUserScrolling(false);
      setReadyIndex(loadedIndexesRef.current.has(wrapped) ? wrapped : null);
      progressAnim.setValue(0);
      scrollOffsetRef.current = wrapped * width;
      listRef.current?.scrollToOffset({ offset: wrapped * width, animated: true });
      clearScrollSettleTimer();
      scrollSettleTimer.current = setTimeout(() => {
        pendingScrollTargetRef.current = wrapped;
        settleAtOffset(wrapped * width);
      }, 360);
    },
    [items.length, width, progressAnim, clearScrollSettleTimer, settleAtOffset],
  );

  const onScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      settleAtOffset(event.nativeEvent.contentOffset.x);
    },
    [settleAtOffset],
  );

  const onScrollBeginDrag = useCallback(() => {
    clearScrollSettleTimer();
    pendingAutoIndexRef.current = null;
    pendingScrollTargetRef.current = null;
    elapsedDisplayMsRef.current = 0;
    displayStartedAtRef.current = null;
    setIsUserScrolling(true);
    progressAnim.stopAnimation();
    progressAnim.setValue(0);
  }, [clearScrollSettleTimer, progressAnim]);

  const onScrollEndDrag = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollOffsetRef.current = event.nativeEvent.contentOffset.x;
    clearScrollSettleTimer();
    scrollSettleTimer.current = setTimeout(() => {
      settleAtOffset(scrollOffsetRef.current);
    }, 250);
  }, [clearScrollSettleTimer, settleAtOffset]);

  const onMomentumScrollBegin = useCallback(() => {
    clearScrollSettleTimer();
    setIsUserScrolling(true);
  }, [clearScrollSettleTimer]);

  const requestAutoAdvance = useCallback(() => {
    if (!allowAutoplay || items.length <= 1) return;
    const next = (activeIndexRef.current + 1) % items.length;
    if (loadedIndexesRef.current.has(next)) {
      goTo(next);
    } else {
      pendingAutoIndexRef.current = next;
      setIsTransitioning(true);
    }
  }, [allowAutoplay, goTo, items.length]);

  useEffect(() => {
    if (
      !allowAutoplay ||
      !isPlaying ||
      !appForeground ||
      !modalEntered ||
      isUserScrolling ||
      isTransitioning ||
      items.length <= 1 ||
      readyIndex !== activeIndex
    ) {
      progressAnim.stopAnimation();
      return;
    }

    let active = true;
    const startedAt = Date.now() - elapsedDisplayMsRef.current;
    displayStartedAtRef.current = startedAt;
    const elapsed = Math.min(SLIDE_MS, Math.max(0, Date.now() - startedAt));
    const remaining = Math.max(1, SLIDE_MS - elapsed);
    progressAnim.setValue(elapsed / SLIDE_MS);
    const animation = Animated.timing(progressAnim, {
      toValue: 1,
      duration: remaining,
      easing: Easing.linear,
      useNativeDriver: Platform.OS !== 'web',
    });

    animation.start();
    const advanceAfterFullDuration = () => {
      if (!active) return;
      const timeLeft = SLIDE_MS - (Date.now() - startedAt);
      if (timeLeft > 0) {
        displayTimerRef.current = setTimeout(advanceAfterFullDuration, timeLeft);
        return;
      }
      displayTimerRef.current = null;
      displayStartedAtRef.current = null;
      elapsedDisplayMsRef.current = 0;
      animation.stop();
      requestAutoAdvance();
    };
    displayTimerRef.current = setTimeout(advanceAfterFullDuration, remaining);

    return () => {
      active = false;
      if (displayTimerRef.current) clearTimeout(displayTimerRef.current);
      displayTimerRef.current = null;
      if (activeIndexRef.current === activeIndex && displayStartedAtRef.current === startedAt) {
        elapsedDisplayMsRef.current = Math.min(SLIDE_MS, Math.max(0, Date.now() - startedAt));
      }
      displayStartedAtRef.current = null;
      animation.stop();
    };
  }, [
    activeIndex,
    allowAutoplay,
    isPlaying,
    appForeground,
    modalEntered,
    isUserScrolling,
    isTransitioning,
    items.length,
    readyIndex,
    requestAutoAdvance,
    progressAnim,
  ]);

  useEffect(
    () => () => {
      if (scrollSettleTimer.current) clearTimeout(scrollSettleTimer.current);
      if (displayTimerRef.current) clearTimeout(displayTimerRef.current);
    },
    [],
  );

  const markImageReady = useCallback((index: number) => {
    loadedIndexesRef.current.add(index);
    if (activeIndexRef.current === index) {
      setReadyIndex(index);
    }
    if (pendingAutoIndexRef.current === index) goTo(index);
  }, [goTo]);

  const markImageFailed = useCallback((index: number) => {
    setFailedIndexes((previous) => {
      if (previous.has(index)) return previous;
      const next = new Set(previous);
      next.add(index);
      return next;
    });
    markImageReady(index);
  }, [markImageReady]);

  const togglePlay = useCallback(() => {
    if (!allowAutoplay) return;
    selectionFeedback();
    setIsPlaying((prev) => !prev);
  }, [allowAutoplay]);

  const handleClose = useCallback(() => {
    onClose(activeIndexRef.current);
  }, [onClose]);

  if (!activeItem) return null;

  return (
    <Modal
      visible
      animationType="fade"
      onRequestClose={handleClose}
      onShow={() => setModalEntered(true)}
      statusBarTranslucent
    >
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
                <PrivateVaultImage
                  assetId={item.assetId}
                  style={[StyleSheet.absoluteFill, { opacity: 0.30 }]}
                  contentFit="cover"
                  blurRadius={32}
                  priority="low"
                />
              )}
              {/* Full resolution contained image */}
              <PrivateVaultImage
                assetId={item.assetId}
                style={StyleSheet.absoluteFill}
                contentFit="contain"
                allowDownscaling
                decodeFormat={Platform.OS === 'android' && item.category !== 'Keepsakes' ? 'rgb' : 'argb'}
                recyclingKey={String(item.id)}
                priority={Math.abs(index - activeIndex) <= 1 ? 'high' : 'low'}
                accessibilityLabel={item.title}
                onLoad={() => markImageReady(index)}
                onError={() => markImageFailed(index)}
              />
              {failedIndexes.has(index) && (
                <View style={[StyleSheet.absoluteFill, styles.imageFallback]}>
                  <AppIcon name="image" size={32} color="#FFB8D3" />
                  <Text style={styles.caption}>This photo is unavailable</Text>
                </View>
              )}
              {index === activeIndex && readyIndex !== index && !failedIndexes.has(index) && (
                <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.loadingFallback]}>
                  <ActivityIndicator color="#FFB8D3" />
                </View>
              )}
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
          initialNumToRender={4}
          maxToRenderPerBatch={3}
          windowSize={5}
          removeClippedSubviews={false}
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
                {segment === activeIndex && !allowAutoplay && (
                  <View style={[styles.segmentFill, { width: '100%' }]} />
                )}
                {segment === activeIndex && (
                  allowAutoplay ? (
                    <Animated.View
                      style={[
                        styles.segmentFill,
                        {
                          width: '100%',
                          transform: [{ scaleX: progressAnim }],
                        },
                      ]}
                    />
                  ) : null
                )}
              </View>
            </Pressable>
          ))}
        </View>

        {/* Top Control Bar */}
        <View style={[styles.topBar, { top: insets.top + 24 }]} pointerEvents="box-none">
          <GlassIconButton label="Close photo viewer" onPress={handleClose}>
            <AppIcon name="x" size={20} color={glassInkPrimary} />
          </GlassIconButton>
          <GlassView radius={18} intensity={50} style={styles.counter}>
            <Text style={[styles.counterText, { color: glassInkPrimary }]}>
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
            <Text style={[styles.kicker, { color: glassKickerColor }]}>{activeItem.category.toUpperCase()}</Text>
            <Text style={[styles.title, { color: glassTitleColor }]} numberOfLines={2}>{activeItem.title}</Text>
            <Text style={[styles.caption, { color: glassCaptionColor }]} numberOfLines={3} accessibilityLabel={activeItem.caption}>
              {activeItem.caption}
            </Text>
            <View style={styles.nav}>
              <GlassIconButton
                label="Previous photo"
                onPress={() => {
                  selectionFeedback();
                  goTo(activeIndexRef.current - 1);
                }}
                size={38}
              >
                <Text style={[styles.arrow, { color: glassInkPrimary }]}>‹</Text>
              </GlassIconButton>

              {allowAutoplay && (
                <>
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

                  <View style={[styles.track, { backgroundColor: trackBg }]}>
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
                </>
              )}

              <GlassIconButton
                label="Next photo"
                onPress={() => {
                  selectionFeedback();
                  goTo(activeIndexRef.current + 1);
                }}
                size={38}
              >
                <Text style={[styles.arrow, { color: glassInkPrimary }]}>›</Text>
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
  imageFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#241327',
  },
  loadingFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(13, 6, 22, 0.28)',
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
    color: 'rgba(255,240,247,0.92)',
    fontSize: 12.5,
    lineHeight: 18,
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
