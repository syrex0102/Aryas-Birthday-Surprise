import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  FlatList,
  Image,
  ImageSourcePropType,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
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
import { LinearGradient } from 'expo-linear-gradient';
import { Feather, FontAwesome } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import FloatingHearts from '@/components/FloatingHearts';

const USE_NATIVE = Platform.OS !== 'web';
const MAX_CONTENT_W = 520;
const SLIDESHOW_MS = 3800;

interface GalleryItem {
  id: number;
  source: ImageSourcePropType;
  title: string;
  caption: string;
}

const galleryItems: GalleryItem[] = [
  {
    id: 1,
    source: require('../../assets/images/photo1.jpg'),
    title: 'My Saree Queen',
    caption: 'My beautiful Arya in a stunning saree. You take my breath away every single time.',
  },
  {
    id: 2,
    source: require('../../assets/images/photo2.jpg'),
    title: 'That Smile',
    caption: 'The smile that melts my heart. I would cross every ocean just to see it again.',
  },
  {
    id: 3,
    source: require('../../assets/images/photo3.jpg'),
    title: 'Gorgeous Always',
    caption: 'Gorgeous as always, my love. The camera is lucky, but I am luckier.',
  },
  {
    id: 4,
    source: require('../../assets/images/photo4.jpg'),
    title: 'My Garden Flower',
    caption: 'Arya in the garden, and somehow still the most beautiful flower there.',
  },
  {
    id: 5,
    source: require('../../assets/images/photo5.jpg'),
    title: 'Traditional Beauty',
    caption: 'Traditional and stunning. My queen, my pride, my whole heart.',
  },
  {
    id: 6,
    source: require('../../assets/images/photo6.png'),
    title: 'Anup & Arya',
    caption: 'Us, forever. Every chapter of my story has your name written on it.',
  },
  {
    id: 7,
    source: require('../../assets/images/roses.png'),
    title: 'Roses for My Rose',
    caption: 'A bouquet for the girl who made my whole life bloom. Happy Birthday, Arya.',
  },
  {
    id: 8,
    source: require('../../assets/images/banner.png'),
    title: 'Our Love Story',
    caption: 'Our love story is my favourite story ever told, and it is only just beginning.',
  },
];

const TILTS = ['-2.5deg', '2deg', '1.5deg', '-1.8deg', '-1deg', '2.4deg', '1deg', '-2deg'];

function tap() {
  if (Platform.OS !== 'web') Haptics.selectionAsync();
}

function useEntrance(index: number) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(value, {
      toValue: 1,
      duration: 650,
      delay: 120 + index * 90,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE,
    }).start();
  }, [value, index]);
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

function FeaturedSlideshow({
  width,
  onOpen,
}: {
  width: number;
  onOpen: (index: number, autoplay: boolean) => void;
}) {
  const [index, setIndex] = useState(0);
  const fade = useRef(new Animated.Value(1)).current;
  const zoom = useRef(new Animated.Value(0)).current;
  const height = width * 1.15;

  useEffect(() => {
    zoom.setValue(0);
    const kenBurns = Animated.timing(zoom, {
      toValue: 1,
      duration: SLIDESHOW_MS + 600,
      easing: Easing.linear,
      useNativeDriver: USE_NATIVE,
    });
    kenBurns.start();
    const timer = setTimeout(() => {
      Animated.timing(fade, { toValue: 0, duration: 450, easing: Easing.in(Easing.quad), useNativeDriver: USE_NATIVE }).start(() => {
        setIndex((i) => (i + 1) % galleryItems.length);
        Animated.timing(fade, { toValue: 1, duration: 650, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE }).start();
      });
    }, SLIDESHOW_MS);
    return () => {
      clearTimeout(timer);
      kenBurns.stop();
    };
  }, [index, fade, zoom]);

  const item = galleryItems[index];

  return (
    <Pressable
      onPress={() => {
        tap();
        onOpen(index, false);
      }}
      accessibilityRole="imagebutton"
      accessibilityLabel={`Featured photo: ${item.title}. Tap to view full screen.`}
      style={[styles.featured, { width, height }]}
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            opacity: fade,
            transform: [{ scale: zoom.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) }],
          },
        ]}
      >
        <Image source={item.source} style={styles.fill} resizeMode="cover" />
      </Animated.View>
      <LinearGradient
        colors={['rgba(13,0,24,0.55)', 'transparent', 'transparent', 'rgba(13,0,24,0.95)']}
        locations={[0, 0.22, 0.5, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.featuredTop}>
        <View style={styles.pill}>
          <FontAwesome name="heart" size={11} color="#FF69B4" />
          <Text style={styles.pillText}>Memory of the moment</Text>
        </View>
        <TouchableOpacity
          style={styles.playBtn}
          onPress={() => {
            tap();
            onOpen(index, true);
          }}
          accessibilityRole="button"
          accessibilityLabel="Play slideshow"
        >
          <Feather name="play" size={14} color="#0D0018" />
          <Text style={styles.playText}>Slideshow</Text>
        </TouchableOpacity>
      </View>
      <Animated.View style={[styles.featuredBottom, { opacity: fade }]}>
        <Text style={styles.featuredTitle}>{item.title}</Text>
        <Text style={styles.featuredCaption} numberOfLines={2}>
          {item.caption}
        </Text>
        <View style={styles.dots}>
          {galleryItems.map((g, i) => (
            <View key={g.id} style={[styles.dot, i === index && styles.dotActive]} />
          ))}
        </View>
      </Animated.View>
    </Pressable>
  );
}

function Polaroid({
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
  const [loved, setLoved] = useState(false);
  const [burst, setBurst] = useState(0);
  const lastTap = useRef(0);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (openTimer.current) clearTimeout(openTimer.current);
  }, []);

  const handlePress = () => {
    const now = Date.now();
    if (now - lastTap.current < 280) {
      if (openTimer.current) clearTimeout(openTimer.current);
      lastTap.current = 0;
      tap();
      setLoved(true);
      setBurst((b) => b + 1);
      return;
    }
    lastTap.current = now;
    openTimer.current = setTimeout(onOpen, 280);
  };

  const animatePress = (to: number) =>
    Animated.spring(press, { toValue: to, friction: 6, tension: 120, useNativeDriver: USE_NATIVE }).start();

  const photoH = (width - 16) * (tall ? 1.35 : 1);

  return (
    <Animated.View
      style={[
        entrance,
        {
          transform: [
            ...entrance.transform,
            { rotate: TILTS[index % TILTS.length] },
            { scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.96] }) },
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
        style={[styles.polaroid, { width }]}
      >
        <View style={styles.tape} />
        <View style={[styles.polaroidPhoto, { height: photoH }]}>
          <Image source={item.source} style={styles.fill} resizeMode="cover" />
          <HeartBurst trigger={burst} size={56} />
        </View>
        <View style={styles.polaroidFooter}>
          <Text style={styles.polaroidTitle} numberOfLines={1}>
            {item.title}
          </Text>
          <TouchableOpacity
            hitSlop={10}
            onPress={() => {
              tap();
              setLoved((l) => !l);
              if (!loved) setBurst((b) => b + 1);
            }}
            accessibilityRole="button"
            accessibilityLabel={loved ? 'Unlove photo' : 'Love photo'}
          >
            <FontAwesome name={loved ? 'heart' : 'heart-o'} size={16} color="#FF1493" />
          </TouchableOpacity>
        </View>
      </Pressable>
    </Animated.View>
  );
}

function PhotoViewer({
  startIndex,
  autoplay: initialAutoplay,
  onClose,
}: {
  startIndex: number;
  autoplay: boolean;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const listRef = useRef<FlatList<GalleryItem>>(null);
  const [index, setIndex] = useState(startIndex);
  const [autoplay, setAutoplay] = useState(initialAutoplay);
  const [burst, setBurst] = useState(0);
  const lastTap = useRef(0);
  const progress = useRef(new Animated.Value(0)).current;

  const goTo = useCallback(
    (next: number) => {
      const target = (next + galleryItems.length) % galleryItems.length;
      listRef.current?.scrollToIndex({ index: target, animated: true });
      setIndex(target);
    },
    [],
  );

  useEffect(() => {
    progress.setValue(0);
    if (!autoplay) return;
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: SLIDESHOW_MS,
      easing: Easing.linear,
      useNativeDriver: false,
    });
    anim.start(({ finished }) => {
      if (finished) goTo(index + 1);
    });
    return () => anim.stop();
  }, [autoplay, index, goTo, progress]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(e.nativeEvent.contentOffset.x / width);
    if (next !== index && next >= 0 && next < galleryItems.length) setIndex(next);
  };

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

  const current = galleryItems[index];

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose} statusBarTranslucent>
      <StatusBar barStyle="light-content" />
      <View style={styles.viewerBg}>
        <Image source={current.source} style={[StyleSheet.absoluteFill, styles.viewerBlur]} blurRadius={30} resizeMode="cover" />
        <View style={[StyleSheet.absoluteFill, styles.viewerDim]} />

        <FlatList
          ref={listRef}
          data={galleryItems}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={startIndex}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          keyExtractor={(item) => item.id.toString()}
          onScroll={onScroll}
          scrollEventThrottle={32}
          renderItem={({ item }) => (
            <Pressable onPress={handleImageTap} style={[styles.center, { width, height }]} accessibilityLabel={item.title}>
              <Image source={item.source} style={{ width: width - 24, height: height * 0.66 }} resizeMode="contain" />
            </Pressable>
          )}
        />
        <HeartBurst trigger={burst} size={120} />

        <View style={[styles.viewerTop, { top: insets.top + 12 }]}>
          <TouchableOpacity style={styles.roundBtn} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close gallery">
            <Feather name="x" size={20} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.counterText}>
            {index + 1} / {galleryItems.length}
          </Text>
          <TouchableOpacity
            style={styles.roundBtn}
            onPress={() => {
              tap();
              setAutoplay((a) => !a);
            }}
            accessibilityRole="button"
            accessibilityLabel={autoplay ? 'Pause slideshow' : 'Play slideshow'}
          >
            <Feather name={autoplay ? 'pause' : 'play'} size={18} color="#fff" />
          </TouchableOpacity>
        </View>

        <View style={[styles.progressRow, { top: insets.top + 64 }]}>
          {galleryItems.map((g, i) => (
            <View key={g.id} style={styles.progressTrack}>
              {i < index && <View style={[styles.progressFill, { width: '100%' }]} />}
              {i === index && (
                <Animated.View
                  style={[
                    styles.progressFill,
                    { width: autoplay ? progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) : '100%' },
                  ]}
                />
              )}
            </View>
          ))}
        </View>

        <TouchableOpacity style={[styles.navBtn, styles.navLeft]} onPress={() => goTo(index - 1)} accessibilityLabel="Previous photo">
          <Feather name="chevron-left" size={26} color="#fff" />
        </TouchableOpacity>
        <TouchableOpacity style={[styles.navBtn, styles.navRight]} onPress={() => goTo(index + 1)} accessibilityLabel="Next photo">
          <Feather name="chevron-right" size={26} color="#fff" />
        </TouchableOpacity>

        <LinearGradient
          pointerEvents="none"
          colors={['transparent', 'rgba(13,0,24,0.96)']}
          style={[styles.captionBox, { paddingBottom: insets.bottom + 28 }]}
        >
          <Text style={styles.captionTitle}>{current.title}</Text>
          <Text style={styles.captionText}>{current.caption}</Text>
          <Text style={styles.captionHint}>Double tap to send love</Text>
        </LinearGradient>
      </View>
    </Modal>
  );
}

export default function GalleryScreen() {
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  const [viewer, setViewer] = useState<{ index: number; autoplay: boolean } | null>(null);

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
        Animated.timing(halo, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: USE_NATIVE }),
        Animated.timing(halo, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: USE_NATIVE }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [halo]);

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#2A0040', '#0D0018', '#0D0018']} style={StyleSheet.absoluteFill} />
      <FloatingHearts count={12} />
      <ScrollView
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
              <Feather name="image" size={12} color="#FFD700" />
              <Text style={styles.statText}>{galleryItems.length} memories</Text>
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
                opacity: halo.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.9] }),
                transform: [{ scale: halo.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1.03] }) }],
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
          <FeaturedSlideshow width={contentW} onOpen={(index, autoplay) => setViewer({ index, autoplay })} />
        </View>

        <View style={styles.sectionLabelRow}>
          <View style={styles.sectionLine} />
          <Text style={styles.sectionLabel}>Our little moments</Text>
          <View style={styles.sectionLine} />
        </View>

        <View style={[styles.masonry, { width: contentW }]}>
          {columns.map((col, c) => (
            <View key={c} style={[styles.column, c === 1 && styles.columnOffset]}>
              {col.map(({ item, index }, i) => (
                <Polaroid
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

      {viewer && (
        <PhotoViewer startIndex={viewer.index} autoplay={viewer.autoplay} onClose={() => setViewer(null)} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0D0018',
  },
  scroll: {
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
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginTop: 6,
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
    bottom: -4,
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
  featuredTop: {
    position: 'absolute',
    top: 14,
    left: 14,
    right: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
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
    bottom: 18,
  },
  featuredTitle: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '800',
  },
  featuredCaption: {
    color: '#FFD6EA',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 4,
  },
  dots: {
    flexDirection: 'row',
    gap: 5,
    marginTop: 12,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  dotActive: {
    width: 18,
    backgroundColor: '#FF69B4',
  },
  sectionLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 30,
    marginBottom: 18,
    alignSelf: 'stretch',
  },
  sectionLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(255,105,180,0.3)',
  },
  sectionLabel: {
    color: '#FFB3D9',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  masonry: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  column: {
    gap: 22,
  },
  columnOffset: {
    marginTop: 34,
  },
  polaroid: {
    backgroundColor: '#FFF7FB',
    padding: 8,
    paddingBottom: 0,
    borderRadius: 6,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  tape: {
    position: 'absolute',
    top: -9,
    alignSelf: 'center',
    width: 46,
    height: 16,
    borderRadius: 2,
    backgroundColor: 'rgba(255,182,217,0.85)',
    zIndex: 2,
    transform: [{ rotate: '-4deg' }],
  },
  polaroidPhoto: {
    width: '100%',
    borderRadius: 3,
    overflow: 'hidden',
    backgroundColor: '#E9D6E2',
  },
  polaroidFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 2,
    gap: 6,
  },
  polaroidTitle: {
    flex: 1,
    color: '#5A0F3C',
    fontSize: 13,
    fontWeight: '700',
    fontStyle: 'italic',
  },
  burstShadow: {
    textShadowColor: 'rgba(0,0,0,0.35)',
    textShadowRadius: 12,
    textShadowOffset: { width: 0, height: 2 },
  },
  noteCard: {
    marginTop: 34,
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
  viewerBlur: {
    width: '100%',
    height: '100%',
    opacity: 0.55,
  },
  viewerDim: {
    backgroundColor: 'rgba(13,0,24,0.6)',
  },
  viewerTop: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  roundBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  counterText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 1,
  },
  progressRow: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    gap: 4,
  },
  progressTrack: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.25)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#FF69B4',
  },
  navBtn: {
    position: 'absolute',
    top: '46%',
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.14)',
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
