import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import Svg, { Circle, Defs, Line, Path, RadialGradient, Stop } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppIcon from '@/components/AppIcon';
import AmbientBackdrop from '@/components/AmbientBackdrop';
import BottomNavigation from '@/components/BottomNavigation';
import FullScreenPlayerModal from '@/components/audio/FullScreenPlayerModal';
import PersistentMiniPlayer from '@/components/audio/PersistentMiniPlayer';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import {
  evaluateSevenTapProgress,
  getCachedLastTabRoute,
  loadLastTabRoute,
  resolvePostUnlockTabRoute,
  sanitizeTabRouteName,
  saveLastTabRoute,
  type TabRouteName,
} from '@/services/navigation/lastSectionNavigation';

const LOCK_SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
// Remember the last open tab within an active process session (when backgrounded, not destroyed).
let lastActiveTabRoute: TabRouteName | null = null;
type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

function LockedLandingScreen() {
  const { activateHiddenAccess, authStatusMessage, authStatusTone, rePairCurrentDevice, isPrimaryDevice } = usePrivateAccess();
  const { appForeground, tier } = useAdaptivePerformance();
  const taps = useRef({ count: 0, lastAt: 0 });
  const authInFlightRef = useRef(false);
  const auraAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!appForeground || tier === 'low') {
      auraAnim.setValue(0.45);
      return;
    }

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(auraAnim, {
          toValue: 1,
          duration: 3800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(auraAnim, {
          toValue: 0,
          duration: 3800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [appForeground, auraAnim, tier]);

  const handleTap = useCallback(() => {
    const progress = evaluateSevenTapProgress({
      previousCount: taps.current.count,
      previousTapAtMs: taps.current.lastAt,
      nowMs: Date.now(),
      authInFlight: authInFlightRef.current,
    });
    taps.current = { count: progress.nextCount, lastAt: progress.nextLastAtMs };
    if (!progress.shouldTriggerAuth) return;

    authInFlightRef.current = true;
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    }
    void activateHiddenAccess().finally(() => {
      authInFlightRef.current = false;
    });
  }, [activateHiddenAccess]);

  const auraScale = auraAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1.08],
  });
  const auraOpacity = auraAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.35, 0.72],
  });

  return (
    <View style={styles.lockedRoot}>
      <LinearGradient
        colors={['#1E0336', '#0D0019', '#17022B', '#06000D']}
        locations={[0, 0.36, 0.72, 1]}
        start={{ x: 0.12, y: 0 }}
        end={{ x: 0.88, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Full-bleed celestial artwork with nebula blooms, crescent moon & constellation */}
      <View pointerEvents="none" style={styles.lockedAmbientLayer}>
        <Svg width="100%" height="100%" viewBox="0 0 400 800" preserveAspectRatio="xMidYMid slice">
          <Defs>
            <RadialGradient id="roseBloom" cx="50%" cy="47%" r="46%">
              <Stop offset="0%" stopColor="#FF3B9A" stopOpacity="0.24" />
              <Stop offset="45%" stopColor="#8E19E8" stopOpacity="0.11" />
              <Stop offset="100%" stopColor="#06000D" stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="goldBloom" cx="76%" cy="22%" r="34%">
              <Stop offset="0%" stopColor="#FFD28A" stopOpacity="0.15" />
              <Stop offset="100%" stopColor="#06000D" stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="plumBloom" cx="20%" cy="76%" r="38%">
              <Stop offset="0%" stopColor="#C026D3" stopOpacity="0.14" />
              <Stop offset="100%" stopColor="#06000D" stopOpacity="0" />
            </RadialGradient>
          </Defs>

          <Circle cx="200" cy="376" r="245" fill="url(#roseBloom)" />
          <Circle cx="304" cy="176" r="165" fill="url(#goldBloom)" />
          <Circle cx="80" cy="608" r="185" fill="url(#plumBloom)" />

          {/* Subtle constellation arcs */}
          <Line x1="66" y1="158" x2="118" y2="196" stroke="#FFD9A8" strokeOpacity="0.14" strokeWidth="0.8" />
          <Line x1="118" y1="196" x2="176" y2="174" stroke="#FFD9A8" strokeOpacity="0.12" strokeWidth="0.8" />
          <Line x1="252" y1="604" x2="314" y2="574" stroke="#FFB8DE" strokeOpacity="0.13" strokeWidth="0.8" />
          <Line x1="314" y1="574" x2="348" y2="626" stroke="#FFB8DE" strokeOpacity="0.1" strokeWidth="0.8" />

          {/* Delicate crescent moon */}
          <Path
            d="M294 128 A22 22 0 1 0 322 156 A17 17 0 1 1 294 128 Z"
            fill="#FFE4BA"
            opacity="0.52"
          />

          {/* Starlight field */}
          <Circle cx="66" cy="158" r="1.5" fill="#FFE8C2" opacity="0.58" />
          <Circle cx="118" cy="196" r="1.2" fill="#FFE6F3" opacity="0.48" />
          <Circle cx="176" cy="174" r="1.4" fill="#FFD99E" opacity="0.52" />
          <Circle cx="340" cy="212" r="1.6" fill="#FFD99E" opacity="0.5" />
          <Circle cx="54" cy="306" r="1.1" fill="#FFE6F3" opacity="0.42" />
          <Circle cx="352" cy="348" r="1.3" fill="#FF9ED2" opacity="0.44" />
          <Circle cx="76" cy="498" r="1.4" fill="#FFD99E" opacity="0.45" />
          <Circle cx="252" cy="604" r="1.5" fill="#FFE6F3" opacity="0.5" />
          <Circle cx="314" cy="574" r="1.2" fill="#FFD99E" opacity="0.45" />
          <Circle cx="348" cy="626" r="1.4" fill="#FF9ED2" opacity="0.48" />
          <Circle cx="132" cy="672" r="1.2" fill="#FFF0F7" opacity="0.42" />
          <Circle cx="222" cy="108" r="1.1" fill="#FFF0F7" opacity="0.45" />

          <Path
            d="M94 246 L95.7 251 L101 252.7 L95.7 254.4 L94 259.4 L92.3 254.4 L87 252.7 L92.3 251 Z"
            fill="#FFE2F1"
            opacity="0.52"
          />
          <Path
            d="M322 478 L323.5 482.5 L328 484 L323.5 485.5 L322 490 L320.5 485.5 L316 484 L320.5 482.5 Z"
            fill="#FFD99E"
            opacity="0.52"
          />
        </Svg>
      </View>

      <SafeAreaView style={styles.lockedSafe}>
        <View style={styles.lockedComposition}>
          <Text style={styles.lockedEyebrow}>A BIRTHDAY KEEPSAKE</Text>

          <View style={styles.lockedCenter}>
            <Animated.View
              pointerEvents="none"
              style={[
                styles.lockedAuraOrb,
                {
                  opacity: auraOpacity,
                  transform: [{ scale: auraScale }],
                },
              ]}
            />

            {/* Pure borderless typography with zero visual/tactile button cues */}
            <Pressable
              onPress={handleTap}
              android_disableSound
              accessible={false}
              hitSlop={10}
              style={styles.lockedNameRegion}
            >
              <Text style={styles.lockedName}>Arya</Text>
            </Pressable>

            <View style={styles.lockedDividerRow} pointerEvents="none">
              <View style={styles.lockedDividerLine} />
              <Text style={styles.lockedDividerStar}>✦</Text>
              <View style={styles.lockedDividerLine} />
            </View>

            <Text style={styles.lockedTagline}>KEPT IN STARLIGHT</Text>
            <Text style={styles.lockedPoem}>Quietly held beneath midnight skies</Text>
            {authStatusMessage && authStatusTone === 'error' ? (
              <View style={{ alignItems: 'center', gap: 8 }}>
                <Text style={styles.lockedAuthStatus} numberOfLines={3}>
                  {authStatusMessage}
                </Text>
                {!isPrimaryDevice ? (
                  <Pressable onPress={() => void rePairCurrentDevice()} hitSlop={8}>
                    <Text style={{ color: '#FFB8DE', fontSize: 11.5, fontWeight: '700', textDecorationLine: 'underline' }}>
                      Need to pair again? Tap here to scan a new QR
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>

          <Text style={styles.lockedFooterMark}>✦   ♡   ✦</Text>
        </View>
      </SafeAreaView>
    </View>
  );
}

function ActiveTabPersistence({
  activeRouteName,
  onPersistRoute,
  suppressPersist = false,
}: {
  activeRouteName?: string;
  onPersistRoute: (routeName: TabRouteName) => void;
  suppressPersist?: boolean;
}) {
  useEffect(() => {
    if (!activeRouteName || suppressPersist) return;
    const safeName = sanitizeTabRouteName(activeRouteName);
    lastActiveTabRoute = safeName;
    onPersistRoute(safeName);
    void saveLastTabRoute(safeName);
  }, [activeRouteName, onPersistRoute, suppressPersist]);
  return null;
}

function getEffectiveInMemoryTab(): TabRouteName | null {
  const cached = getCachedLastTabRoute();
  if (!cached) {
    lastActiveTabRoute = null;
    return null;
  }
  return lastActiveTabRoute ?? cached;
}

export default function TabLayout() {
  const router = useRouter();
  const { unlocked } = usePrivateAccess();
  const [persistedTab, setPersistedTab] = useState<TabRouteName | null>(() => getCachedLastTabRoute());
  const [persistedTabLoaded, setPersistedTabLoaded] = useState<boolean>(() => getCachedLastTabRoute() !== null);
  const wasUnlockedRef = useRef(unlocked);
  const restoredForCurrentSessionRef = useRef<TabRouteName | null>(null);
  const pendingRestoreTabRef = useRef<TabRouteName | null>(null);
  const userSwitchedTabRef = useRef(false);

  useEffect(() => {
    let active = true;
    void loadLastTabRoute().then((tab) => {
      if (!active) return;
      setPersistedTab(tab);
      setPersistedTabLoaded(true);
      if (unlocked && !userSwitchedTabRef.current && tab !== 'index' && !restoredForCurrentSessionRef.current) {
        restoredForCurrentSessionRef.current = tab;
        pendingRestoreTabRef.current = tab;
        try {
          router.replace(`/(tabs)/${tab}` as never);
        } catch {
          // Fallback handled by initialRouteName effect
        }
      }
    });
    return () => {
      active = false;
    };
  }, [router, unlocked]);

  // Capture the exact initial route when transitioning locked -> unlocked so <Tabs>
  // restores directly to Gallery/Diary/Melody/etc. without allowing frame-0 render
  // to overwrite `lastActiveTabRoute`.
  const initialTabRoute = useMemo(() => {
    if (!unlocked) return 'index' as TabRouteName;
    if (!wasUnlockedRef.current || !restoredForCurrentSessionRef.current) {
      const resolved = resolvePostUnlockTabRoute({
        inMemoryTab: getEffectiveInMemoryTab(),
        persistedTab,
      });
      restoredForCurrentSessionRef.current = resolved;
      pendingRestoreTabRef.current = resolved !== 'index' ? resolved : null;
    }
    return restoredForCurrentSessionRef.current;
  }, [persistedTab, unlocked]);

  useEffect(() => {
    wasUnlockedRef.current = unlocked;
    if (!unlocked) {
      restoredForCurrentSessionRef.current = null;
      pendingRestoreTabRef.current = null;
      userSwitchedTabRef.current = false;
    }
  }, [unlocked]);

  useEffect(() => {
    if (!unlocked) return;
    const target = pendingRestoreTabRef.current;
    if (!target || target === 'index') {
      pendingRestoreTabRef.current = null;
      return;
    }
    const timer = setTimeout(() => {
      try {
        router.replace(`/(tabs)/${target}` as never);
      } catch {
        // Ignore if navigator is not ready yet
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [initialTabRoute, router, unlocked]);

  const handlePersistRoute = useCallback((routeName: TabRouteName) => {
    if (routeName !== 'index') {
      userSwitchedTabRef.current = true;
    } else if (!pendingRestoreTabRef.current) {
      userSwitchedTabRef.current = true;
    }
    pendingRestoreTabRef.current = null;
    restoredForCurrentSessionRef.current = routeName;
    setPersistedTab((prev) => (prev === routeName ? prev : routeName));
  }, []);

  const renderTabBar = useCallback(
    (props: TabBarProps) => {
      const activeRoute = props.state.routes[props.state.index];
      const suppressPersist = Boolean(
        !persistedTabLoaded ||
        (pendingRestoreTabRef.current && activeRoute?.name !== pendingRestoreTabRef.current),
      );
      return (
        <View pointerEvents="box-none" style={styles.tabDockColumn}>
          <ActiveTabPersistence
            activeRouteName={activeRoute?.name}
            onPersistRoute={handlePersistRoute}
            suppressPersist={suppressPersist}
          />
          <PersistentMiniPlayer activeRouteName={activeRoute?.name} />
          <BottomNavigation {...props} />
        </View>
      );
    },
    [handlePersistRoute, persistedTabLoaded],
  );

  if (!unlocked) return <LockedLandingScreen />;

  return (
    <View style={styles.root}>
      <AmbientBackdrop />
      <FullScreenPlayerModal />
      <Tabs
        tabBar={renderTabBar}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: 'transparent' },
          lazy: false,
          freezeOnBlur: true,
          animation: 'none',
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Home',
            tabBarIcon: ({ color, size }) => <AppIcon name="home" size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="letters"
          options={{
            title: 'Letters',
            tabBarIcon: ({ color, size }) => <AppIcon name="mail" size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="shayari"
          options={{
            title: 'Shayari',
            tabBarIcon: ({ color, size }) => <AppIcon name="book-open" size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="gallery"
          options={{
            title: 'Gallery',
            tabBarIcon: ({ color, size }) => <AppIcon name="image" size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="melody"
          options={{
            title: "Aaru's Melody",
            tabBarLabel: 'Melody',
            tabBarIcon: ({ color, size }) => <AppIcon name="music" size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="diary"
          options={{
            title: 'Our Shared Diary',
            tabBarLabel: 'Diary',
            tabBarIcon: ({ color, size }) => <AppIcon name="feather" size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="bookmarks"
          options={{
            title: 'Bookmarks',
            tabBarLabel: 'Saved',
            tabBarIcon: ({ color, focused, size }) => (
              <AppIcon name={focused ? 'bookmark-filled' : 'bookmark'} size={size} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="liked"
          options={{
            title: 'Liked',
            tabBarIcon: ({ color, focused, size }) => (
              <AppIcon name={focused ? 'heart-filled' : 'heart'} size={size} color={color} />
            ),
          }}
        />
      </Tabs>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  tabDockColumn: {
    backgroundColor: 'transparent',
  },
  lockedRoot: {
    flex: 1,
    backgroundColor: '#06000D',
  },
  lockedAmbientLayer: {
    ...StyleSheet.absoluteFill,
  },
  lockedSafe: {
    flex: 1,
    paddingHorizontal: 32,
  },
  lockedComposition: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 54,
    paddingBottom: 42,
  },
  lockedEyebrow: {
    color: 'rgba(244, 198, 224, 0.68)',
    fontSize: 10.5,
    fontWeight: '600',
    letterSpacing: 3.6,
    textAlign: 'center',
  },
  lockedCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  lockedAuraOrb: {
    position: 'absolute',
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(255, 76, 168, 0.11)',
  },
  lockedNameRegion: {
    paddingHorizontal: 18,
    paddingVertical: 6,
  },
  lockedName: {
    color: '#FFF6FA',
    fontSize: 54,
    fontWeight: '700',
    fontFamily: LOCK_SERIF,
    letterSpacing: 3.2,
    textShadowColor: 'rgba(255, 118, 192, 0.48)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 18,
  },
  lockedDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 14,
    marginBottom: 12,
    width: 148,
  },
  lockedDividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 206, 232, 0.34)',
  },
  lockedDividerStar: {
    color: 'rgba(255, 217, 160, 0.85)',
    fontSize: 10,
  },
  lockedTagline: {
    color: 'rgba(242, 205, 226, 0.82)',
    fontSize: 10.5,
    fontWeight: '600',
    letterSpacing: 3.2,
  },
  lockedPoem: {
    marginTop: 14,
    color: 'rgba(217, 174, 202, 0.64)',
    fontSize: 13,
    fontStyle: 'italic',
    fontFamily: LOCK_SERIF,
    textAlign: 'center',
  },
  lockedAuthStatus: {
    marginTop: 16,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 92, 148, 0.14)',
    color: 'rgba(255, 208, 224, 0.88)',
    fontSize: 11.5,
    textAlign: 'center',
    maxWidth: 290,
  },
  lockedFooterMark: {
    color: 'rgba(255, 198, 228, 0.36)',
    fontSize: 11,
    letterSpacing: 2,
  },
});
