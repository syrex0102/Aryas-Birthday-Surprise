import TabScene from '@/components/TabScene';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Dimensions,
  type LayoutChangeEvent,
  Platform,
  Pressable,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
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
import GlassGradient from '@/components/GlassGradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import AppIcon from '@/components/AppIcon';
import CakeAnimation from '@/components/CakeAnimation';
import FloatingHearts from '@/components/FloatingHearts';
import MusicPlayer from '@/components/MusicPlayer';
import { usePrivateAccess, usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import PrivateVaultImage from '@/modules/private-vault/PrivateVaultImage';
import { useVaultSyncStatus } from '@/modules/private-vault/VaultSyncContext';

const { width } = Dimensions.get('window');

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
  const scrollOffset = useRef(0);
  const cakeBounds = useRef<{ top: number; height: number } | null>(null);
  const cakeVisibleRef = useRef(false);
  const [isFocused, setIsFocused] = useState(false);
  const { appForeground, effectMultiplier } = useAdaptivePerformance();
  const { activateHiddenAccess, unlocked } = usePrivateAccess();
  const { loveLetters, shayariList } = usePrivateContent();
  const syncStatus = useVaultSyncStatus();
  const hiddenTap = useRef({ count: 0, lastAt: 0 });
  const [cakeReady, setCakeReady] = useState(false);
  const [cakeTop, setCakeTop] = useState<number | null>(null);
  const [cakeVisible, setCakeVisible] = useState(false);
  const todayLetter = loveLetters.length
    ? loveLetters[(getDayOfYear(new Date()) - 1) % loveLetters.length]
    : null;

  const handleHiddenAccessTap = useCallback(() => {
    const now = Date.now();
    if (now - hiddenTap.current.lastAt > 1800) hiddenTap.current.count = 0;
    hiddenTap.current.lastAt = now;
    hiddenTap.current.count += 1;
    if (hiddenTap.current.count >= 7) {
      hiddenTap.current.count = 0;
      void activateHiddenAccess();
    }
  }, [activateHiddenAccess]);

  const syncCakeVisibility = useCallback((offset: number) => {
    const bounds = cakeBounds.current;
    const visibilityBuffer = 80;
    const isVisible = Boolean(
      bounds &&
      bounds.top < offset + screenHeight + visibilityBuffer &&
      bounds.top + bounds.height > offset - visibilityBuffer,
    );
    if (cakeVisibleRef.current !== isVisible) {
      cakeVisibleRef.current = isVisible;
      setCakeVisible(isVisible);
    }
  }, [screenHeight]);

  const handleCakeLayout = useCallback((event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    cakeBounds.current = { top: y, height };
    setCakeTop(y);
    syncCakeVisibility(scrollOffset.current);
  }, [syncCakeVisibility]);

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => {
        setIsFocused(false);
        hiddenTap.current = { count: 0, lastAt: 0 };
      };
    }, []),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') hiddenTap.current = { count: 0, lastAt: 0 };
    });
    return () => subscription.remove();
  }, []);

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offset = event.nativeEvent.contentOffset.y;
    scrollOffset.current = offset;
    syncCakeVisibility(offset);
    if (cakeReady || cakeTop === null) return;
    if (offset + screenHeight * 1.2 >= cakeTop) {
      setCakeReady(true);
    }
  }, [cakeReady, cakeTop, screenHeight, syncCakeVisibility]);

  useEffect(() => {
    if (cakeReady || cakeTop === null) return;
    if (cakeTop <= screenHeight * 1.5) {
      setCakeReady(true);
    }
  }, [cakeReady, cakeTop, screenHeight]);

  useEffect(() => {
    syncCakeVisibility(scrollOffset.current);
  }, [syncCakeVisibility]);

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
      <StatusBar barStyle="light-content" backgroundColor="#0D0018" />
      {isFocused && appForeground && <FloatingHearts count={Math.max(2, Math.round(4 * effectMultiplier))} />}

      <Animated.ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + (Platform.OS === 'web' ? 67 : 0),
            paddingBottom: insets.bottom + 100 + (Platform.OS === 'web' ? 34 : 0),
          },
        ]}
        showsVerticalScrollIndicator={false}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
      >
        {/* Hero Banner */}
        <Animated.View style={styles.heroSection}>
          {unlocked ? (
            <PrivateVaultImage assetId="8" style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <LinearGradient
              colors={['#552149', '#27113F', '#0D0018']}
              style={StyleSheet.absoluteFill}
            />
          )}
          <LinearGradient
            colors={['transparent', 'rgba(13,0,24,0.85)', '#0D0018']}
            style={styles.bannerGradient}
          />
          <Animated.View style={[styles.heroTextContainer, { opacity: headerOpacity }]}>
            <View style={styles.heroSmallRow}>
              <AppIcon name="gift" size={14} color="#FFB3D9" />
              <Text style={styles.heroSmall}>A Special Gift for</Text>
            </View>
            <Pressable onPress={handleHiddenAccessTap} accessibilityRole="button" accessibilityLabel="Arya">
              <Text style={styles.heroName}>Arya</Text>
            </Pressable>
            <View style={styles.heroWishRow}>
              <Text style={styles.heroWish}>Happy Birthday, My Love</Text>
              <AppIcon name="heart" size={15} color="#FF69B4" />
            </View>
          </Animated.View>
        </Animated.View>

        {/* Music Player */}
        <View style={styles.section}>
          <MusicPlayer active={isFocused} />
        </View>

        {unlocked && <LinearGradient
          colors={['rgba(255,20,147,0.12)', 'rgba(255,20,147,0.04)']}
          style={styles.messageCard}
        >
          <View style={styles.messageTitleRow}>
            <AppIcon name="heart" size={16} color="#FF69B4" />
            <Text style={styles.messageTitle}>To My Dearest Arya</Text>
          </View>
          <Text style={styles.messageBody}>
            I made you a little world of words, memories, music, and love — everything my heart
            wants to say to you, Arya.
          </Text>
          <Text style={styles.syncStatus}>{syncStatus.message}</Text>
          <View style={styles.messageSignatureRow}>
            <Text style={styles.messageSignature}>— Forever Yours Anup</Text>
            <AppIcon name="heart" size={14} color="#FF69B4" />
          </View>
        </LinearGradient>}

        {unlocked && todayLetter ? (
          <>
            {/* Surprise Letter */}
            <TouchableOpacity
              activeOpacity={0.88}
              style={styles.surpriseCard}
              onPress={() => openLetter(Math.floor(Math.random() * loveLetters.length) + 1, true)}
            >
              <LinearGradient
                colors={['#FF1493', '#B00068']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.surpriseCardInner}
              >
                <View style={styles.surpriseCopy}>
                  <Text style={styles.surpriseEyebrow}>A LITTLE SURPRISE FOR YOU</Text>
                  <Text style={styles.surpriseTitle}>Open a Surprise Letter</Text>
                  <Text style={styles.surpriseSubtitle}>Let the next love note find you.</Text>
                </View>
                <View style={styles.surpriseIcon}>
                  <AppIcon name="mail" size={28} color="#FFFFFF" />
                  <AppIcon name="star" size={14} color="#FFD700" style={styles.sparkleIcon} />
                </View>
              </LinearGradient>
            </TouchableOpacity>

            {/* Today's Letter */}
            <TouchableOpacity
              activeOpacity={0.88}
              style={styles.todayCard}
              onPress={() => openLetter(todayLetter.id)}
            >
              <View style={styles.todayTopRow}>
                <View>
                  <Text style={styles.todayEyebrow}>TODAY&apos;S LETTER</Text>
                  <Text style={styles.todayTitle}>{todayLetter.title}</Text>
                </View>
                <View style={styles.todayNumber}>
                  <Text style={styles.todayNumberText}>#{todayLetter.id}</Text>
                </View>
              </View>
              <Text style={styles.todayPreview} numberOfLines={2}>
                {todayLetter.content.split('\n')[2] || todayLetter.content.slice(0, 90)}
              </Text>
              <View style={styles.todayFooter}>
                <Text style={styles.progressText}>{loveLetters.length} letters waiting for you.</Text>
                <View style={styles.todayArrow}>
                  <Text style={styles.readTodayText}>Read it</Text>
                  <AppIcon name="arrow-right" size={16} color="#FF69B4" />
                </View>
              </View>
            </TouchableOpacity>
          </>
        ) : (
          <View style={styles.privateNote}>
            <AppIcon name="lock" size={18} color="#FFB8D3" />
            <Text style={styles.privateNoteText}>Some moments are kept private.</Text>
          </View>
        )}

        {/* Navigation Cards */}
        <View style={styles.hintRow}>
          <TouchableOpacity activeOpacity={0.8} style={styles.hintCard} onPress={() => router.navigate('/(tabs)/letters')}>
            <GlassGradient colors={['rgba(255,20,147,0.2)', 'rgba(255,20,147,0.05)']} style={styles.hintCardInner}>
              <View style={styles.hintIcon}><AppIcon name="mail" size={18} color="#FF8CCB" /></View>
              <Text style={styles.hintLabel}>{unlocked ? `${loveLetters.length} Love Letters` : 'Love Letters'}</Text>
            </GlassGradient>
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.8} style={styles.hintCard} onPress={() => router.navigate('/(tabs)/shayari')}>
            <GlassGradient colors={['rgba(255,215,0,0.2)', 'rgba(255,215,0,0.05)']} style={styles.hintCardInner}>
              <View style={styles.hintIcon}><AppIcon name="book-open" size={18} color="#FFD700" /></View>
              <Text style={styles.hintLabel}>{unlocked ? `${shayariList.length} Shayaris` : 'Shayari'}</Text>
            </GlassGradient>
          </TouchableOpacity>
        </View>
        <TouchableOpacity activeOpacity={0.8} style={styles.hintCardFull} onPress={() => router.navigate('/(tabs)/gallery')}>
          <GlassGradient colors={['rgba(255,20,147,0.15)', 'rgba(255,20,147,0.03)']} style={styles.hintCardInner}>
            <View style={styles.hintIcon}><AppIcon name="image" size={18} color="#FF8CCB" /></View>
            <Text style={styles.hintLabel}>Our Beautiful Gallery</Text>
          </GlassGradient>
        </TouchableOpacity>

        {/* Divider */}
        <View style={styles.divider}>
          <View style={styles.dividerLine} />
          <View style={styles.dividerIcon}>
            <AppIcon name="gift" size={17} color="#FFD700" />
          </View>
          <View style={styles.dividerLine} />
        </View>

        {/* Cake Section */}
        <View style={styles.section} onLayout={handleCakeLayout}>
          <View style={styles.cakeTitleRow}>
            <AppIcon name="gift" size={18} color="#FFD700" />
            <Text style={styles.sectionTitle}>Cut the Birthday Cake!</Text>
            <AppIcon name="gift" size={18} color="#FFD700" />
          </View>
          <Text style={styles.sectionSubtitle}>Tap below to celebrate your special day</Text>
          {cakeReady && <CakeAnimation active={isFocused} visible={cakeVisible} />}
        </View>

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
  bannerGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 200,
  },
  heroTextContainer: {
    position: 'absolute',
    bottom: 20,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  heroSmallRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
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
    color: '#FFD700',
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  sectionSubtitle: {
    color: '#CC88AA',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 16,
  },
  messageCard: {
    marginHorizontal: 20,
    marginTop: 20,
    padding: 20,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,20,147,0.25)',
  },
  privateNote: {
    marginHorizontal: 24,
    marginTop: 16,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    backgroundColor: 'rgba(255,20,147,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,140,203,0.18)',
  },
  privateNoteText: {
    color: '#D5B3CA',
    fontSize: 13,
    fontWeight: '600',
  },
  messageTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginBottom: 10,
  },
  messageTitle: {
    color: '#FFD700',
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  messageBody: {
    color: '#FFE0EE',
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 8,
  },
  syncStatus: {
    marginTop: 10,
    color: '#CC88AA',
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
  },
  messageSignatureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
    marginTop: 4,
  },
  messageSignature: {
    color: '#FF69B4',
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'right',
  },
  surpriseCard: {
    marginHorizontal: 20,
    marginTop: 16,
    borderRadius: 22,
    overflow: 'hidden',
    shadowColor: '#FF1493',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  surpriseCardInner: {
    minHeight: 118,
    paddingHorizontal: 20,
    paddingVertical: 18,
    flexDirection: 'row',
    alignItems: 'center',
  },
  surpriseCopy: {
    flex: 1,
  },
  surpriseEyebrow: {
    color: '#FFD7EA',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 5,
  },
  surpriseTitle: {
    color: '#FFFFFF',
    fontSize: 21,
    fontWeight: '900',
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
    borderRadius: 20,
    backgroundColor: 'rgba(255,215,0,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,215,0,0.28)',
  },
  todayTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  todayEyebrow: {
    color: '#FFD700',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 5,
  },
  todayTitle: {
    color: '#FFE8F0',
    fontSize: 17,
    fontWeight: '800',
    maxWidth: width - 120,
  },
  todayNumber: {
    minWidth: 44,
    height: 30,
    paddingHorizontal: 8,
    borderRadius: 15,
    backgroundColor: 'rgba(255,215,0,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayNumberText: {
    color: '#FFD700',
    fontSize: 11,
    fontWeight: '800',
  },
  todayPreview: {
    color: '#CC88AA',
    fontSize: 13,
    lineHeight: 19,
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
});

export default function HomeScreen() {
  return (
    <TabScene>
      <HomeScreenContent />
    </TabScene>
  );
}
