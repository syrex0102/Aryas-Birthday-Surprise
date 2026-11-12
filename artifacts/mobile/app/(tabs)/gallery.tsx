import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather, FontAwesome } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import FloatingHearts from '@/components/FloatingHearts';

interface GalleryItem {
  id: number;
  source: ImageSourcePropType;
  title: string;
  note: string;
  tag: string;
}

const galleryItems: GalleryItem[] = [
  {
    id: 1,
    source: require('../../assets/images/photo1.jpg'),
    title: 'Grace in a Saree',
    note: 'Six yards of fabric, and somehow you made the whole world look underdressed.',
    tag: 'Elegance',
  },
  {
    id: 2,
    source: require('../../assets/images/photo2.jpg'),
    title: 'That Smile',
    note: 'The one that melts every worry I have ever had. Please never stop smiling like this.',
    tag: 'My Favourite',
  },
  {
    id: 3,
    source: require('../../assets/images/photo3.jpg'),
    title: 'Simply Gorgeous',
    note: 'I could look at this picture a thousand times and still find something new to love.',
    tag: 'Breathtaking',
  },
  {
    id: 4,
    source: require('../../assets/images/photo4.jpg'),
    title: 'The Prettiest Flower',
    note: 'A whole garden around you, and still you were the most beautiful bloom in it.',
    tag: 'Garden Days',
  },
  {
    id: 5,
    source: require('../../assets/images/photo5.jpg'),
    title: 'My Queen',
    note: 'Traditional, radiant, and royal. A crown would only be a formality.',
    tag: 'Royalty',
  },
  {
    id: 6,
    source: require('../../assets/images/photo6.png'),
    title: 'Us, Forever',
    note: 'Anup and Arya. My favourite two names, written side by side for always.',
    tag: 'Together',
  },
  {
    id: 7,
    source: require('../../assets/images/banner.png'),
    title: 'Our Love Story',
    note: 'Every chapter with you has been my favourite one so far, and the best is still ahead.',
    tag: 'Our Story',
  },
  {
    id: 8,
    source: require('../../assets/images/roses.png'),
    title: 'Roses for My Rose',
    note: 'A bouquet for the girl who makes every day feel like spring. Happy Birthday, love.',
    tag: 'Birthday',
  },
];

const FEATURED = galleryItems.slice(0, 5);
const PALETTE = {
  bg: '#0D0018',
  pink: '#FF1493',
  softPink: '#FFB3D9',
  gold: '#FFD700',
  cream: '#FFF6FA',
  muted: '#CC88AA',
};
const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

function tap() {
  if (Platform.OS !== 'web') Haptics.selectionAsync();
}

function FeaturedCarousel({ onOpen }: { onOpen: (index: number) => void }) {
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(width, 720) - 40;
  const cardHeight = Math.min(cardWidth * 1.15, 460);
  const listRef = useRef<FlatList<GalleryItem>>(null);
  const zoom = useRef(new Animated.Value(0)).current;
  const [active, setActive] = useState(0);
  const interacting = useRef(false);

  useEffect(() => {
    zoom.setValue(0);
    const anim = Animated.timing(zoom, {
      toValue: 1,
      duration: 4200,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    });
    anim.start();
    const timer = setTimeout(() => {
      if (interacting.current) return;
      const next = (active + 1) % FEATURED.length;
      listRef.current?.scrollToOffset({ offset: next * (cardWidth + 12), animated: true });
      setActive(next);
    }, 4200);
    return () => {
      anim.stop();
      clearTimeout(timer);
    };
  }, [active, cardWidth, zoom]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.max(
      0,
      Math.min(FEATURED.length - 1, Math.round(e.nativeEvent.contentOffset.x / (cardWidth + 12))),
    );
    if (index !== active) setActive(index);
  };

  return (
    <View>
      <FlatList
        ref={listRef}
        data={FEATURED}
        horizontal
        keyExtractor={(item) => `featured-${item.id}`}
        showsHorizontalScrollIndicator={false}
        snapToInterval={cardWidth + 12}
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
        onScrollBeginDrag={() => {
          interacting.current = true;
        }}
        onScrollEndDrag={() => {
          interacting.current = false;
        }}
        onScroll={onScroll}
        scrollEventThrottle={32}
        renderItem={({ item, index }) => {
          const scale = index === active ? zoom.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) : 1;
          return (
            <Pressable
              onPress={() => {
                tap();
                onOpen(galleryItems.findIndex((g) => g.id === item.id));
              }}
              accessibilityRole="imagebutton"
              accessibilityLabel={`Open photo: ${item.title}`}
              style={[styles.featuredCard, { width: cardWidth, height: cardHeight }]}
            >
              <Animated.Image
                source={item.source}
                style={[StyleSheet.absoluteFill, { width: cardWidth, height: cardHeight, transform: [{ scale }] }]}
                resizeMode="cover"
              />
              <LinearGradient
                colors={['rgba(13,0,24,0)', 'rgba(13,0,24,0.15)', 'rgba(13,0,24,0.92)']}
                locations={[0, 0.5, 1]}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.featuredBadge}>
                <FontAwesome name="heart" size={10} color={PALETTE.pink} />
                <Text style={styles.featuredBadgeText}>{item.tag}</Text>
              </View>
              <View style={styles.featuredCopy}>
                <Text style={styles.featuredIndex}>{`Memory ${String(index + 1).padStart(2, '0')}`}</Text>
                <Text style={styles.featuredTitle}>{item.title}</Text>
                <Text style={styles.featuredNote} numberOfLines={2}>
                  {item.note}
                </Text>
              </View>
            </Pressable>
          );
        }}
      />
      <View style={styles.dots}>
        {FEATURED.map((item, i) => (
          <View key={item.id} style={[styles.dot, i === active && styles.dotActive]} />
        ))}
      </View>
    </View>
  );
}

function Polaroid({
  item,
  index,
  width,
  height,
  onPress,
}: {
  item: GalleryItem;
  index: number;
  width: number;
  height: number;
  onPress: () => void;
}) {
  const enter = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(0)).current;
  const tilt = index % 3 === 0 ? -2 : index % 3 === 1 ? 1.5 : -0.8;

  useEffect(() => {
    Animated.timing(enter, {
      toValue: 1,
      duration: 700,
      delay: 120 + index * 90,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    }).start();
  }, [enter, index]);

  const animatePress = (to: number) =>
    Animated.spring(press, { toValue: to, friction: 6, tension: 120, useNativeDriver: true }).start();

  return (
    <Animated.View
      style={{
        opacity: enter,
        transform: [
          { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [30, 0] }) },
          { rotate: `${tilt}deg` },
          { scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.96] }) },
        ],
      }}
    >
      <Pressable
        onPress={onPress}
        onPressIn={() => animatePress(1)}
        onPressOut={() => animatePress(0)}
        accessibilityRole="imagebutton"
        accessibilityLabel={`Open photo: ${item.title}`}
        style={[styles.polaroid, { width }]}
      >
        <View style={[styles.tape, { transform: [{ rotate: `${-tilt * 3}deg` }] }]} />
        <Image source={item.source} style={{ width: width - 16, height, borderRadius: 4 }} resizeMode="cover" />
        <View style={styles.polaroidCaption}>
          <Text style={styles.polaroidTitle} numberOfLines={1}>
            {item.title}
          </Text>
          <FontAwesome name="heart" size={11} color={PALETTE.pink} />
        </View>
      </Pressable>
    </Animated.View>
  );
}

function MemoryWall({ onOpen }: { onOpen: (index: number) => void }) {
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, 720) - 40;
  const colWidth = (contentWidth - 14) / 2;
  const heights = [1.25, 0.95, 1.05, 1.3, 1.15, 0.9, 1.2, 1.0];
  const columns: { item: GalleryItem; index: number }[][] = [[], []];
  galleryItems.forEach((item, index) => columns[index % 2].push({ item, index }));

  return (
    <View style={[styles.wall, { width: contentWidth }]}>
      {columns.map((col, c) => (
        <View key={c} style={[styles.wallColumn, c === 1 && { marginTop: 28 }]}>
          {col.map(({ item, index }) => (
            <Polaroid
              key={item.id}
              item={item}
              index={index}
              width={colWidth}
              height={(colWidth - 16) * heights[index % heights.length]}
              onPress={() => {
                tap();
                onOpen(index);
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

function HeartBurst({ trigger }: { trigger: number }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!trigger) return;
    anim.setValue(0);
    Animated.timing(anim, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [anim, trigger]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.heartBurst,
        {
          opacity: anim.interpolate({ inputRange: [0, 0.15, 0.7, 1], outputRange: [0, 1, 1, 0] }),
          transform: [
            { scale: anim.interpolate({ inputRange: [0, 0.3, 0.5, 1], outputRange: [0.2, 1.25, 1, 1.1] }) },
            { translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [0, -30] }) },
          ],
        },
      ]}
    >
      <FontAwesome name="heart" size={110} color={PALETTE.pink} />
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
  const listRef = useRef<FlatList<GalleryItem>>(null);
  const thumbsRef = useRef<ScrollView>(null);
  const [index, setIndex] = useState(startIndex);
  const [playing, setPlaying] = useState(autoplay);
  const [loved, setLoved] = useState<Record<number, boolean>>({});
  const [burst, setBurst] = useState(0);
  const lastTap = useRef(0);
  const captionAnim = useRef(new Animated.Value(1)).current;
  const progress = useRef(new Animated.Value(0)).current;
  const current = galleryItems[index];

  const goTo = useCallback(
    (next: number, animated = true) => {
      const wrapped = (next + galleryItems.length) % galleryItems.length;
      listRef.current?.scrollToOffset({ offset: wrapped * width, animated });
      setIndex(wrapped);
    },
    [width],
  );

  useEffect(() => {
    captionAnim.setValue(0);
    Animated.timing(captionAnim, { toValue: 1, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    thumbsRef.current?.scrollTo({ x: Math.max(0, index * 62 - width / 2 + 31), animated: true });
  }, [captionAnim, index, width]);

  useEffect(() => {
    if (!playing) {
      progress.stopAnimation();
      progress.setValue(0);
      return;
    }
    progress.setValue(0);
    const anim = Animated.timing(progress, { toValue: 1, duration: 3500, easing: Easing.linear, useNativeDriver: true });
    anim.start(({ finished }) => {
      if (finished) goTo(index + 1);
    });
    return () => anim.stop();
  }, [goTo, index, playing, progress]);

  const toggleLove = (id: number, forceOn = false) => {
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setLoved((prev) => ({ ...prev, [id]: forceOn ? true : !prev[id] }));
  };

  const onImagePress = () => {
    const now = Date.now();
    if (now - lastTap.current < 280) {
      toggleLove(current.id, true);
      setBurst((b) => b + 1);
    }
    lastTap.current = now;
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.max(0, Math.min(galleryItems.length - 1, Math.round(e.nativeEvent.contentOffset.x / width)));
    if (next !== index) setIndex(next);
  };

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose} statusBarTranslucent>
      <StatusBar barStyle="light-content" />
      <View style={styles.viewerBg}>
        <Image source={current.source} style={StyleSheet.absoluteFill} blurRadius={30} resizeMode="cover" />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(13,0,24,0.82)' }]} />

        <FlatList
          ref={listRef}
          data={galleryItems}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={startIndex}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          keyExtractor={(item) => `view-${item.id}`}
          onScroll={onScroll}
          scrollEventThrottle={32}
          onScrollBeginDrag={() => setPlaying(false)}
          renderItem={({ item }) => (
            <Pressable onPress={onImagePress} style={{ width, height, justifyContent: 'center' }} accessibilityLabel={item.title}>
              <Image source={item.source} style={{ width, height: height * 0.62 }} resizeMode="contain" />
            </Pressable>
          )}
        />

        <HeartBurst trigger={burst} />

        <View style={[styles.viewerTop, { paddingTop: insets.top + 12 }]}>
          <Pressable onPress={onClose} style={styles.roundBtn} accessibilityRole="button" accessibilityLabel="Close gallery">
            <Feather name="x" size={20} color="#fff" />
          </Pressable>
          <Text style={styles.viewerCounter}>{`${index + 1} of ${galleryItems.length}`}</Text>
          <Pressable
            onPress={() => {
              tap();
              setPlaying((p) => !p);
            }}
            style={styles.roundBtn}
            accessibilityRole="button"
            accessibilityLabel={playing ? 'Pause slideshow' : 'Play slideshow'}
          >
            <Feather name={playing ? 'pause' : 'play'} size={18} color="#fff" />
          </Pressable>
        </View>

        {playing && (
          <View style={[styles.progressTrack, { top: insets.top + 64, width: width - 40 }]}>
            <Animated.View
              style={[
                styles.progressFill,
                {
                  width: width - 40,
                  transform: [
                    { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-(width - 40) / 2, 0] }) },
                    { scaleX: progress },
                  ],
                },
              ]}
            />
          </View>
        )}

        <Pressable
          style={[styles.navBtn, { left: 12, top: height / 2 - 23 }]}
          onPress={() => {
            tap();
            goTo(index - 1);
          }}
          accessibilityRole="button"
          accessibilityLabel="Previous photo"
        >
          <Feather name="chevron-left" size={26} color="#fff" />
        </Pressable>
        <Pressable
          style={[styles.navBtn, { right: 12, top: height / 2 - 23 }]}
          onPress={() => {
            tap();
            goTo(index + 1);
          }}
          accessibilityRole="button"
          accessibilityLabel="Next photo"
        >
          <Feather name="chevron-right" size={26} color="#fff" />
        </Pressable>

        <LinearGradient
          colors={['rgba(13,0,24,0)', 'rgba(13,0,24,0.9)', '#0D0018']}
          style={[styles.viewerBottom, { paddingBottom: insets.bottom + 16 }]}
          pointerEvents="box-none"
        >
          <Animated.View
            style={{
              opacity: captionAnim,
              transform: [{ translateY: captionAnim.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
            }}
          >
            <View style={styles.viewerTitleRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.viewerTag}>{current.tag.toUpperCase()}</Text>
                <Text style={styles.viewerTitle}>{current.title}</Text>
              </View>
              <Pressable
                onPress={() => toggleLove(current.id)}
                style={[styles.loveBtn, loved[current.id] && styles.loveBtnActive]}
                accessibilityRole="button"
                accessibilityLabel={loved[current.id] ? 'Unlove this photo' : 'Love this photo'}
              >
                <FontAwesome name={loved[current.id] ? 'heart' : 'heart-o'} size={20} color={loved[current.id] ? '#fff' : PALETTE.pink} />
              </Pressable>
            </View>
            <Text style={styles.viewerNote}>{current.note}</Text>
            <Text style={styles.viewerHint}>Double-tap the photo to send it a heart</Text>
          </Animated.View>

          <ScrollView
            ref={thumbsRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.thumbStrip}
          >
            {galleryItems.map((item, i) => (
              <Pressable
                key={item.id}
                onPress={() => {
                  tap();
                  goTo(i);
                }}
                accessibilityRole="imagebutton"
                accessibilityLabel={`Show ${item.title}`}
                style={[styles.thumb, i === index && styles.thumbActive]}
              >
                <Image source={item.source} style={styles.thumbImg} resizeMode="cover" />
              </Pressable>
            ))}
          </ScrollView>
        </LinearGradient>
      </View>
    </Modal>
  );
}

export default function GalleryScreen() {
  const insets = useSafeAreaInsets();
  const [viewer, setViewer] = useState<{ index: number; autoplay: boolean } | null>(null);

  const open = (index: number, autoplay = false) => setViewer({ index, autoplay });

  return (
    <View style={styles.root}>
      <FloatingHearts count={8} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: Platform.OS === 'web' ? 67 + insets.top : insets.top + 10,
          paddingBottom: insets.bottom + 110 + (Platform.OS === 'web' ? 34 : 0),
          alignItems: 'center',
        }}
      >
        <View style={styles.header}>
          <Text style={styles.eyebrow}>OUR LITTLE MUSEUM OF LOVE</Text>
          <Text style={styles.headerTitle}>Our Gallery</Text>
          <Text style={styles.headerSub}>Every picture of you is my favourite picture.</Text>
          <View style={styles.statsRow}>
            <View style={styles.statPill}>
              <Feather name="camera" size={12} color={PALETTE.gold} />
              <Text style={styles.statText}>{`${galleryItems.length} moments`}</Text>
            </View>
            <View style={styles.statPill}>
              <FontAwesome name="heart" size={11} color={PALETTE.pink} />
              <Text style={styles.statText}>Infinite love</Text>
            </View>
          </View>
        </View>

        <View style={{ alignSelf: 'stretch' }}>
          <FeaturedCarousel onOpen={(i) => open(i)} />
        </View>

        <View style={styles.actions}>
          <Pressable
            onPress={() => {
              tap();
              open(0, true);
            }}
            style={({ pressed }) => [styles.actionPrimary, pressed && { transform: [{ scale: 0.97 }] }]}
            accessibilityRole="button"
          >
            <LinearGradient colors={['#FF3FA4', '#C2185B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.actionInner}>
              <Feather name="play" size={16} color="#fff" />
              <Text style={styles.actionText}>Play slideshow</Text>
            </LinearGradient>
          </Pressable>
          <Pressable
            onPress={() => {
              tap();
              open(Math.floor(Math.random() * galleryItems.length));
            }}
            style={({ pressed }) => [styles.actionSecondary, pressed && { transform: [{ scale: 0.97 }] }]}
            accessibilityRole="button"
          >
            <Feather name="shuffle" size={16} color={PALETTE.gold} />
            <Text style={[styles.actionText, { color: PALETTE.gold }]}>Surprise me</Text>
          </Pressable>
        </View>

        <View style={styles.sectionHead}>
          <View style={styles.sectionLine} />
          <Text style={styles.sectionTitle}>Memory Wall</Text>
          <View style={styles.sectionLine} />
        </View>

        <MemoryWall onOpen={(i) => open(i)} />

        <LinearGradient
          colors={['rgba(255,20,147,0.16)', 'rgba(255,215,0,0.06)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.quoteCard}
        >
          <FontAwesome name="quote-left" size={18} color={PALETTE.gold} />
          <Text style={styles.quoteText}>
            If I could frame every moment with you, I would need a gallery as big as the sky. Until then, this little
            wall will have to hold my whole heart.
          </Text>
          <Text style={styles.quoteBy}>Forever yours, Anup</Text>
        </LinearGradient>
      </ScrollView>

      {viewer && <PhotoViewer startIndex={viewer.index} autoplay={viewer.autoplay} onClose={() => setViewer(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: PALETTE.bg,
  },
  header: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 20,
  },
  eyebrow: {
    color: PALETTE.softPink,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 2.4,
    marginBottom: 6,
  },
  headerTitle: {
    color: PALETTE.gold,
    fontSize: 34,
    fontWeight: '900',
    fontFamily: SERIF,
    letterSpacing: 1,
    textShadowColor: 'rgba(255,20,147,0.6)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 16,
  },
  headerSub: {
    color: PALETTE.muted,
    fontSize: 14,
    marginTop: 6,
    fontStyle: 'italic',
    textAlign: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  statPill: {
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
  featuredCard: {
    borderRadius: 26,
    overflow: 'hidden',
    backgroundColor: '#1A002A',
    borderWidth: 1,
    borderColor: 'rgba(255,105,180,0.35)',
  },
  featuredBadge: {
    position: 'absolute',
    top: 14,
    left: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: 'rgba(255,246,250,0.92)',
  },
  featuredBadgeText: {
    color: '#7A0040',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  featuredCopy: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 22,
  },
  featuredIndex: {
    color: PALETTE.gold,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 4,
  },
  featuredTitle: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '900',
    fontFamily: SERIF,
  },
  featuredNote: {
    color: '#FFE0EE',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    marginTop: 14,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,179,217,0.35)',
  },
  dotActive: {
    width: 22,
    backgroundColor: PALETTE.pink,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 20,
    paddingHorizontal: 20,
  },
  actionPrimary: {
    borderRadius: 24,
    overflow: 'hidden',
  },
  actionInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 22,
    paddingVertical: 13,
  },
  actionSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,215,0,0.45)',
    backgroundColor: 'rgba(255,215,0,0.06)',
  },
  actionText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 32,
    marginBottom: 18,
    paddingHorizontal: 20,
    alignSelf: 'stretch',
  },
  sectionLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(255,20,147,0.3)',
  },
  sectionTitle: {
    color: PALETTE.gold,
    fontSize: 18,
    fontWeight: '800',
    fontFamily: SERIF,
    letterSpacing: 0.5,
  },
  wall: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  wallColumn: {
    gap: 22,
  },
  polaroid: {
    backgroundColor: PALETTE.cream,
    padding: 8,
    paddingBottom: 0,
    borderRadius: 6,
    shadowColor: PALETTE.pink,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 14,
    elevation: 8,
  },
  tape: {
    position: 'absolute',
    top: -10,
    alignSelf: 'center',
    width: 54,
    height: 20,
    backgroundColor: 'rgba(255,179,217,0.75)',
    zIndex: 2,
  },
  polaroidCaption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 2,
  },
  polaroidTitle: {
    flex: 1,
    color: '#5A1038',
    fontSize: 13,
    fontWeight: '700',
    fontStyle: 'italic',
    fontFamily: SERIF,
  },
  quoteCard: {
    marginTop: 36,
    marginHorizontal: 20,
    padding: 22,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,215,0,0.25)',
    maxWidth: 680,
    alignSelf: 'stretch',
  },
  quoteText: {
    color: '#FFE8F0',
    fontSize: 16,
    lineHeight: 25,
    fontFamily: SERIF,
    fontStyle: 'italic',
    marginTop: 10,
  },
  quoteBy: {
    color: PALETTE.pink,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'right',
    marginTop: 12,
  },
  viewerBg: {
    flex: 1,
    backgroundColor: '#000',
  },
  viewerTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  roundBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerCounter: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  progressTrack: {
    position: 'absolute',
    left: 20,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    overflow: 'hidden',
  },
  progressFill: {
    height: 3,
    backgroundColor: PALETTE.pink,
  },
  navBtn: {
    position: 'absolute',
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heartBurst: {
    position: 'absolute',
    top: '38%',
    alignSelf: 'center',
  },
  viewerBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 50,
    paddingHorizontal: 20,
  },
  viewerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  viewerTag: {
    color: PALETTE.gold,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 2,
  },
  viewerTitle: {
    color: '#fff',
    fontSize: 22,
    fontWeight: '900',
    fontFamily: SERIF,
  },
  loveBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1.5,
    borderColor: PALETTE.pink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loveBtnActive: {
    backgroundColor: PALETTE.pink,
  },
  viewerNote: {
    color: '#FFE0EE',
    fontSize: 15,
    lineHeight: 22,
    marginTop: 8,
  },
  viewerHint: {
    color: PALETTE.muted,
    fontSize: 11,
    marginTop: 6,
  },
  thumbStrip: {
    gap: 8,
    paddingVertical: 14,
  },
  thumb: {
    width: 54,
    height: 54,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    opacity: 0.55,
  },
  thumbActive: {
    borderColor: PALETTE.pink,
    opacity: 1,
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
});
