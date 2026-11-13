import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { FontAwesome } from '@expo/vector-icons';
import Svg, { Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import FloatingHearts from '@/components/FloatingHearts';
import { galleryItems, GalleryItem } from '@/data/gallery';
import { useLikes } from '@/context/LikesContext';

const USE_NATIVE = Platform.OS !== 'web';
const MAX_CONTENT_W = 520;
/** Every photo stays on screen for exactly this long, in both the featured reel and the full-screen viewer. */
const SLIDE_MS = 4000;
const FADE_MS = 1000;
const THUMB = 58;
const THUMB_GAP = 10;

const COUNT = galleryItems.length;
const KEN_BURNS = [
  { x: 14, y: -8 },
  { x: -14, y: 6 },
  { x: 10, y: 10 },
  { x: -10, y: -10 },
];

type ControlIconName = 'chevron-left' | 'chevron-right' | 'close' | 'play' | 'pause' | 'expand';

const CONTROL_ICON_PATHS: Record<ControlIconName, string> = {
  'chevron-left': 'M15 18 9 12l6-6',
  'chevron-right': 'm9 18 6-6-6-6',
  close: 'm18 6-12 12M6 6l12 12',
  play: 'M8 5.5v13L18 12 8 5.5Z',
  pause: 'M7 5h4v14H7zM13 5h4v14h-4z',
  expand: 'M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3',
};

function GalleryControlIcon({
  name,
  color = '#FFFFFF',
  size = 18,
}: {
  name: ControlIconName;
  color?: string;
  size?: number;
}) {
  const filled = name === 'play' || name === 'pause';

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={CONTROL_ICON_PATHS[name]}
        fill={filled ? color : 'none'}
        stroke={filled ? 'none' : color}
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function tap() {
  if (Platform.OS !== 'web') Haptics.selectionAsync();
}

function wrap(i: number) {
  return ((i % COUNT) + COUNT) % COUNT;
}

/**
 * Crossfading slideshow engine. All slides share one fixed SLIDE_MS timer, so each
 * photo gets identical screen time regardless of how it was reached.
 */
function useSlideshow(initial: number, autoplay: boolean, enabled = true) {
  const [index, setIndex] = useState(initial);
  const [playing, setPlaying] = useState(autoplay);
  const opacities = useRef(galleryItems.map((_, i) => new Animated.Value(i === initial ? 1 : 0))).current;
  const zooms = useRef(galleryItems.map(() => new Animated.Value(0))).current;
  const caption = useRef(new Animated.Value(1)).current;
  const progress = useRef(new Animated.Value(0)).current;
  const progressValue = useRef(0);
  const shownIndex = useRef(-1);
  const [prevIndex, setPrevIndex] = useState(-1);

  useEffect(() => {
    const id = progress.addListener(({ value }) => {
      progressValue.current = value;
    });
    return () => progress.removeListener(id);
  }, [progress]);

  useEffect(() => {
    if (shownIndex.current === index) return;
    if (USE_NATIVE) {
      shownIndex.current = index;
      setPrevIndex(-1);
      return;
    }
    setPrevIndex(shownIndex.current);
    shownIndex.current = index;
    zooms[index].setValue(0);
    Animated.timing(zooms[index], {
      toValue: 1,
      duration: SLIDE_MS + FADE_MS * 2,
      easing: Easing.linear,
      useNativeDriver: USE_NATIVE,
    }).start();
    caption.setValue(0);
    Animated.parallel([
      ...opacities.map((o, i) =>
        Animated.timing(o, {
          toValue: i === index ? 1 : 0,
          duration: FADE_MS,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: USE_NATIVE,
        }),
      ),
      Animated.sequence([
        Animated.delay(FADE_MS * 0.35),
        Animated.timing(caption, { toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: USE_NATIVE }),
      ]),
    ]).start();
  }, [index, opacities, zooms, caption]);

  const lastTimedIndex = useRef(index);
  useEffect(() => {
    if (lastTimedIndex.current !== index) {
      lastTimedIndex.current = index;
      progress.setValue(0);
      progressValue.current = 0;
    }
    if (!playing || !enabled) return;
    const remaining = Math.max(0, 1 - progressValue.current);
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: SLIDE_MS * remaining,
      easing: Easing.linear,
      useNativeDriver: false,
    });
    anim.start(({ finished }) => {
      if (finished) setIndex((i) => wrap(i + 1));
    });
    return () => anim.stop();
  }, [index, playing, progress, enabled]);

  const goTo = useCallback((next: number) => setIndex(wrap(next)), []);

  return { index, prevIndex, goTo, playing, setPlaying, opacities, zooms, caption, progress };
}

type Slideshow = ReturnType<typeof useSlideshow>;

/**
 * Fade-up entrance for web only. On Android's new architecture, native-driven opacity that
 * starts at 0 can be stuck invisible after a re-render, which blanked the whole gallery.
 */
function useEntrance(index: number): {
  opacity?: Animated.Value;
  transform?: { translateY: Animated.AnimatedInterpolation<number> }[];
} {
  const value = useRef(new Animated.Value(USE_NATIVE ? 1 : 0)).current;
  useEffect(() => {
    if (USE_NATIVE) return;
    Animated.timing(value, {
      toValue: 1,
      duration: 650,
      delay: 120 + index * 90,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE,
    }).start();
  }, [value, index]);
  if (USE_NATIVE) return {};
  return {
    opacity: value,
    transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) }],
  };
}

function HeartBurst({ trigger, size = 90 }: { trigger: number; size?: number }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!trigger) return;
    anim.setValue(0);
    Animated.timing(anim, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: USE_NATIVE }).start();
  }, [trigger, anim]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        styles.center,
        {
          opacity: anim.interpolate({ inputRange: [0, 0.15, 0.7, 1], outputRange: [0, 1, 1, 0] }),
          transform: [{ scale: anim.interpolate({ inputRange: [0, 0.3, 0.5, 1], outputRange: [0.2, 1.25, 1, 1.15] }) }],
        },
      ]}
    >
      <FontAwesome name="heart" size={size} color="#FF1493" style={styles.burstShadow} />
    </Animated.View>
  );
}

function StableSlideImage({
  show,
  resizeMode,
  blurRadius = 0,
}: {
  show: Slideshow;
  resizeMode: 'cover' | 'contain';
  blurRadius?: number;
}) {
  const [loadedIndex, setLoadedIndex] = useState(-1);
  const currentIndexRef = useRef(show.index);
  currentIndexRef.current = show.index;

  const item = galleryItems[show.index];
  const previousItem = loadedIndex >= 0 && loadedIndex !== show.index ? galleryItems[loadedIndex] : null;
  const handleLoad = () => {
    if (currentIndexRef.current === show.index) setLoadedIndex(show.index);
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      {previousItem && (
        <Image
          source={previousItem.source}
          style={styles.fill}
          resizeMode={resizeMode}
          blurRadius={blurRadius}
        />
      )}
      <Image
        key={item.id}
        source={item.source}
        style={styles.fill}
        resizeMode={resizeMode}
        blurRadius={blurRadius}
        onLoad={handleLoad}
      />
    </View>
  );
}

function SlideLayers({
  show,
  resizeMode,
  kenBurns = true,
}: {
  show: Slideshow;
  resizeMode: 'cover' | 'contain';
  kenBurns?: boolean;
}) {
  if (USE_NATIVE || !kenBurns) {
    return <StableSlideImage show={show} resizeMode={resizeMode} />;
  }

  return (
    <>
      {galleryItems.map((item, i) => {
        if (i !== show.index && i !== show.prevIndex) return null;
        const dir = KEN_BURNS[i % KEN_BURNS.length];
        return (
          <Animated.View
            key={item.id}
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                opacity: show.opacities[i],
                transform: kenBurns
                  ? [
                      { scale: show.zooms[i].interpolate({ inputRange: [0, 1], outputRange: [1.02, 1.14] }) },
                      { translateX: show.zooms[i].interpolate({ inputRange: [0, 1], outputRange: [0, dir.x] }) },
                      { translateY: show.zooms[i].interpolate({ inputRange: [0, 1], outputRange: [0, dir.y] }) },
                    ]
                  : [],
              },
            ]}
          >
            <Image source={item.source} style={styles.fill} resizeMode={resizeMode} />
          </Animated.View>
        );
      })}
    </>
  );
}

function ProgressSegments({ show }: { show: Slideshow }) {
  return (
    <View style={styles.segments}>
      {galleryItems.map((g, i) => (
        <View key={g.id} style={styles.segmentTrack}>
          {i < show.index && <View style={[styles.segmentFill, { width: '100%' }]} />}
          {i === show.index && (
            <Animated.View
              style={[
                styles.segmentFill,
                { width: show.progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) },
              ]}
            />
          )}
        </View>
      ))}
    </View>
  );
}

function FeaturedReel({
  width,
  enabled,
  onOpen,
}: {
  width: number;
  enabled: boolean;
  onOpen: (index: number, autoplay: boolean) => void;
}) {
  const show = useSlideshow(0, true, enabled);
  const height = width * 1.2;
  const item = galleryItems[show.index];
  const { isLiked, toggleLike } = useLikes();
  const isFavorite = isLiked('photo', item.id);
  const stripRef = useRef<ScrollView>(null);

  useEffect(() => {
    const x = show.index * (THUMB + THUMB_GAP) - (width - THUMB) / 2;
    stripRef.current?.scrollTo({ x: Math.max(0, x), animated: true });
  }, [show.index, width]);

  const captionStyle = USE_NATIVE
    ? undefined
    : {
        opacity: show.caption,
        transform: [{ translateY: show.caption.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
      };

  return (
    <View>
      <View style={[styles.featured, { width, height }]}>
        <SlideLayers show={show} resizeMode="cover" kenBurns={width > 480} />
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(13,0,24,0.65)', 'transparent', 'transparent', 'rgba(13,0,24,0.96)']}
          locations={[0, 0.24, 0.5, 1]}
          style={StyleSheet.absoluteFill}
        />

        <View style={styles.tapZones}>
          <Pressable
            style={styles.tapSide}
            onPress={() => {
              tap();
              show.goTo(show.index - 1);
            }}
            accessibilityRole="button"
            accessibilityLabel="Previous photo"
          />
          <Pressable
            style={styles.tapCenter}
            onPress={() => {
              tap();
              onOpen(show.index, false);
            }}
            accessibilityRole="imagebutton"
            accessibilityLabel={`${item.title}. Open full screen.`}
          />
          <Pressable
            style={styles.tapSide}
            onPress={() => {
              tap();
              show.goTo(show.index + 1);
            }}
            accessibilityRole="button"
            accessibilityLabel="Next photo"
          />
        </View>

        <View style={styles.featuredTop} pointerEvents="box-none">
          <ProgressSegments show={show} />
          <View style={styles.featuredTopRow} pointerEvents="box-none">
            <View style={styles.pill}>
              <FontAwesome name="heart" size={11} color="#FF69B4" />
              <Text style={styles.pillText}>
                {show.index + 1} of {COUNT}
              </Text>
            </View>
            <View style={styles.topActions}>
              <TouchableOpacity
                style={[styles.iconBtn, isFavorite && styles.iconBtnLiked]}
                onPress={() => {
                  tap();
                  toggleLike('photo', item.id);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: isFavorite }}
                accessibilityLabel={isFavorite ? 'Remove this memory from Liked' : 'Add this memory to Liked'}
              >
                <Text style={[styles.featuredHeartGlyph, isFavorite && styles.featuredHeartGlyphActive]}>♥</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.iconBtn}
                onPress={() => {
                  tap();
                  show.setPlaying((p) => !p);
                }}
                accessibilityRole="button"
                accessibilityLabel={show.playing ? 'Pause slideshow' : 'Play slideshow'}
              >
                <GalleryControlIcon name={show.playing ? 'pause' : 'play'} size={14} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.playBtn}
                onPress={() => {
                  tap();
                  onOpen(show.index, true);
                }}
                accessibilityRole="button"
                accessibilityLabel="Open full screen slideshow"
              >
                <GalleryControlIcon name="expand" size={13} color="#0D0018" />
                <Text style={styles.playText}>Full screen</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <Animated.View pointerEvents="none" style={[styles.featuredBottom, captionStyle]}>
          <Text style={styles.featuredKicker}>Memory No. {String(show.index + 1).padStart(2, '0')}</Text>
          <Text style={styles.featuredTitle}>{item.title}</Text>
          <Text style={styles.featuredCaption} numberOfLines={3}>
            {item.caption}
          </Text>
        </Animated.View>
      </View>

      <ScrollView
        ref={stripRef}
        horizontal
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        style={[styles.strip, { width }]}
        contentContainerStyle={styles.stripContent}
      >
        {galleryItems.map((g, i) => {
          const active = i === show.index;
          return (
            <Pressable
              key={g.id}
              onPress={() => {
                tap();
                show.goTo(i);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Show ${g.title}`}
              accessibilityState={{ selected: active }}
              style={[styles.thumb, active && styles.thumbActive]}
            >
              <Image source={g.source} style={styles.fill} resizeMode="cover" />
              {!active && <View style={styles.thumbDim} />}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

function MemoryLane({ width, onOpen }: { width: number; onOpen: (index: number) => void }) {
  const cardW = Math.min(width * 0.62, 260);
  const gap = 14;
  const itemW = cardW + gap;
  const sidePad = (width - cardW) / 2;
  const scrollX = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<ScrollView>(null);
  const [active, setActive] = useState(0);

  const scrollTo = (i: number) => {
    const target = Math.max(0, Math.min(COUNT - 1, i));
    scrollRef.current?.scrollTo({ x: target * itemW, animated: true });
    setActive(target);
  };

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / itemW);
    setActive(Math.max(0, Math.min(COUNT - 1, i)));
  };

  return (
    <View style={{ width }}>
      <Animated.ScrollView
        ref={scrollRef}
        horizontal
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        snapToInterval={itemW}
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: sidePad - gap / 2, paddingVertical: 18 }}
        onScroll={
          USE_NATIVE ? undefined : Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: false })
        }
        onMomentumScrollEnd={onScrollEnd}
        onScrollEndDrag={onScrollEnd}
        scrollEventThrottle={16}
      >
        {galleryItems.map((item, i) => {
          const inputRange = [(i - 1) * itemW, i * itemW, (i + 1) * itemW];
          // The 3D perspective/rotateY effect renders blank on Android's new architecture, so native uses a flat focus effect.
          const cardStyle = USE_NATIVE
            ? { width: itemW, alignItems: 'center' as const, opacity: i === active ? 1 : 0.6, transform: [{ scale: i === active ? 1 : 0.88 }] }
            : {
                width: itemW,
                alignItems: 'center' as const,
                opacity: scrollX.interpolate({ inputRange, outputRange: [0.5, 1, 0.5], extrapolate: 'clamp' }),
                transform: [
                  { perspective: 900 },
                  { rotateY: scrollX.interpolate({ inputRange, outputRange: ['38deg', '0deg', '-38deg'], extrapolate: 'clamp' }) },
                  { scale: scrollX.interpolate({ inputRange, outputRange: [0.82, 1, 0.82], extrapolate: 'clamp' }) },
                ],
              };
          return (
            <Animated.View key={item.id} style={cardStyle}>
              <Pressable
                onPress={() => {
                  tap();
                  if (i === active) onOpen(i);
                  else scrollTo(i);
                }}
                accessibilityRole="imagebutton"
                accessibilityLabel={item.title}
                style={[styles.laneCard, { width: cardW, height: cardW * 1.32 }]}
              >
                <Image source={item.source} style={styles.fill} resizeMode="cover" />
                <LinearGradient
                  pointerEvents="none"
                  colors={['transparent', 'rgba(13,0,24,0.9)']}
                  locations={[0.55, 1]}
                  style={StyleSheet.absoluteFill}
                />
                <View style={styles.laneCaption} pointerEvents="none">
                  <Text style={styles.laneTitle} numberOfLines={1}>
                    {item.title}
                  </Text>
                </View>
              </Pressable>
            </Animated.View>
          );
        })}
      </Animated.ScrollView>

      <View style={styles.laneControls}>
        <TouchableOpacity
          style={[styles.laneArrow, active === 0 && styles.disabled]}
          disabled={active === 0}
          onPress={() => scrollTo(active - 1)}
          accessibilityRole="button"
          accessibilityLabel="Previous memory"
        >
          <GalleryControlIcon name="chevron-left" size={16} />
        </TouchableOpacity>
        <View style={styles.laneDots}>
          {galleryItems.map((g, i) => (
            <View key={g.id} style={[styles.laneDot, i === active && styles.laneDotActive]} />
          ))}
        </View>
        <TouchableOpacity
          style={[styles.laneArrow, active === COUNT - 1 && styles.disabled]}
          disabled={active === COUNT - 1}
          onPress={() => scrollTo(active + 1)}
          accessibilityRole="button"
          accessibilityLabel="Next memory"
        >
          <GalleryControlIcon name="chevron-right" size={16} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

function MemoryCard({
  item,
  index,
  width,
  tall,
  onOpen,
}: {
  item: GalleryItem;
  index: number;
  width: number;
  tall: boolean;
  onOpen: () => void;
}) {
  const entrance = useEntrance(index);
  const press = useRef(new Animated.Value(0)).current;
  const { isLiked, toggleLike } = useLikes();
  const loved = isLiked('photo', item.id);
  const [burst, setBurst] = useState(0);
  const lastTap = useRef(0);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (openTimer.current) clearTimeout(openTimer.current);
    },
    [],
  );

  const handlePress = () => {
    const now = Date.now();
    if (now - lastTap.current < 280) {
      if (openTimer.current) clearTimeout(openTimer.current);
      lastTap.current = 0;
      tap();
      if (!loved) {
        toggleLike('photo', item.id);
        setBurst((b) => b + 1);
      }
      return;
    }
    lastTap.current = now;
    openTimer.current = setTimeout(onOpen, 280);
  };

  const animatePress = (to: number) =>
    Animated.spring(press, { toValue: to, friction: 6, tension: 120, useNativeDriver: USE_NATIVE }).start();
  const photoH = width * (tall ? 1.28 : 1.08);

  return (
    <Animated.View
      style={[
        styles.memoryCard,
        { width, opacity: entrance.opacity ?? 1 },
        {
          transform: [
            ...(entrance.transform ?? []),
            { scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.97] }) },
          ],
        },
      ]}
    >
      <Pressable
        onPress={handlePress}
        onPressIn={() => animatePress(1)}
        onPressOut={() => animatePress(0)}
        accessibilityRole="imagebutton"
        accessibilityLabel={`${item.title}. Tap to open, double tap to send love.`}
        style={[styles.memoryCardPhoto, { height: photoH }]}
      >
        <Image source={item.source} style={styles.fill} resizeMode="cover" />
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(13,0,24,0.04)', 'rgba(13,0,24,0.72)']}
          locations={[0.4, 1]}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.memoryNumber} pointerEvents="none">
          <Text style={styles.memoryNumberText}>NO. {String(index + 1).padStart(2, '0')}</Text>
        </View>
        <HeartBurst trigger={burst} size={56} />
      </Pressable>
      <View style={styles.memoryCardFooter}>
        <View style={styles.memoryCardCopy}>
          <Text style={styles.memoryCardTitle} numberOfLines={1}>{item.title}</Text>
          <Text style={styles.memoryCardCaption} numberOfLines={2}>{item.caption}</Text>
        </View>
        <TouchableOpacity
          hitSlop={10}
          style={styles.memoryLikeButton}
          onPress={() => {
            tap();
            if (!loved) setBurst((b) => b + 1);
            toggleLike('photo', item.id);
          }}
          accessibilityRole="button"
          accessibilityState={{ selected: loved }}
          accessibilityLabel={loved ? 'Unlove photo' : 'Love photo'}
        >
          <Text style={[styles.memoryHeartGlyph, loved && styles.memoryHeartGlyphActive]}>♥</Text>
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
}

function PhotoViewer({
  startIndex,
  autoplay,
  onClose,
}: {
  startIndex: number;
  autoplay: boolean;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const show = useSlideshow(startIndex, autoplay);
  const [burst, setBurst] = useState(0);
  const lastTap = useRef(0);
  const drag = useRef(new Animated.Value(0)).current;
  const showRef = useRef(show);
  showRef.current = show;

  useEffect(() => {
    if (Platform.OS !== 'web') return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const current = showRef.current;
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        current.goTo(current.index + 1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        current.goTo(current.index - 1);
      } else if (event.code === 'Space') {
        event.preventDefault();
        current.setPlaying(!current.playing);
      } else if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderMove: (_, g) => drag.setValue(g.dx),
        onPanResponderRelease: (_, g) => {
          const s = showRef.current;
          if (g.dx < -50) s.goTo(s.index + 1);
          else if (g.dx > 50) s.goTo(s.index - 1);
          Animated.spring(drag, { toValue: 0, friction: 7, useNativeDriver: USE_NATIVE }).start();
        },
        onPanResponderTerminate: () => {
          Animated.spring(drag, { toValue: 0, friction: 7, useNativeDriver: USE_NATIVE }).start();
        },
      }),
    [drag],
  );

  const handleImageTap = () => {
    const now = Date.now();
    if (now - lastTap.current < 280) {
      tap();
      setBurst((b) => b + 1);
      lastTap.current = 0;
    } else {
      lastTap.current = now;
    }
  };

  const current = galleryItems[show.index];
  const photoW = Math.min(width - 24, 720);
  const photoH = height * 0.62;

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose} statusBarTranslucent>
      <StatusBar barStyle="light-content" />
      <View style={styles.viewerBg}>
        <View style={[StyleSheet.absoluteFill, styles.viewerBlurWrap]}>
          {USE_NATIVE ? (
            <StableSlideImage show={show} resizeMode="cover" blurRadius={30} />
          ) : (
            galleryItems.map((item, i) => (
              <Animated.View key={item.id} style={[StyleSheet.absoluteFill, { opacity: show.opacities[i] }]}>
                <Image source={item.source} style={styles.fill} blurRadius={30} resizeMode="cover" />
              </Animated.View>
            ))
          )}
        </View>
        <View style={[StyleSheet.absoluteFill, styles.viewerDim]} />
        <FloatingHearts count={8} />

        <Animated.View
          {...pan.panHandlers}
          style={[StyleSheet.absoluteFill, styles.center, { transform: [{ translateX: Animated.multiply(drag, 0.35) }] }]}
        >
          <Pressable onPress={handleImageTap} accessibilityLabel={`${current.title}. Double tap to send love.`}>
            <View style={[styles.viewerFrame, { width: photoW, height: photoH }]}>
              <SlideLayers show={show} resizeMode="contain" kenBurns />
            </View>
          </Pressable>
        </Animated.View>
        <HeartBurst trigger={burst} size={120} />

        <View style={[styles.viewerTop, { top: insets.top + 12 }]}>
          <TouchableOpacity style={styles.roundBtn} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close gallery">
            <GalleryControlIcon name="close" size={18} />
          </TouchableOpacity>
          <Text style={styles.counterText}>
            {show.index + 1} / {COUNT}
          </Text>
          <TouchableOpacity
            style={styles.roundBtn}
            onPress={() => {
              tap();
              show.setPlaying((p) => !p);
            }}
            accessibilityRole="button"
            accessibilityLabel={show.playing ? 'Pause slideshow' : 'Play slideshow'}
          >
            <GalleryControlIcon name={show.playing ? 'pause' : 'play'} size={16} />
          </TouchableOpacity>
        </View>

        <View style={[styles.viewerProgress, { top: insets.top + 64 }]}>
          <ProgressSegments show={show} />
        </View>

        <TouchableOpacity
          style={[styles.navBtn, styles.navLeft]}
          onPress={() => {
            tap();
            show.goTo(show.index - 1);
          }}
          accessibilityRole="button"
          accessibilityLabel="Previous photo"
        >
          <GalleryControlIcon name="chevron-left" size={20} />
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.navBtn, styles.navRight]}
          onPress={() => {
            tap();
            show.goTo(show.index + 1);
          }}
          accessibilityRole="button"
          accessibilityLabel="Next photo"
        >
          <GalleryControlIcon name="chevron-right" size={20} />
        </TouchableOpacity>

        <LinearGradient
          pointerEvents="none"
          colors={['transparent', 'rgba(13,0,24,0.96)']}
          style={[styles.captionBox, { paddingBottom: insets.bottom + 28 }]}
        >
          <Animated.View
            style={{
              alignItems: 'center',
              ...(USE_NATIVE
                ? {}
                : {
                    opacity: show.caption,
                    transform: [{ translateY: show.caption.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
                  }),
            }}
          >
            <Text style={styles.captionTitle}>{current.title}</Text>
            <Text style={styles.captionText}>{current.caption}</Text>
          </Animated.View>
          <Text style={styles.captionHint}>Swipe to browse, double tap to send love</Text>
        </LinearGradient>
      </View>
    </Modal>
  );
}

function SectionHeading({
  eyebrow,
  title,
  subtitle,
  count,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  count: string;
}) {
  return (
    <View style={styles.sectionHeading}>
      <View style={styles.sectionHeadingTop}>
        <Text style={styles.sectionEyebrow}>{eyebrow}</Text>
        <View style={styles.sectionCount}>
          <FontAwesome name="heart" size={10} color="#FF69B4" />
          <Text style={styles.sectionCountText}>{count}</Text>
        </View>
      </View>
      <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
      <Text style={styles.sectionSubtitle}>{subtitle}</Text>
    </View>
  );
}

export default function GalleryScreen() {
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  const [viewer, setViewer] = useState<{ index: number; autoplay: boolean } | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const sectionTops = useRef<{ lane: number; memories: number }>({ lane: 0, memories: 0 });

  const scrollToSection = (section: 'lane' | 'memories') => {
    scrollRef.current?.scrollTo({ y: sectionTops.current[section], animated: true });
  };

  useFocusEffect(
    useCallback(() => {
      const frame = requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({ x: 0, y: 0, animated: false });
      });
      return () => cancelAnimationFrame(frame);
    }, []),
  );

  const contentW = Math.min(screenW, MAX_CONTENT_W) - 32;
  const columnW = (contentW - 14) / 2;

  const columns = useMemo(() => {
    const left: { item: GalleryItem; index: number }[] = [];
    const right: { item: GalleryItem; index: number }[] = [];
    galleryItems.forEach((item, index) => (index % 2 === 0 ? left : right).push({ item, index }));
    return [left, right];
  }, []);

  const headerEntrance = useEntrance(0);
  const halo = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(halo, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: USE_NATIVE }),
        Animated.timing(halo, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: USE_NATIVE }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [halo]);

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#2A0040', '#0D0018', '#0D0018']} style={StyleSheet.absoluteFill} />
      <ScrollView
        ref={scrollRef}
        style={styles.scrollView}
        nestedScrollEnabled
        removeClippedSubviews={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scroll,
          {
            paddingTop: Platform.OS === 'web' ? 67 + insets.top : insets.top + 16,
            paddingBottom: insets.bottom + 120,
          },
        ]}
      >
        <Animated.View style={[styles.header, headerEntrance]}>
          <Text style={styles.headerKicker}>FOR MY ARYA</Text>
          <Text style={styles.headerTitle}>Our Gallery</Text>
          <Text style={styles.headerSub}>Every picture of you is my favourite picture.</Text>
          <View style={styles.statsRow}>
            <View style={styles.stat}>
              <FontAwesome name="image" size={12} color="#FFD700" />
              <Text style={styles.statText}>{COUNT} memories</Text>
            </View>
            <View style={styles.stat}>
              <FontAwesome name="heart" size={11} color="#FF69B4" />
              <Text style={styles.statText}>Infinite love</Text>
            </View>
          </View>
        </Animated.View>

        <View>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.halo,
              {
                height: contentW * 1.2 + 8,
                opacity: halo.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.9] }),
                transform: [{ scale: halo.interpolate({ inputRange: [0, 1], outputRange: [0.985, 1.02] }) }],
              },
            ]}
          >
            <LinearGradient
              colors={['#FF1493', '#FFD700', '#B388FF', '#FF1493']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.haloFill}
            />
          </Animated.View>
          <FeaturedReel
            width={contentW}
            enabled={!viewer}
            onOpen={(index, autoplay) => setViewer({ index, autoplay })}
          />
        </View>

        <View style={[styles.sectionJumps, { width: contentW }]}>
          <TouchableOpacity
            style={styles.sectionJumpButton}
            onPress={() => scrollToSection('lane')}
            accessibilityRole="button"
            accessibilityLabel="Jump to memory lane"
          >
            <FontAwesome name="clock-o" size={14} color="#FF9AC8" />
            <Text style={styles.sectionJumpText}>Memory lane</Text>
            <FontAwesome name="angle-down" size={14} color="#FF9AC8" />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.sectionJumpButton}
            onPress={() => scrollToSection('memories')}
            accessibilityRole="button"
            accessibilityLabel="Jump to beautiful memories"
          >
            <FontAwesome name="image" size={14} color="#FF9AC8" />
            <Text style={styles.sectionJumpText}>Photo wall</Text>
            <FontAwesome name="angle-down" size={14} color="#FF9AC8" />
          </TouchableOpacity>
        </View>

        <View
          style={[styles.sectionBlock, { width: contentW }]}
          onLayout={(event) => {
            sectionTops.current.lane = event.nativeEvent.layout.y;
          }}
        >
          <SectionHeading
            eyebrow="THE STORIES WE KEEP"
            title="Memory lane"
            subtitle="Swipe through the moments that feel like home."
            count={`${COUNT} stories`}
          />
          <MemoryLane width={contentW} onOpen={(index) => setViewer({ index, autoplay: false })} />
        </View>

        <View
          style={[styles.sectionBlock, { width: contentW }]}
          onLayout={(event) => {
            sectionTops.current.memories = event.nativeEvent.layout.y;
          }}
        >
          <SectionHeading
            eyebrow="A LITTLE COLLECTION OF US"
            title="Our beautiful memories"
            subtitle="Every favorite moment, kept close."
            count={`${COUNT} photos`}
          />
          <View style={[styles.masonry, { width: contentW }]}>
            {columns.map((col, c) => (
              <View key={c} style={[styles.column, { width: columnW }]}>
                {col.map(({ item, index }, i) => (
                  <MemoryCard
                    key={item.id}
                    item={item}
                    index={index}
                    width={columnW}
                    tall={(i + c) % 2 === 0}
                    onOpen={() => {
                      tap();
                      setViewer({ index, autoplay: false });
                    }}
                  />
                ))}
              </View>
            ))}
          </View>
        </View>

        <LinearGradient
          colors={['rgba(255,20,147,0.18)', 'rgba(255,215,0,0.08)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.noteCard, { width: contentW }]}
        >
          <FontAwesome name="quote-left" size={18} color="#FF69B4" />
          <Text style={styles.noteText}>
            If I could frame every second I have spent with you, the walls of the world would not be enough.
          </Text>
          <Text style={styles.noteSign}>Forever yours, Anup</Text>
        </LinearGradient>
      </ScrollView>

      {viewer && <PhotoViewer startIndex={viewer.index} autoplay={viewer.autoplay} onClose={() => setViewer(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0D0018',
  },
  scrollView: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  fill: {
    width: '100%',
    height: '100%',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.35,
  },
  header: {
    alignItems: 'center',
    marginBottom: 20,
  },
  headerKicker: {
    color: '#FF69B4',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 4,
  },
  headerTitle: {
    color: '#FFD700',
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginTop: 6,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    textShadowColor: 'rgba(255,20,147,0.6)',
    textShadowRadius: 16,
    textShadowOffset: { width: 0, height: 0 },
  },
  headerSub: {
    color: '#CC88AA',
    fontSize: 14,
    marginTop: 6,
    textAlign: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  stat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,105,180,0.25)',
  },
  statText: {
    color: '#FFE8F0',
    fontSize: 12,
    fontWeight: '600',
  },
  halo: {
    position: 'absolute',
    top: -4,
    left: -4,
    right: -4,
    borderRadius: 30,
    overflow: 'hidden',
  },
  haloFill: {
    flex: 1,
  },
  featured: {
    borderRadius: 26,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(255,105,180,0.45)',
    backgroundColor: '#1A002A',
    shadowColor: '#FF1493',
    shadowOpacity: 0.45,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  tapZones: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
  },
  tapSide: {
    flex: 1,
  },
  tapCenter: {
    flex: 2,
  },
  featuredTop: {
    position: 'absolute',
    top: 12,
    left: 14,
    right: 14,
    gap: 12,
  },
  featuredTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  segments: {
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
    backgroundColor: '#FF69B4',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(13,0,24,0.6)',
  },
  pillText: {
    color: '#FFE8F0',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(13,0,24,0.68)',
    borderWidth: 1,
    borderColor: 'rgba(255,105,180,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnLiked: {
    backgroundColor: 'rgba(255,105,180,0.22)',
    borderColor: 'rgba(255,105,180,0.75)',
  },
  featuredHeartGlyph: {
    color: '#FFD3E5',
    fontSize: 19,
    lineHeight: 22,
    fontWeight: '700',
    includeFontPadding: false,
    textAlign: 'center',
  },
  featuredHeartGlyphActive: {
    color: '#FF4F98',
  },
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: '#FFD700',
  },
  playText: {
    color: '#0D0018',
    fontSize: 12,
    fontWeight: '800',
  },
  featuredBottom: {
    position: 'absolute',
    left: 18,
    right: 18,
    bottom: 20,
  },
  featuredKicker: {
    color: '#FFD700',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  featuredTitle: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '800',
    marginTop: 4,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  featuredCaption: {
    color: '#FFD6EA',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
  },
  strip: {
    marginTop: 14,
  },
  stripContent: {
    gap: THUMB_GAP,
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  thumbActive: {
    borderColor: '#FF69B4',
    transform: [{ scale: 1.06 }],
  },
  thumbDim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(13,0,24,0.45)',
  },
  sectionJumps: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
    marginBottom: 4,
  },
  sectionJumpButton: {
    flex: 1,
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 10,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: 'rgba(255,105,180,0.28)',
    backgroundColor: 'rgba(255,255,255,0.045)',
  },
  sectionJumpText: {
    color: '#FFE7F1',
    fontSize: 12,
    fontWeight: '700',
  },
  sectionBlock: {
    marginTop: 18,
  },
  sectionHeading: {
    marginTop: 10,
    marginBottom: 14,
  },
  sectionHeadingTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 7,
  },
  sectionEyebrow: {
    color: '#FF9AC8',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.8,
    textTransform: 'uppercase',
  },
  sectionCount: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,105,180,0.24)',
    backgroundColor: 'rgba(255,105,180,0.08)',
  },
  sectionCountText: {
    color: '#F8DCE9',
    fontSize: 10,
    fontWeight: '700',
  },
  sectionTitle: {
    color: '#FFF7FB',
    fontSize: 25,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  sectionSubtitle: {
    color: '#CDB3C2',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
  },
  laneCard: {
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#1A002A',
    borderWidth: 1.5,
    borderColor: 'rgba(255,215,0,0.4)',
    shadowColor: '#FF1493',
    shadowOpacity: 0.5,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  laneCaption: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 14,
  },
  laneTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    fontStyle: 'italic',
  },
  laneControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  laneArrow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(111,35,107,0.86)',
    borderWidth: 1,
    borderColor: 'rgba(255,105,180,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  laneDots: {
    flexDirection: 'row',
    gap: 5,
  },
  laneDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  laneDotActive: {
    width: 18,
    backgroundColor: '#FFD700',
  },
  masonry: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  column: {
    flexShrink: 0,
    gap: 16,
  },
  memoryCard: {
    overflow: 'hidden',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.11)',
    backgroundColor: '#200D24',
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 7 },
    elevation: 7,
  },
  memoryCardPhoto: {
    width: '100%',
    overflow: 'hidden',
    backgroundColor: '#31172F',
  },
  memoryNumber: {
    position: 'absolute',
    top: 11,
    left: 11,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    backgroundColor: 'rgba(13,0,24,0.7)',
  },
  memoryNumberText: {
    color: '#FFF0F7',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
  },
  memoryCardFooter: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
    backgroundColor: '#200D24',
  },
  memoryCardCopy: {
    flex: 1,
    gap: 4,
  },
  memoryCardTitle: {
    color: '#FFF6FA',
    fontSize: 13,
    fontWeight: '700',
  },
  memoryCardCaption: {
    color: '#CDB3C2',
    fontSize: 10,
    lineHeight: 14,
  },
  memoryLikeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,105,180,0.46)',
    backgroundColor: 'rgba(255,105,180,0.15)',
    shadowColor: '#FF69B4',
    shadowOpacity: 0.24,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  memoryHeartGlyph: {
    color: '#FFD3E5',
    fontSize: 19,
    lineHeight: 22,
    fontWeight: '700',
    includeFontPadding: false,
    textAlign: 'center',
  },
  memoryHeartGlyphActive: {
    color: '#FF4F98',
  },
  burstShadow: {
    textShadowColor: 'rgba(0,0,0,0.35)',
    textShadowRadius: 12,
    textShadowOffset: { width: 0, height: 2 },
  },
  noteCard: {
    marginTop: 26,
    padding: 22,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,105,180,0.3)',
    alignItems: 'center',
  },
  noteText: {
    color: '#FFE8F0',
    fontSize: 16,
    lineHeight: 25,
    textAlign: 'center',
    fontStyle: 'italic',
    marginTop: 10,
  },
  noteSign: {
    color: '#FFD700',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 12,
  },
  viewerBg: {
    flex: 1,
    backgroundColor: '#000',
  },
  viewerBlurWrap: {
    opacity: 0.55,
  },
  viewerDim: {
    backgroundColor: 'rgba(13,0,24,0.6)',
  },
  viewerFrame: {
    overflow: 'hidden',
    borderRadius: 18,
  },
  viewerTop: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 30,
    elevation: 30,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  roundBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(111,35,107,0.9)',
    borderWidth: 1,
    borderColor: 'rgba(255,105,180,0.8)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  counterText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 1,
  },
  viewerProgress: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 30,
    elevation: 30,
  },
  navBtn: {
    position: 'absolute',
    top: '46%',
    zIndex: 30,
    elevation: 30,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(111,35,107,0.9)',
    borderWidth: 1,
    borderColor: 'rgba(255,105,180,0.8)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navLeft: {
    left: 10,
  },
  navRight: {
    right: 10,
  },
  captionBox: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingTop: 50,
    paddingHorizontal: 28,
  },
  captionTitle: {
    color: '#FFD700',
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  captionText: {
    color: '#FFE8F0',
    fontSize: 15,
    lineHeight: 23,
    textAlign: 'center',
    marginTop: 6,
  },
  captionHint: {
    color: 'rgba(255,179,217,0.7)',
    fontSize: 11,
    marginTop: 10,
    letterSpacing: 0.5,
  },
});
