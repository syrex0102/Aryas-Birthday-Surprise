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
import SectionSoundtrackBar from '@/components/audio/SectionSoundtrackBar';
import type { GalleryItem } from '@/modules/private-vault/types';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import PrivateVaultImage from '@/modules/private-vault/PrivateVaultImage';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { HeartButton, Photo, SERIF, selectionFeedback } from './shared';

/** Default slide duration exported for GalleryExperience and Viewer copy. */
export const SLIDE_MS = 5000;
const PACE_OPTIONS_MS = [3000, 5000, 8000] as const;
const CROSSFADE_MS = 480;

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

type BufferState = {
  current: number;
  previous: number | null;
  revision: number;
};

/**
 * Brand-new editorial cinema slideshow built from scratch:
 *  - Edge-to-edge luxury portrait stage with seamless dark-velvet scrims
 *  - Zero harsh top borders or cluttered segment bars over faces
 *  - Razor-thin golden-rose playback ribbon tucked along the bottom frame edge
 *  - Single sculptural transport dock + smooth curated memory filmstrip
 *  - Clean horizontal swipe left/right navigation and tap-to-open full screen
 *  - Zero automatic or manual zoom on the slideshow stage
 */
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
  const theme = useSanctuaryTheme();

  const total = items.length;
  const compact = viewportHeight < 820;
  const isLowTier = Platform.OS === 'android' && tier === 'low';
  const stageHeight = Math.min(Math.round(width * 1.3), Math.round(viewportHeight * 0.6), 520);

  const initialIdx =
    typeof currentSlideIndex === 'number' && currentSlideIndex >= 0 && currentSlideIndex < total
      ? currentSlideIndex
      : 0;

  const [buf, setBuf] = useState<BufferState>({ current: initialIdx, previous: null, revision: 0 });
  const [playing, setPlaying] = useState(true);
  const [shuffle, setShuffle] = useState(false);
  const [durationMs, setDurationMs] = useState<number>(SLIDE_MS);
  const [ribbonWidth, setRibbonWidth] = useState(Math.max(1, width));

  const fadeAnim = useRef(new Animated.Value(1)).current;
  const textFadeAnim = useRef(new Animated.Value(1)).current;
  const ribbonAnim = useRef(new Animated.Value(0)).current;

  const reelRef = useRef<FlatList<GalleryItem>>(null);
  const currentIdxRef = useRef(initialIdx);
  const lastPropIdxRef = useRef<number | undefined>(currentSlideIndex);
  const elapsedRef = useRef(0);
  const startedAtRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shuffleRef = useRef(shuffle);
  shuffleRef.current = shuffle;
  const totalRef = useRef(total);
  totalRef.current = total;
  const onSlideChangeRef = useRef(onSlideChange);
  onSlideChangeRef.current = onSlideChange;

  const currentIndex = Math.min(Math.max(buf.current, 0), Math.max(total - 1, 0));
  const activeItem = items[currentIndex];
  const prevItem =
    buf.previous !== null && buf.previous >= 0 && buf.previous < total && buf.previous !== currentIndex
      ? items[buf.previous]
      : null;

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const nextIndexFrom = useCallback((from: number, dir: 1 | -1) => {
    const count = totalRef.current;
    if (count <= 1) return 0;
    if (shuffleRef.current && dir === 1 && count > 2) {
      let pick = from;
      for (let i = 0; i < 6 && pick === from; i += 1) {
        pick = Math.floor(Math.random() * count);
      }
      return pick === from ? (from + 1) % count : pick;
    }
    return (from + dir + count) % count;
  }, []);

  const jumpTo = useCallback(
    (raw: number) => {
      const count = totalRef.current;
      if (count === 0) return;
      const target = ((raw % count) + count) % count;
      if (target === currentIdxRef.current) return;

      const prev = currentIdxRef.current;
      currentIdxRef.current = target;
      lastPropIdxRef.current = target;
      elapsedRef.current = 0;
      startedAtRef.current = null;
      stopTimer();

      ribbonAnim.stopAnimation();
      ribbonAnim.setValue(0);
      fadeAnim.stopAnimation();
      fadeAnim.setValue(0);
      textFadeAnim.stopAnimation();
      textFadeAnim.setValue(0);

      setBuf((s) => ({ current: target, previous: prev, revision: s.revision + 1 }));
      onSlideChangeRef.current?.(target);
    },
    [fadeAnim, ribbonAnim, stopTimer, textFadeAnim],
  );

  const jumpToRef = useRef(jumpTo);
  jumpToRef.current = jumpTo;
  const nextIndexRef = useRef(nextIndexFrom);
  nextIndexRef.current = nextIndexFrom;

  // Keep index valid when category filter shrinks list
  useEffect(() => {
    if (total === 0) return;
    if (currentIdxRef.current >= total) {
      currentIdxRef.current = 0;
      setBuf((s) => ({ current: 0, previous: null, revision: s.revision + 1 }));
    }
  }, [total]);

  // Sync external viewer index changes back to slideshow
  useEffect(() => {
    if (
      typeof currentSlideIndex === 'number' &&
      currentSlideIndex !== lastPropIdxRef.current &&
      currentSlideIndex >= 0 &&
      currentSlideIndex < total
    ) {
      lastPropIdxRef.current = currentSlideIndex;
      if (currentSlideIndex !== currentIdxRef.current) {
        jumpTo(currentSlideIndex);
      }
    }
  }, [currentSlideIndex, jumpTo, total]);

  // Warm neighboring photos for instant zero-flicker crossfades
  useEffect(() => {
    if (!unlocked || !focused || total <= 1) return;
    const n1 = items[(currentIndex + 1) % total];
    const p1 = items[(currentIndex - 1 + total) % total];
    if (n1) void loadPrivateImage(n1.assetId, 'normal').catch(() => undefined);
    if (p1 && p1.id !== n1?.id) void loadPrivateImage(p1.assetId, 'normal').catch(() => undefined);
  }, [currentIndex, focused, items, loadPrivateImage, total, unlocked]);

  // Silky crossfade + gentle caption settle
  useEffect(() => {
    if (buf.previous === null) {
      fadeAnim.setValue(1);
      textFadeAnim.setValue(1);
      return;
    }
    const f = Animated.timing(fadeAnim, {
      toValue: 1,
      duration: CROSSFADE_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    const t = Animated.timing(textFadeAnim, {
      toValue: 1,
      duration: 300,
      delay: 60,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    f.start(({ finished }) => {
      if (finished) {
        setBuf((prev) => (prev.revision === buf.revision ? { ...prev, previous: null } : prev));
      }
    });
    t.start();
    return () => {
      f.stop();
      t.stop();
    };
  }, [buf.previous, buf.revision, fadeAnim, textFadeAnim]);

  // Auto-playback timer + bottom ribbon
  useEffect(() => {
    if (!playing || !focused || !appForeground || isViewerOpen || total < 2 || !activeItem) {
      return;
    }

    const spent = Math.min(durationMs, Math.max(0, elapsedRef.current));
    const left = Math.max(16, durationMs - spent);
    const startMs = Date.now() - spent;
    startedAtRef.current = startMs;

    ribbonAnim.setValue(spent / durationMs);
    const rJob = Animated.timing(ribbonAnim, {
      toValue: 1,
      duration: left,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    rJob.start();

    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      startedAtRef.current = null;
      elapsedRef.current = 0;
      jumpToRef.current(nextIndexRef.current(currentIdxRef.current, 1));
    }, left);

    return () => {
      stopTimer();
      rJob.stop();
      if (startedAtRef.current === startMs) {
        elapsedRef.current = Math.min(durationMs, Math.max(0, Date.now() - startMs));
        startedAtRef.current = null;
      }
    };
  }, [
    activeItem,
    appForeground,
    durationMs,
    focused,
    isViewerOpen,
    playing,
    ribbonAnim,
    stopTimer,
    total,
    buf.revision,
  ]);

  // Center active memory card in filmstrip
  useEffect(() => {
    if (total === 0) return;
    reelRef.current?.scrollToIndex({ index: currentIndex, animated: true, viewPosition: 0.5 });
  }, [currentIndex, total, width]);

  useEffect(() => stopTimer, [stopTimer]);

  const swipeResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) =>
        Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, g) => {
        if (g.dx <= -38 || g.vx <= -0.35) {
          selectionFeedback();
          jumpToRef.current(nextIndexRef.current(currentIdxRef.current, 1));
        } else if (g.dx >= 38 || g.vx >= 0.35) {
          selectionFeedback();
          jumpToRef.current(nextIndexRef.current(currentIdxRef.current, -1));
        }
      },
    }),
  ).current;

  const handleStageCenterPress = useCallback(() => {
    selectionFeedback();
    onOpen(currentIndex);
  }, [currentIndex, onOpen]);

  const handleTogglePlay = useCallback(() => {
    selectionFeedback();
    setPlaying((p) => !p);
  }, []);

  const handleToggleShuffle = useCallback(() => {
    selectionFeedback();
    setShuffle((s) => !s);
  }, []);

  const handleCyclePace = useCallback(() => {
    selectionFeedback();
    elapsedRef.current = 0;
    startedAtRef.current = null;
    setDurationMs((prev) => {
      const idx = PACE_OPTIONS_MS.indexOf(prev as (typeof PACE_OPTIONS_MS)[number]);
      return PACE_OPTIONS_MS[(idx + 1) % PACE_OPTIONS_MS.length];
    });
  }, []);

  const onStageLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 1) setRibbonWidth(w);
  }, []);

  const thumbW = compact ? 52 : 58;
  const thumbH = compact ? 68 : 78;
  const thumbGap = 9;
  const thumbStep = thumbW + thumbGap;

  const getItemLayout = useCallback(
    (_: ArrayLike<GalleryItem> | null | undefined, idx: number) => ({
      length: thumbStep,
      offset: idx * thumbStep,
      index: idx,
    }),
    [thumbStep],
  );

  const renderThumb = useCallback(
    ({ item: entry, index: idx }: { item: GalleryItem; index: number }) => {
      const active = idx === currentIndex;
      return (
        <Pressable
          onPress={() => {
            selectionFeedback();
            jumpTo(idx);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Show ${entry.title}`}
          accessibilityState={{ selected: active }}
          style={[
            styles.thumbCard,
            theme.isLight && {
              backgroundColor: theme.surfaceCard,
              borderColor: theme.borderSubtle,
            },
            { width: thumbW, height: thumbH },
            active && [styles.thumbCardActive, theme.isLight && { borderColor: theme.accentPrimary }],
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
          {!active && <View pointerEvents="none" style={styles.thumbScrim} />}
          <View
            pointerEvents="none"
            style={[
              styles.thumbNumBadge,
              active && [styles.thumbNumBadgeActive, theme.isLight && { backgroundColor: theme.accentPrimary }],
            ]}
          >
            <Text
              style={[
                styles.thumbNumText,
                active && { color: theme.isLight ? theme.textOnAccent : '#14031F' },
              ]}
            >
              {String(idx + 1).padStart(2, '0')}
            </Text>
          </View>
        </Pressable>
      );
    },
    [currentIndex, jumpTo, theme.accentPrimary, theme.borderSubtle, theme.isLight, theme.surfaceCard, theme.textOnAccent, thumbH, thumbW],
  );

  const textShiftY = useMemo(
    () =>
      textFadeAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [8, 0],
      }),
    [textFadeAnim],
  );
  const ribbonTranslateX = useMemo(
    () =>
      ribbonAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [-ribbonWidth / 2, 0],
      }),
    [ribbonAnim, ribbonWidth],
  );
  void ribbonTranslateX;

  const stepSlide = useCallback((dir: 1 | -1) => {
    selectionFeedback();
    jumpToRef.current(nextIndexRef.current(currentIdxRef.current, dir));
  }, []);

  if (!activeItem) return null;

  const pad2 = (n: number) => String(n).padStart(2, '0');
  const liked = isLiked(activeItem.id);
  const dockIconColor = theme.isLight ? theme.textPrimary : '#FFEAF4';
  const dockAccentColor = theme.isLight ? theme.accentSecondary : '#FFD99E';

  return (
    <View style={{ width, alignSelf: 'center', gap: compact ? 11 : 14 }}>
      {/* Editorial Full-Bleed Cinema Frame */}
      <View
        onLayout={onStageLayout}
        style={[
          styles.stage,
          { width, height: stageHeight },
          theme.isLight && { borderColor: theme.borderStrong, backgroundColor: theme.surfaceElevated },
          !isLowTier && styles.stageShadow,
        ]}
        {...swipeResponder.panHandlers}
      >
        <LinearGradient
          colors={['#1B062E', '#0A0114', '#1F0731']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        {prevItem && (
          <View key={`prev-${prevItem.id}`} style={StyleSheet.absoluteFill}>
            <Photo item={prevItem} transition={0} containPortraits={false} priority="normal" />
          </View>
        )}

        <Animated.View
          key={`cur-${activeItem.id}`}
          style={[
            StyleSheet.absoluteFill,
            { opacity: fadeAnim },
          ]}
        >
          <Photo item={activeItem} transition={0} containPortraits={false} priority="high" />
        </Animated.View>

        {/* Soft cinema vignettes */}
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(10, 1, 18, 0.56)', 'rgba(10, 1, 18, 0)']}
          locations={[0, 1]}
          style={styles.topVignette}
        />
        <LinearGradient
          pointerEvents="none"
          colors={[
            'rgba(10, 1, 18, 0)',
            'rgba(12, 2, 24, 0.48)',
            'rgba(9, 1, 18, 0.94)',
          ]}
          locations={[0, 0.46, 1]}
          style={styles.bottomVignette}
        />

        {/* Tap zones: left prev, center fullscreen, right next */}
        <View style={styles.tapRow} pointerEvents="box-none">
          <Pressable
            style={styles.tapEdge}
            onPress={() => stepSlide(-1)}
            accessibilityRole="button"
            accessibilityLabel="Previous photo"
          />
          <Pressable
            style={styles.tapMid}
            onPress={handleStageCenterPress}
            accessibilityRole="button"
            accessibilityLabel={`Open ${activeItem.title} full screen`}
          />
          <Pressable
            style={styles.tapEdge}
            onPress={() => stepSlide(1)}
            accessibilityRole="button"
            accessibilityLabel="Next photo"
          />
        </View>

        {/* Clean Minimal Floating Header Inside Stage */}
        <View style={styles.stageTopBar} pointerEvents="box-none">
          <View style={styles.countChip}>
            <View style={[styles.statusDot, !playing && styles.statusDotPaused]} />
            <Text style={styles.countNum}>
              {pad2(currentIndex + 1)}
              <Text style={styles.countTotal}> / {pad2(total)}</Text>
            </Text>
          </View>

          <View style={styles.stageTopActions}>
            <HeartButton
              liked={liked}
              label={activeItem.title}
              onPress={() => onToggleLike(activeItem.id)}
              size={38}
            />
            <Pressable
              onPress={() => {
                selectionFeedback();
                onOpen(currentIndex);
              }}
              accessibilityRole="button"
              accessibilityLabel="Open full screen"
              style={({ pressed }) => [styles.expandBtn, pressed && { opacity: 0.78 }]}
            >
              <AppIcon name="maximize" size={16} color="#FFF4FA" />
            </Pressable>
          </View>
        </View>

        {/* Tappable Centered Play Pill when paused */}
        {!playing && (
          <Pressable
            onPress={handleTogglePlay}
            accessibilityRole="button"
            accessibilityLabel="Resume slideshow"
            style={({ pressed }) => [styles.resumePill, pressed && { transform: [{ scale: 0.94 }] }]}
          >
            <View style={styles.resumeIcon}>
              <AppIcon name="play" size={14} color="#180427" />
            </View>
            <Text style={styles.resumeText}>RESUME</Text>
          </Pressable>
        )}

        {/* Magazine Editorial Caption Overlay */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.captionBlock,
            { opacity: textFadeAnim, transform: [{ translateY: textShiftY }] },
          ]}
        >
          <View style={styles.eyebrowRow}>
            <Text style={styles.eyebrowStar}>✦</Text>
            <Text style={styles.eyebrowLabel}>{activeItem.category.toUpperCase()}</Text>
          </View>
          <Text style={styles.storyTitle} numberOfLines={2}>
            {activeItem.title}
          </Text>
          <Text style={styles.storyCaption} numberOfLines={compact ? 2 : 3}>
            {activeItem.caption}
          </Text>
        </Animated.View>

        {/* Razor-thin Golden-Rose Progress Ribbon along the bottom frame edge */}
        <View pointerEvents="none" style={styles.ribbonTrack}>
          <Animated.View
            style={[
              styles.ribbonFill,
              {
                width: ribbonWidth,
                transformOrigin: 'left',
                transform: [{ scaleX: ribbonAnim }],
              },
            ]}
          />
        </View>
      </View>

      {/* Sculptural Single-Row Cinema Transport Bar */}
      <View
        style={[
          styles.dock,
          theme.isLight && {
            backgroundColor: theme.surfaceNav,
            borderColor: theme.surfaceNavBorder,
          },
        ]}
      >
        <View style={styles.dockTransport}>
          <Pressable
            hitSlop={8}
            onPress={() => stepSlide(-1)}
            accessibilityRole="button"
            accessibilityLabel="Previous photo"
            style={({ pressed }) => [
              styles.skipBtn,
              theme.isLight && { backgroundColor: theme.accentSoftBg },
              pressed && styles.btnPressed,
            ]}
          >
            <AppIcon name="chevron-left" size={19} color={dockIconColor} />
          </Pressable>

          <Pressable
            hitSlop={6}
            onPress={handleTogglePlay}
            accessibilityRole="button"
            accessibilityLabel={playing ? 'Pause slideshow' : 'Play slideshow'}
            style={({ pressed }) => [styles.playOrbWrap, pressed && { transform: [{ scale: 0.92 }] }]}
          >
            <LinearGradient
              colors={theme.isLight ? theme.accentGradient : ['#F472B6', '#D92684']}
              start={{ x: 0.1, y: 0 }}
              end={{ x: 0.9, y: 1 }}
              style={styles.playOrb}
            >
              <AppIcon name={playing ? 'pause' : 'play'} size={17} color="#FFFFFF" />
            </LinearGradient>
          </Pressable>

          <Pressable
            hitSlop={8}
            onPress={() => stepSlide(1)}
            accessibilityRole="button"
            accessibilityLabel="Change image to next photo"
            style={({ pressed }) => [
              styles.skipBtn,
              theme.isLight && { backgroundColor: theme.accentSoftBg },
              pressed && styles.btnPressed,
            ]}
          >
            <AppIcon name="chevron-right" size={19} color={dockIconColor} />
          </Pressable>
        </View>

        <View style={styles.dockCenter}>
          <Text numberOfLines={1} style={[styles.dockStateLabel, theme.isLight && { color: theme.accentSecondary }]}>
            {playing ? (shuffle ? 'SHUFFLE' : 'AUTO PLAY') : 'PAUSED'}
          </Text>
          <Text numberOfLines={1} style={[styles.dockSubLabel, theme.isLight && { color: theme.textSecondary }]}>
            {durationMs / 1000}s each
          </Text>
        </View>

        <View style={styles.dockTools}>
          <Pressable
            onPress={handleCyclePace}
            accessibilityRole="button"
            accessibilityLabel={`Slide duration ${durationMs / 1000} seconds`}
            style={({ pressed }) => [
              styles.toolChip,
              theme.isLight && { backgroundColor: theme.badgeBg, borderColor: theme.badgeBorder },
              pressed && styles.btnPressed,
            ]}
          >
            <Text style={[styles.toolChipText, theme.isLight && { color: theme.badgeText }]}>
              {durationMs / 1000}s
            </Text>
          </Pressable>

          <Pressable
            onPress={handleToggleShuffle}
            accessibilityRole="switch"
            accessibilityState={{ checked: shuffle }}
            accessibilityLabel={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
            style={({ pressed }) => [
              styles.toolIconBtn,
              theme.isLight && { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
              shuffle && (theme.isLight
                ? { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }
                : styles.toolIconBtnActive),
              pressed && styles.btnPressed,
            ]}
          >
            <AppIcon name="shuffle" size={14} color={shuffle ? dockAccentColor : dockIconColor} />
          </Pressable>
        </View>
      </View>

      {/* Curated Memory Filmstrip */}
      <View style={styles.reelSection}>
        <View style={styles.reelHeader}>
          <Text style={[styles.reelTitle, theme.isLight && { color: theme.goldAccent }]}>✦  MEMORIES</Text>
          <Text style={[styles.reelCounter, theme.isLight && { color: theme.textSecondary }]}>
            {pad2(currentIndex + 1)} OF {pad2(total)}
          </Text>
        </View>
        <FlatList
          ref={reelRef}
          data={items}
          horizontal
          showsHorizontalScrollIndicator={false}
          keyExtractor={(entry) => String(entry.id)}
          getItemLayout={getItemLayout}
          renderItem={renderThumb}
          extraData={currentIndex}
          initialNumToRender={7}
          maxToRenderPerBatch={6}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          onScrollToIndexFailed={({ index: failIdx }) => {
            reelRef.current?.scrollToOffset({
              offset: Math.max(0, failIdx * thumbStep - width / 2 + thumbW / 2),
              animated: false,
            });
          }}
          contentContainerStyle={styles.reelList}
          accessibilityLabel="Slideshow thumbnails"
        />
      </View>

      {/* Slideshow Soundtrack */}
      <SectionSoundtrackBar
        section="slideshow"
        variant="slideshow"
        subtitleOverride="Plays smoothly across all slideshow memories"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    alignSelf: 'center',
    borderRadius: 30,
    overflow: 'hidden',
    backgroundColor: '#12041E',
    borderWidth: 1,
    borderColor: 'rgba(244, 152, 204, 0.28)',
  },
  stageShadow: {
    shadowColor: '#D92D8A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 20,
    elevation: 10,
  },
  topVignette: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 92,
  },
  bottomVignette: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '52%',
  },
  tapRow: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
  },
  tapEdge: {
    width: '24%',
    height: '100%',
  },
  tapMid: {
    flex: 1,
    height: '100%',
  },
  stageTopBar: {
    position: 'absolute',
    top: 14,
    left: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  countChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 6.5,
    borderRadius: 999,
    backgroundColor: 'rgba(14, 3, 24, 0.68)',
    borderWidth: 1,
    borderColor: 'rgba(255, 217, 158, 0.28)',
  },
  statusDot: {
    width: 6.5,
    height: 6.5,
    borderRadius: 3.5,
    backgroundColor: '#FF4CA8',
  },
  statusDotPaused: {
    backgroundColor: '#FFD99E',
  },
  countNum: {
    color: '#FFF5FA',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    fontVariant: ['tabular-nums'],
  },
  countTotal: {
    color: 'rgba(255, 232, 244, 0.56)',
    fontWeight: '700',
  },
  stageTopActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  expandBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(14, 3, 24, 0.62)',
    borderWidth: 1,
    borderColor: 'rgba(255, 218, 236, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resumePill: {
    position: 'absolute',
    alignSelf: 'center',
    top: '43%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingLeft: 8,
    paddingRight: 16,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(14, 3, 24, 0.84)',
    borderWidth: 1,
    borderColor: 'rgba(255, 217, 158, 0.52)',
  },
  resumeIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#FFD99E',
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 2,
  },
  resumeText: {
    color: '#FFF5FA',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  captionBlock: {
    position: 'absolute',
    left: 18,
    right: 18,
    bottom: 20,
    gap: 4,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  eyebrowStar: {
    color: '#FFD99E',
    fontSize: 9,
  },
  eyebrowLabel: {
    color: '#FFD99E',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.8,
  },
  storyTitle: {
    color: '#FFFFFF',
    fontSize: 26,
    lineHeight: 31,
    fontWeight: '700',
    fontFamily: SERIF,
    textShadowColor: 'rgba(8, 0, 18, 0.72)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  storyCaption: {
    color: 'rgba(255, 236, 245, 0.90)',
    fontSize: 13,
    lineHeight: 19,
  },
  ribbonTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3.5,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    overflow: 'hidden',
  },
  ribbonFill: {
    height: '100%',
    backgroundColor: '#FFD99E',
  },
  dock: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 28,
    backgroundColor: 'rgba(24, 6, 40, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(244, 152, 204, 0.24)',
    gap: 8,
  },
  dockTransport: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  skipBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playOrbWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: 'hidden',
  },
  playOrb: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockCenter: {
    flex: 1,
    minWidth: 0,
    paddingLeft: 4,
  },
  dockStateLabel: {
    color: '#FFD99E',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.3,
  },
  dockSubLabel: {
    color: 'rgba(255, 232, 244, 0.72)',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  dockTools: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  toolChip: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 217, 158, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 217, 158, 0.34)',
  },
  toolChipText: {
    color: '#FFD99E',
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  toolIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 218, 236, 0.22)',
  },
  toolIconBtnActive: {
    backgroundColor: 'rgba(255, 217, 158, 0.2)',
    borderColor: 'rgba(255, 217, 158, 0.5)',
  },
  btnPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.94 }],
  },
  reelSection: {
    gap: 8,
  },
  reelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  reelTitle: {
    color: '#FFD99E',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.8,
  },
  reelCounter: {
    color: 'rgba(255, 232, 244, 0.66)',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    fontVariant: ['tabular-nums'],
  },
  reelList: {
    gap: 9,
    paddingHorizontal: 2,
    paddingVertical: 4,
  },
  thumbCard: {
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#1A0828',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 218, 236, 0.16)',
  },
  thumbCardActive: {
    borderColor: '#FFD99E',
    borderWidth: 2,
    transform: [{ translateY: -2 }],
  },
  thumbScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(13, 0, 24, 0.42)',
  },
  thumbNumBadge: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 6,
    backgroundColor: 'rgba(14, 3, 24, 0.72)',
  },
  thumbNumBadgeActive: {
    backgroundColor: '#FFD99E',
  },
  thumbNumText: {
    color: '#FFF5FA',
    fontSize: 8.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});
