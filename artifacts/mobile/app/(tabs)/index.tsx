import TabScene, { useScreenFocused } from '@/components/TabScene';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  Animated,
  Dimensions,
  Platform,
  Pressable,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import GlassGradient from '@/components/GlassGradient';
import { useRouter } from 'expo-router';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import AppIcon from '@/components/AppIcon';
import CakeAnimation from '@/components/CakeAnimation';
import FloatingHearts from '@/components/FloatingHearts';
import MusicPlayer from '@/components/MusicPlayer';
import SectionSoundtrackBar from '@/components/audio/SectionSoundtrackBar';
import { DailyChallengeCard } from '@/components/games/DailyChallengeCard';
import { SanctuaryTrustAndVaultModal } from '@/components/messenger/SanctuaryTrustAndVaultModal';
import { CoupleAvatarSeal } from '@/components/privacy/CoupleAvatarSeal';
import AppDisguiseModal, { DisguiseIconPreview } from '@/components/AppDisguiseModal';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import {
  AppDisguise,
  getAppDisguisePreset,
  type AppDisguiseId,
} from '@/modules/app-disguise';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { usePrivateSpace } from '@/context/PrivateSpaceContext';
import { usePrivateAccess, usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';

const { width } = Dimensions.get('window');

const bannerImage = require('../../assets/images/banner.png');

function getDayOfYear(date: Date) {
  const start = new Date(date.getFullYear(), 0, 0);
  const diff = date.getTime() - start.getTime();
  return Math.floor(diff / (1000 * 60 * 60 * 24));
}

function HomeScreenContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { height: screenHeight } = useWindowDimensions();
  const scrollY = useRef(new Animated.Value(0)).current;
  const isFocused = useScreenFocused();
  const { appForeground, effectMultiplier } = useAdaptivePerformance();
  const { activateHiddenAccess, unlocked, isPrimaryDevice, openDeviceManagement } = usePrivateAccess();
  const { loveLetters, shayariList, homeMessage } = usePrivateContent();
  const {
    chatMessages,
    unreadChatCount,
    connectionLabel,
    privacyHideHomePreview,
    diaryEntries,
  } = usePrivateSpace();
  const { setActiveSection, setFinalePlayerVisible } = useMusicPlayer();
  const theme = useSanctuaryTheme();

  const latestVisibleChat = useMemo(() => {
    for (let i = chatMessages.length - 1; i >= 0; i -= 1) {
      if (!chatMessages[i].deletedAt && chatMessages[i].messageKind !== 'system') {
        return chatMessages[i];
      }
    }
    return null;
  }, [chatMessages]);
  const [cakeReady, setCakeReady] = useState(false);
  const [cakeTop, setCakeTop] = useState<number | null>(null);
  const [cakePhase, setCakePhase] = useState<'idle' | 'wishing' | 'cutting' | 'done'>('idle');
  const [endingLayout, setEndingLayout] = useState<{ y: number; height: number } | null>(null);
  const [cakeSectionLayout, setCakeSectionLayout] = useState<{ y: number; height: number } | null>(null);
  const currentScrollYRef = useRef(0);
  const [activeDisguiseId, setActiveDisguiseId] = useState<AppDisguiseId>('default');
  const [disguiseModalVisible, setDisguiseModalVisible] = useState(false);
  const [personalizationOpen, setPersonalizationOpen] = useState(false);
  const hiddenTap = useRef({ count: 0, lastAt: 0 });
  const activeDisguisePreset = getAppDisguisePreset(activeDisguiseId);
  const todayLetter = loveLetters.length
    ? loveLetters[(getDayOfYear(new Date()) - 1) % loveLetters.length]
    : null;

  useEffect(() => {
    if (isFocused) {
      setActiveSection('home');
    }
  }, [isFocused, setActiveSection]);

  useEffect(() => {
    if (!unlocked || !isFocused) return;
    let cancelled = false;
    const refreshDisguise = () => {
      void AppDisguise.getState().then((state) => {
        if (!cancelled) {
          setActiveDisguiseId(state.activeId);
        }
      });
    };
    refreshDisguise();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshDisguise();
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [isFocused, unlocked]);

  useEffect(() => {
    if (!isFocused) {
      hiddenTap.current = { count: 0, lastAt: 0 };
    }
  }, [isFocused]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') hiddenTap.current = { count: 0, lastAt: 0 };
    });
    return () => subscription.remove();
  }, []);

  const handleHiddenAccessTap = useCallback(() => {
    const now = Date.now();
    const previous = hiddenTap.current;
    const count = now - previous.lastAt > 1800 ? 1 : previous.count + 1;
    hiddenTap.current = { count, lastAt: now };
    if (count < 7) return;
    hiddenTap.current = { count: 0, lastAt: 0 };
    void activateHiddenAccess();
  }, [activateHiddenAccess]);

  const updateFinaleVisibility = useCallback(
    (scrollYOffset: number) => {
      if (!isFocused) {
        setFinalePlayerVisible(false);
        return;
      }
      const targetBox =
        cakePhase === 'done' && cakeSectionLayout
          ? {
              y: cakeSectionLayout.y + Math.max(0, cakeSectionLayout.height - 230),
              height: 220,
            }
          : endingLayout;
      if (!targetBox) {
        setFinalePlayerVisible(false);
        return;
      }
      const viewTop = scrollYOffset;
      const viewBottom = scrollYOffset + screenHeight - 90;
      const boxTop = targetBox.y + 30;
      const boxBottom = targetBox.y + Math.max(80, targetBox.height);
      const isVisible = boxBottom > viewTop && boxTop < viewBottom;
      setFinalePlayerVisible(isVisible);
    },
    [cakePhase, cakeSectionLayout, endingLayout, isFocused, screenHeight, setFinalePlayerVisible],
  );

  useEffect(() => {
    updateFinaleVisibility(currentScrollYRef.current);
  }, [updateFinaleVisibility]);

  useEffect(() => {
    if (!isFocused) {
      setFinalePlayerVisible(false);
    }
  }, [isFocused, setFinalePlayerVisible]);

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = event.nativeEvent.contentOffset.y;
    currentScrollYRef.current = y;
    updateFinaleVisibility(y);
    if (cakeReady || cakeTop === null) return;
    if (y + screenHeight * 1.2 >= cakeTop) {
      setCakeReady(true);
    }
  }, [cakeReady, cakeTop, screenHeight, updateFinaleVisibility]);

  useEffect(() => {
    if (cakeReady || cakeTop === null) return;
    if (cakeTop <= screenHeight * 1.5) {
      setCakeReady(true);
    }
  }, [cakeReady, cakeTop, screenHeight]);

  const scrollHandler = useMemo(
    () => Animated.event(
      [{ nativeEvent: { contentOffset: { y: scrollY } } }],
      { useNativeDriver: Platform.OS !== 'web', listener: handleScroll },
    ),
    [handleScroll, scrollY],
  );

  const openLetter = (letterId: number, isSurprise = false) => {
    router.navigate({
      pathname: '/(tabs)/letters',
      params: { letterId: String(letterId), surprise: isSurprise ? '1' : '0' },
    });
  };

  const headerOpacity = scrollY.interpolate({
    inputRange: [0, 100],
    outputRange: [1, 0.8],
    extrapolate: 'clamp',
  });

  return (
    <View style={styles.root}>
      <StatusBar
        barStyle={theme.isDark ? 'light-content' : 'dark-content'}
      />
      <FloatingHearts count={Math.max(2, Math.round(4 * effectMultiplier))} active={isFocused && appForeground} />
      {insets.top > 0 && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: insets.top,
            backgroundColor: theme.isLight ? 'rgba(252, 231, 243, 0.90)' : 'rgba(13, 0, 24, 0.88)',
            zIndex: 25,
          }}
        />
      )}

      <Animated.ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top, 10) + (Platform.OS === 'web' ? 67 : 0),
            paddingBottom: insets.bottom + 100 + (Platform.OS === 'web' ? 34 : 0),
          },
        ]}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
        onScroll={scrollHandler}
        scrollEventThrottle={Platform.OS === 'android' ? 32 : 16}
      >
        {/* Hero Banner */}
        <Animated.View style={styles.heroSection}>
          <ExpoImage
            source={bannerImage}
            style={styles.bannerImage}
            contentFit="cover"
            allowDownscaling
            decodeFormat={Platform.OS === 'android' ? 'rgb' : 'argb'}
            priority="high"
            accessible={false}
          />
          <LinearGradient
            colors={
              theme.isLight
                ? ['transparent', 'rgba(252, 231, 243, 0.78)', theme.bgPage]
                : ['transparent', 'rgba(13,0,24,0.85)', '#0D0018']
            }
            style={styles.bannerGradient}
          />
          <Animated.View style={[styles.heroTextContainer, { opacity: headerOpacity }]}>
            <View style={styles.heroSmallRow}>
              <AppIcon name="gift" size={14} color={theme.isLight ? theme.accentSecondary : '#FFB3D9'} />
              <Text style={[styles.heroSmall, { color: theme.isLight ? theme.textSecondary : '#FFB3D9' }]}>
                A Special Gift for
              </Text>
            </View>
            <Pressable onPress={handleHiddenAccessTap} accessibilityRole="button" accessibilityLabel="Arya">
              <Text style={[styles.heroName, theme.isLight && { color: theme.accentSecondary, textShadowColor: 'rgba(255,255,255,0.9)', textShadowRadius: 8 }]}>
                Arya
              </Text>
            </Pressable>
            <View style={styles.heroWishRow}>
              <Text style={[styles.heroWish, { color: theme.isLight ? theme.textPrimary : '#FFE8F0' }]}>
                Happy Birthday, My Love
              </Text>
              <AppIcon name="heart" size={15} color={theme.accentPrimary} />
            </View>
          </Animated.View>
        </Animated.View>

        {/* Music Player */}
        <View style={styles.section}>
          <MusicPlayer active={isFocused} />
        </View>

        {/* Birthday Message */}
        {unlocked && (
          <LinearGradient
            colors={theme.surfaceCardGradient}
            style={[styles.messageCard, { borderColor: theme.borderSubtle }]}
          >
            <View style={styles.messageTitleRow}>
              <CoupleAvatarSeal size={24} accentHex={theme.accentPrimary} animate={false} showRing={false} />
              <Text style={[styles.messageTitle, { color: theme.textPrimary }]}>{homeMessage.title}</Text>
            </View>
            <Text style={[styles.messageBody, { color: theme.textSecondary }]}>{homeMessage.body}</Text>
            <View style={styles.messageSignatureRow}>
              <Text style={[styles.messageSignature, { color: theme.accentPrimary }]}>{homeMessage.signature}</Text>
              <AppIcon name="heart" size={14} color={theme.accentPrimary} />
            </View>
          </LinearGradient>
        )}

        {unlocked && todayLetter && (
          <>
            {/* Surprise Letter */}
            <TouchableOpacity
              activeOpacity={0.88}
              style={styles.surpriseCard}
              onPress={() => openLetter(Math.floor(Math.random() * loveLetters.length) + 1, true)}
            >
              <LinearGradient
                colors={theme.accentGradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.surpriseCardInner}
              >
                <View style={styles.surpriseCopy}>
                  <Text style={[styles.surpriseEyebrow, { color: theme.textOnAccent, opacity: 0.86 }]}>
                    A LITTLE SURPRISE FOR YOU
                  </Text>
                  <Text style={[styles.surpriseTitle, { color: theme.textOnAccent }]}>
                    Open a Surprise Letter
                  </Text>
                  <Text style={[styles.surpriseSubtitle, { color: theme.textOnAccent, opacity: 0.92 }]}>
                    Let the next love note find you.
                  </Text>
                </View>
                <View style={styles.surpriseIcon}>
                  <AppIcon name="mail" size={28} color={theme.textOnAccent} />
                  <View pointerEvents="none" style={styles.sparkleIcon}>
                    <AppIcon name="star" size={14} color="#FFD700" />
                  </View>
                </View>
              </LinearGradient>
            </TouchableOpacity>

            {/* Today's Letter */}
            <TouchableOpacity
              activeOpacity={0.88}
              style={[
                styles.todayCard,
                {
                  backgroundColor: theme.surfaceCard,
                  borderColor: theme.borderSubtle,
                },
              ]}
              onPress={() => openLetter(todayLetter.id)}
            >
              <View style={styles.todayTopRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={[styles.todayEyebrow, { color: theme.accentPrimary }]}>TODAY&apos;S LETTER</Text>
                  <Text style={[styles.todayTitle, { color: theme.textPrimary }]}>{todayLetter.title}</Text>
                </View>
                <View style={[styles.todayNumber, { backgroundColor: theme.badgeBg, borderColor: theme.badgeBorder }]}>
                  <Text style={[styles.todayNumberText, { color: theme.badgeText }]}>#{todayLetter.id}</Text>
                </View>
              </View>
              <Text style={[styles.todayPreview, { color: theme.textSecondary }]} numberOfLines={2}>
                {todayLetter.content.split('\n')[2] || todayLetter.content.slice(0, 90)}
              </Text>
              <View style={styles.todayFooter}>
                <Text style={[styles.progressText, { color: theme.textMuted }]}>
                  {loveLetters.length} letters waiting for you.
                </Text>
                <View style={styles.todayArrow}>
                  <Text style={[styles.readTodayText, { color: theme.accentPrimary }]}>Read it</Text>
                  <AppIcon name="arrow-right" size={16} color={theme.accentPrimary} />
                </View>
              </View>
            </TouchableOpacity>
          </>
        )}

        {/* Quick access tiles */}
        <View style={styles.quickGrid}>
          <TouchableOpacity
            activeOpacity={0.84}
            style={[styles.quickTile, { borderColor: theme.borderSubtle }]}
            onPress={() => router.navigate('/(tabs)/letters')}
            accessibilityRole="button"
            accessibilityLabel="Open Love Letters"
          >
            <LinearGradient colors={theme.surfaceCardGradient} style={styles.quickTileInner}>
              <View style={[styles.quickIconWrap, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
                <AppIcon name="mail" size={18} color={theme.accentPrimary} />
              </View>
              <Text style={[styles.quickTitle, { color: theme.textPrimary }]}>Love Letters</Text>
              <Text style={[styles.quickSub, { color: theme.textSecondary }]}>
                {unlocked ? `${loveLetters.length} waiting for you` : 'Your private notes'}
              </Text>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.84}
            style={[styles.quickTile, { borderColor: theme.borderSubtle }]}
            onPress={() => router.navigate('/(tabs)/shayari')}
            accessibilityRole="button"
            accessibilityLabel="Open Shayari"
          >
            <LinearGradient colors={theme.surfaceCardGradient} style={styles.quickTileInner}>
              <View style={[styles.quickIconWrap, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
                <AppIcon name="book-open" size={18} color={theme.goldAccent} />
              </View>
              <Text style={[styles.quickTitle, { color: theme.textPrimary }]}>Shayari</Text>
              <Text style={[styles.quickSub, { color: theme.textSecondary }]}>
                {unlocked ? `${shayariList.length} verses` : 'Poems for you'}
              </Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          activeOpacity={0.84}
          style={[styles.quickWideTile, { borderColor: theme.borderSubtle }]}
          onPress={() => router.navigate('/(tabs)/gallery')}
          accessibilityRole="button"
          accessibilityLabel="Open our gallery"
        >
          <LinearGradient colors={theme.surfaceCardGradient} style={styles.quickWideInner}>
            <View style={[styles.quickIconWrap, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
              <AppIcon name="image" size={18} color={theme.accentPrimary} />
            </View>
            <View style={styles.quickWideTextCol}>
              <Text style={[styles.quickTitle, { color: theme.textPrimary }]}>Our Beautiful Gallery</Text>
              <Text style={[styles.quickSub, { color: theme.textSecondary }]}>Photos, slideshow, and little memories</Text>
            </View>
            <AppIcon name="chevron-right" size={18} color={theme.accentPrimary} />
          </LinearGradient>
        </TouchableOpacity>

        {/* Secondary Luxury Quick Grid: Game Lounge + Melody */}
        <View style={[styles.quickGrid, { marginTop: 12 }]}>
          <TouchableOpacity
            activeOpacity={0.84}
            style={[styles.quickTile, { borderColor: theme.borderSubtle }]}
            onPress={() => router.push('/games' as never)}
            accessibilityRole="button"
            accessibilityLabel="Open Game Lounge"
          >
            <LinearGradient colors={theme.surfaceCardGradient} style={styles.quickTileInner}>
              <View style={[styles.quickIconWrap, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
                <AppIcon name="grid" size={18} color={theme.goldAccent} />
              </View>
              <Text style={[styles.quickTitle, { color: theme.textPrimary }]}>Game Lounge</Text>
              <Text style={[styles.quickSub, { color: theme.textSecondary }]}>Carrom, Ludo &amp; 6 more</Text>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.84}
            style={[styles.quickTile, { borderColor: theme.borderSubtle }]}
            onPress={() => router.navigate('/(tabs)/melody')}
            accessibilityRole="button"
            accessibilityLabel="Open Melody Soundtrack"
          >
            <LinearGradient colors={theme.surfaceCardGradient} style={styles.quickTileInner}>
              <View style={[styles.quickIconWrap, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
                <AppIcon name="music" size={18} color={theme.accentPrimary} />
              </View>
              <Text style={[styles.quickTitle, { color: theme.textPrimary }]}>Our Melody</Text>
              <Text style={[styles.quickSub, { color: theme.textSecondary }]}>Songs made for us</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>

        {/* Private Two-Person Universe Grid */}
        {unlocked && (
          <View style={{ marginHorizontal: 20, marginTop: 14, gap: 10 }}>
            <DailyChallengeCard compact />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {(
                [
                  { route: '/journey', title: 'Journey Timeline', sub: 'Shared chapters', icon: 'calendar' as const, color: theme.isLight ? '#B45309' : '#F5D28A' },
                  { route: '/surprises', title: 'Surprise Box', sub: 'Timed keepsakes', icon: 'gift' as const, color: theme.accentPrimary },
                  { route: '/mystery-envelope', title: 'Mystery Envelope', sub: 'Wax-sealed letters', icon: 'mail' as const, color: theme.isLight ? '#9D174D' : '#F472B6' },
                  { route: '/constellation', title: 'Our Constellation', sub: 'Night-sky memories', icon: 'moon' as const, color: theme.isLight ? '#6D28D9' : '#C084FC' },
                  { route: '/scrapbook', title: 'Our Scrapbook', sub: 'Curated photo pages', icon: 'image' as const, color: theme.isLight ? '#0369A1' : '#7DD3FC' },
                  { route: '/heartbeat', title: 'Heartbeat & Hugs', sub: 'Live pulse & hug', icon: 'heart' as const, color: '#FF4B9E' },
                  { route: '/date-night', title: 'Virtual Date Night', sub: 'Themes & music sync', icon: 'music' as const, color: theme.isLight ? '#B45309' : '#F5D28A' },
                  { route: '/shared-canvas', title: 'Shared Canvas', sub: 'Draw live together', icon: 'star' as const, color: theme.isLight ? '#7E22CE' : '#E879F9' },
                  { route: '/keepsakes', title: 'Voice & Video', sub: 'Encrypted keepsakes', icon: 'video' as const, color: theme.isLight ? '#047857' : '#34D399' },
                  { route: '/bucket-list', title: 'Bucket List', sub: 'Dreams together', icon: 'check-circle' as const, color: theme.isLight ? '#047857' : '#34D399' },
                  { route: '/tournaments', title: 'Tournaments', sub: '1v1 series & cups', icon: 'shield' as const, color: theme.isLight ? '#0369A1' : '#38BDF8' },
                  { route: '/achievements', title: 'Achievements', sub: 'Private badges', icon: 'star' as const, color: theme.isLight ? '#A16207' : '#FACC15' },
                  { route: '/player-profile', title: 'Player Profile', sub: 'Stats & frames', icon: 'users' as const, color: theme.isLight ? '#7E22CE' : '#C084FC' },
                  { route: '/cinema', title: 'Private Cinema', sub: 'Phone movies & watch sync', icon: 'video' as const, color: theme.isLight ? '#9D174D' : '#F472B6' },
                  { route: '/relationship-museum', title: 'Our Museum', sub: 'Letters, art & exhibits', icon: 'book-open' as const, color: theme.isLight ? '#B45309' : '#F5D28A' },
                  { route: '/message-bottle', title: 'Message Bottle', sub: 'Drift notes & voice', icon: 'mail' as const, color: theme.isLight ? '#0369A1' : '#7DD3FC' },
                  { route: '/time-capsule', title: 'Time Capsule', sub: 'Server-locked future', icon: 'clock' as const, color: theme.isLight ? '#6D28D9' : '#C084FC' },
                  { route: '/photo-studio', title: 'Photo Studio', sub: 'Filters & collages', icon: 'camera' as const, color: theme.isLight ? '#BE185D' : '#FF4B9E' },
                  { route: '/special-calendar', title: 'Special Dates', sub: 'Countdowns & repeats', icon: 'calendar' as const, color: theme.isLight ? '#B45309' : '#FACC15' },
                  { route: '/memory-map', title: 'Memory Map', sub: 'Pinned places & photos', icon: 'pin' as const, color: theme.isLight ? '#047857' : '#34D399' },
                  { route: '/mood-lights', title: 'Mood Lights', sub: 'Synced room glow', icon: 'moon' as const, color: theme.isLight ? '#7E22CE' : '#A855F7' },
                  { route: '/reading-activity', title: 'Reading Log', sub: 'Opened & read tracker', icon: 'book-open' as const, color: theme.isLight ? '#9D174D' : '#FB7185' },
                  { route: '/transfer-manager', title: 'Media Bridge', sub: 'LAN & P2P transfers', icon: 'upload' as const, color: theme.isLight ? '#0369A1' : '#38BDF8' },
                  { route: '/storage-dashboard', title: 'Storage Hub', sub: 'Folders & usage', icon: 'sliders' as const, color: theme.isLight ? '#6D28D9' : '#C084FC' },
                  { route: '/device-dashboard', title: 'Paired Devices', sub: 'Wi-Fi, P2P & security', icon: 'shield' as const, color: theme.isLight ? '#047857' : '#34D399' },
                ] as const
              ).map((tile) => (
                <TouchableOpacity
                  key={tile.route}
                  activeOpacity={0.85}
                  onPress={() => router.push(tile.route as never)}
                  style={{
                    width: '48.2%',
                    padding: 13,
                    borderRadius: 18,
                    backgroundColor: theme.surfaceCard,
                    borderWidth: 1,
                    borderColor: theme.borderSubtle,
                    gap: 4,
                  }}
                >
                  <AppIcon name={tile.icon} size={17} color={tile.color} />
                  <Text style={[styles.quickTitle, { color: theme.textPrimary }]} numberOfLines={1}>{tile.title}</Text>
                  <Text style={[styles.quickSub, { color: theme.textSecondary }]} numberOfLines={1}>{tile.sub}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {unlocked && (
          <TouchableOpacity
            activeOpacity={0.84}
            style={[styles.messengerHomeCard, { borderColor: theme.borderStrong }]}
            onPress={() => router.push('/messenger')}
            accessibilityRole="button"
            accessibilityLabel="Open end-to-end encrypted private messenger"
          >
            <GlassGradient
              colors={theme.surfaceCardGradient}
              style={styles.messengerHomeInner}
            >
              <View style={styles.messengerHomeTopRow}>
                <View style={[styles.messengerHomeBadge, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
                  <AppIcon name="lock" size={11} color={theme.accentPrimary} />
                  <Text style={[styles.messengerHomeBadgeText, { color: theme.accentChipText }]}>
                    E2E ENCRYPTED · {connectionLabel.toUpperCase()}
                  </Text>
                </View>
                {unreadChatCount > 0 && (
                  <View style={[styles.messengerUnreadPill, { backgroundColor: theme.accentGradient[0] }]}>
                    <Text style={[styles.messengerUnreadText, { color: theme.textOnAccent }]}>{unreadChatCount} new</Text>
                  </View>
                )}
              </View>

              <View style={styles.messengerHomeBodyRow}>
                <View style={[styles.messengerHomeIconWrap, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
                  <AppIcon name="message-circle" size={20} color={theme.accentPrimary} />
                </View>
                <View style={styles.messengerHomeTextCol}>
                  <Text style={[styles.messengerHomeTitle, { color: theme.textPrimary }]}>Private Messages</Text>
                  <Text numberOfLines={1} style={[styles.messengerHomeSub, { color: theme.textSecondary }]}>
                    {privacyHideHomePreview
                      ? 'Message preview hidden for privacy · Tap to read'
                      : latestVisibleChat
                        ? latestVisibleChat.text
                        : `Encrypted chat & ${diaryEntries.length} shared diary ${diaryEntries.length === 1 ? 'page' : 'pages'}`}
                  </Text>
                </View>
                <AppIcon name="chevron-right" size={18} color={theme.accentPrimary} />
              </View>
            </GlassGradient>
          </TouchableOpacity>
        )}

        {/* Divider */}
        <View style={styles.divider}>
          <View style={[styles.dividerLine, { backgroundColor: theme.divider }]} />
          <View style={[styles.dividerIcon, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
            <AppIcon name="gift" size={17} color={theme.goldAccent} />
          </View>
          <View style={[styles.dividerLine, { backgroundColor: theme.divider }]} />
        </View>

        {/* Cake Section */}
        <View
          style={styles.section}
          onLayout={(event) => {
            const { y, height } = event.nativeEvent.layout;
            setCakeTop(y);
            setCakeSectionLayout({ y, height });
          }}
        >
          <View style={styles.cakeTitleRow}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Cut the Birthday Cake</Text>
          </View>
          <Text style={[styles.sectionSubtitle, { color: theme.textMuted }]}>Tap below to celebrate your special day</Text>
          {cakeReady && <CakeAnimation active={isFocused} onPhaseChange={setCakePhase} />}
        </View>

        {/* Special Birthday Ending Soundtrack (hidden when CakeAnimation Finale is active to avoid duplicate players) */}
        {cakePhase !== 'done' && (
          <View
            style={styles.endingSection}
            onLayout={(event) => {
              const { y, height } = event.nativeEvent.layout;
              setEndingLayout({ y, height });
            }}
          >
            <Text style={[styles.endingTitle, { color: theme.textPrimary }]} numberOfLines={2}>
              Birthday Finale
            </Text>
            <Text style={[styles.endingSubtitle, { color: theme.textMuted }]}>
              &quot;Our love, our memories, our forever.&quot; Tap play for your finale song
            </Text>
            <SectionSoundtrackBar
              section="ending"
              variant="ending"
              subtitleOverride="For the final wish of your special day"
            />
          </View>
        )}

        {unlocked && (
          <TouchableOpacity
            activeOpacity={0.82}
            style={[styles.manageDevicesCard, { borderColor: theme.borderSubtle }]}
            onPress={() => setDisguiseModalVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="Change app logo and name"
          >
            <GlassGradient
              colors={theme.surfaceCardGradient}
              style={styles.manageDevicesInner}
            >
              <DisguiseIconPreview presetId={activeDisguiseId} size={36} />
              <View style={styles.manageDevicesTextWrap}>
                <Text style={[styles.manageDevicesTitle, { color: theme.textPrimary }]}>App Logo & Name</Text>
                <Text style={[styles.manageDevicesSub, { color: theme.textSecondary }]}>
                  {activeDisguiseId === 'default'
                    ? 'Disguise icon & name so others cannot recognize this app'
                    : `Disguised as "${activeDisguisePreset.appName}" · Tap to switch`}
                </Text>
              </View>
              <View style={[styles.disguisePill, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
                <Text style={[styles.disguisePillText, { color: theme.accentChipText }]}>
                  {activeDisguiseId === 'default' ? 'Original' : activeDisguisePreset.appName}
                </Text>
              </View>
              <AppIcon name="chevron-right" size={17} color={theme.accentPrimary} />
            </GlassGradient>
          </TouchableOpacity>
        )}

        {isPrimaryDevice && (
          <TouchableOpacity
            activeOpacity={0.82}
            style={[styles.manageDevicesCard, styles.manageDevicesCardSpaced, { borderColor: theme.borderSubtle }]}
            onPress={() => void openDeviceManagement()}
            accessibilityRole="button"
            accessibilityLabel="Manage shared devices"
          >
            <GlassGradient colors={theme.surfaceCardGradient} style={styles.manageDevicesInner}>
              <View style={[styles.manageDevicesIcon, { backgroundColor: theme.accentSoftBg }]}>
                <AppIcon name="users" size={17} color={theme.accentPrimary} />
              </View>
              <View style={styles.manageDevicesTextWrap}>
                <Text style={[styles.manageDevicesTitle, { color: theme.textPrimary }]}>Manage Shared Devices</Text>
                <Text style={[styles.manageDevicesSub, { color: theme.textSecondary }]}>
                  Share invites, approve phones, or revoke access
                </Text>
              </View>
              <AppIcon name="chevron-right" size={17} color={theme.accentPrimary} />
            </GlassGradient>
          </TouchableOpacity>
        )}

        {unlocked && (
          <TouchableOpacity
            activeOpacity={0.82}
            style={[styles.manageDevicesCard, styles.manageDevicesCardSpaced, { borderColor: theme.borderSubtle }]}
            onPress={() => setPersonalizationOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Open Personalization Studio"
          >
            <GlassGradient colors={theme.surfaceCardGradient} style={styles.manageDevicesInner}>
              <View style={[styles.manageDevicesIcon, { backgroundColor: theme.accentSoftBg }]}>
                <AppIcon name="sliders" size={17} color={theme.accentPrimary} />
              </View>
              <View style={styles.manageDevicesTextWrap}>
                <Text style={[styles.manageDevicesTitle, { color: theme.textPrimary }]}>Personalization Studio</Text>
                <Text style={[styles.manageDevicesSub, { color: theme.textSecondary }]}>
                  Avatar seal, accent colour, backdrop, sound effects & motion
                </Text>
              </View>
              <AppIcon name="chevron-right" size={17} color={theme.accentPrimary} />
            </GlassGradient>
          </TouchableOpacity>
        )}

        <AppDisguiseModal
          visible={disguiseModalVisible}
          activeId={activeDisguiseId}
          onClose={() => setDisguiseModalVisible(false)}
          onApplied={(nextId) => setActiveDisguiseId(nextId)}
        />

        <SanctuaryTrustAndVaultModal
          visible={personalizationOpen}
          initialTab="studio"
          onClose={() => setPersonalizationOpen(false)}
        />

      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 0,
  },
  heroSection: {
    width: '100%',
    height: 280,
    position: 'relative',
    marginBottom: 0,
  },
  bannerImage: {
    width: '100%',
    height: 280,
    position: 'absolute',
  },
  bannerGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 200,
  },
  heroTextContainer: {
    position: 'absolute',
    bottom: 18,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  heroSmallRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 2,
  },
  heroSmall: {
    color: '#FFB3D9',
    fontSize: 14,
    letterSpacing: 1,
  },
  heroName: {
    color: '#FFD700',
    fontSize: 46,
    fontWeight: '900',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    letterSpacing: 4,
    textShadowColor: 'rgba(255,20,147,0.8)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 20,
  },
  heroWishRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  heroWish: {
    color: '#FFE8F0',
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  section: {
    paddingHorizontal: 20,
    marginTop: 20,
  },
  cakeTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 4,
  },
  sectionTitle: {
    color: '#FFF8FB',
    fontSize: 22,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    textAlign: 'center',
  },
  sectionSubtitle: {
    color: 'rgba(255, 236, 246, 0.68)',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 16,
  },
  endingSection: {
    marginHorizontal: 20,
    marginTop: 22,
  },
  endingTitle: {
    color: '#FFF8FB',
    fontSize: 20,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  endingSubtitle: {
    color: 'rgba(255, 236, 246, 0.68)',
    fontSize: 12.5,
    fontStyle: 'italic',
    textAlign: 'center',
    marginTop: 4,
  },
  messageCard: {
    marginHorizontal: 20,
    marginTop: 22,
    padding: 20,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 214, 236, 0.18)',
  },
  messageTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginBottom: 10,
  },
  messageTitle: {
    color: '#FFE9F3',
    fontSize: 18,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    textAlign: 'center',
  },
  messageBody: {
    color: '#FFE4F0',
    fontSize: 14,
    lineHeight: 23,
    marginBottom: 8,
  },
  messageSignatureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
    marginTop: 4,
  },
  messageSignature: {
    color: '#FF8AB8',
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'right',
  },
  surpriseCard: {
    marginHorizontal: 20,
    marginTop: 16,
    borderRadius: 24,
    overflow: 'hidden',
    shadowColor: '#FF1493',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 0,
  },
  surpriseCardInner: {
    minHeight: 112,
    paddingHorizontal: 18,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
  },
  surpriseCopy: {
    flex: 1,
  },
  surpriseEyebrow: {
    color: '#FFD7EA',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.6,
    marginBottom: 5,
  },
  surpriseTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  surpriseSubtitle: {
    color: '#FFE8F4',
    fontSize: 12,
    marginTop: 5,
  },
  surpriseIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  sparkleIcon: {
    position: 'absolute',
    top: 8,
    right: 7,
  },
  todayCard: {
    marginHorizontal: 20,
    marginTop: 12,
    padding: 18,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255, 214, 236, 0.18)',
  },
  todayTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  todayEyebrow: {
    color: '#FFB8D3',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.6,
    marginBottom: 5,
  },
  todayTitle: {
    color: '#FFF8FB',
    fontSize: 19,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    maxWidth: width - 120,
  },
  todayNumber: {
    minWidth: 44,
    height: 30,
    paddingHorizontal: 8,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 130, 190, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 190, 224, 0.30)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayNumberText: {
    color: '#FFD0E6',
    fontSize: 11,
    fontWeight: '800',
  },
  todayPreview: {
    color: '#E3C3D6',
    fontSize: 13,
    lineHeight: 20,
    marginTop: 12,
  },
  todayFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
  },
  progressText: {
    color: '#FFB3D9',
    fontSize: 11,
    fontWeight: '600',
  },
  todayArrow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  readTodayText: {
    color: '#FF69B4',
    fontSize: 12,
    fontWeight: '800',
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 20,
    marginTop: 24,
    marginBottom: 4,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(255,20,147,0.25)',
  },
  dividerIcon: {
    width: 34,
    height: 34,
    marginHorizontal: 10,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,215,0,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,215,0,0.24)',
  },
  quickGrid: {
    flexDirection: 'row',
    gap: 12,
    marginHorizontal: 20,
    marginTop: 22,
  },
  quickTile: {
    flex: 1,
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.20)',
  },
  quickTileInner: {
    padding: 14,
    gap: 4,
    minHeight: 116,
    justifyContent: 'center',
  },
  quickWideTile: {
    marginHorizontal: 20,
    marginTop: 12,
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.20)',
  },
  quickWideInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
  },
  quickWideTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  quickIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    marginBottom: 6,
  },
  quickTitle: {
    color: '#FFF6FA',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
  quickSub: {
    color: '#DDBCD0',
    fontSize: 11,
    fontWeight: '600',
  },
  hintRow: {
    flexDirection: 'row',
    gap: 12,
    marginHorizontal: 20,
    marginTop: 20,
  },
  hintCard: {
    flex: 1,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,20,147,0.2)',
  },
  hintCardFull: {
    marginHorizontal: 20,
    marginTop: 12,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,20,147,0.2)',
  },
  messengerHomeCard: {
    marginHorizontal: 20,
    marginTop: 12,
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.36)',
  },
  messengerHomeInner: {
    padding: 15,
    gap: 10,
  },
  messengerHomeTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  messengerHomeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(94, 234, 212, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(94, 234, 212, 0.34)',
  },
  messengerHomeBadgeText: {
    color: '#D5F6EE',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  messengerUnreadPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: '#FF1493',
  },
  messengerUnreadText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '800',
  },
  messengerHomeBodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  messengerHomeIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(245, 210, 138, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.38)',
  },
  messengerHomeTextCol: {
    flex: 1,
    gap: 2,
  },
  messengerHomeTitle: {
    color: '#FFF6FA',
    fontSize: 15,
    fontWeight: '800',
  },
  messengerHomeSub: {
    color: '#E4BED6',
    fontSize: 12,
  },
  hintCardInner: {
    padding: 16,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
  },
  hintIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  hintLabel: {
    color: '#FFE8F0',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  manageDevicesCard: {
    marginHorizontal: 20,
    marginTop: 22,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 140, 203, 0.24)',
  },
  manageDevicesCardSpaced: {
    marginTop: 12,
  },
  disguisePill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 232, 0.28)',
  },
  disguisePillText: {
    color: '#FFE8F4',
    fontSize: 10.5,
    fontWeight: '700',
  },
  manageDevicesInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 12,
  },
  manageDevicesIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 140, 203, 0.14)',
  },
  manageDevicesTextWrap: {
    flex: 1,
    gap: 2,
  },
  manageDevicesTitle: {
    color: '#FFEBF5',
    fontSize: 13.5,
    fontWeight: '700',
  },
  manageDevicesSub: {
    color: 'rgba(255, 224, 240, 0.72)',
    fontSize: 11.5,
    fontWeight: '500',
  },
});

export default function HomeScreen() {
  return (
    <TabScene>
      <HomeScreenContent />
    </TabScene>
  );
}
