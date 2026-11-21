import React, { useCallback, useEffect, useMemo } from 'react';
import {
  Dimensions,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Tabs } from 'expo-router';
import AppIcon from '@/components/AppIcon';
import AmbientBackdrop from '@/components/AmbientBackdrop';

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

const ACTIVE_COLOR = '#FFFFFF';
const INACTIVE_COLOR = 'rgba(220, 190, 210, 0.58)';
const BAR_H_PAD = 6;
const SETTLE_MS = 150;
const SETTLE_EASING = Easing.out(Easing.cubic);

function hapticTap() {
  if (Platform.OS !== 'web') {
    void Haptics.selectionAsync().catch(() => undefined);
  }
}

function FloatingTabBar({ state, descriptors, navigation }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 10) + (Platform.OS === 'web' ? 10 : 4);
  const routeCount = state.routes.length;

  const initialTabWidth = useMemo(() => {
    const screenW = Dimensions.get('window').width;
    const barW = Math.min(screenW - 32, 420) - BAR_H_PAD * 2;
    return Math.max(0, barW / Math.max(1, routeCount));
  }, [routeCount]);

  const tabWidth = useSharedValue(initialTabWidth);
  const indicatorX = useSharedValue(state.index * initialTabWidth);
  const dragStartX = useSharedValue(0);
  const isDragging = useSharedValue(false);

  // Sync indicator with router state (only when not dragging)
  useEffect(() => {
    if (!isDragging.value) {
      indicatorX.value = withTiming(state.index * tabWidth.value, {
        duration: SETTLE_MS,
        easing: SETTLE_EASING,
      });
    }
  }, [indicatorX, isDragging, state.index, tabWidth]);

  const onBarLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const w = e.nativeEvent.layout.width;
      if (w > 0) {
        const contentW = w - BAR_H_PAD * 2;
        const tw = Math.max(0, contentW / routeCount);
        tabWidth.value = tw;
        indicatorX.value = state.index * tw;
      }
    },
    [indicatorX, routeCount, state.index, tabWidth],
  );

  // Navigate to a tab index — called from JS only (tap or drag end)
  const navigateTo = useCallback(
    (index: number) => {
      const route = state.routes[index];
      if (!route) return;
      hapticTap();
      const event = navigation.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });
      if (!event.defaultPrevented && state.index !== index) {
        navigation.navigate(route.name, route.params);
      }
    },
    [navigation, state.index, state.routes],
  );

  const selectTab = useCallback(
    (index: number) => {
      // Animate indicator instantly
      indicatorX.value = withTiming(index * tabWidth.value, {
        duration: SETTLE_MS,
        easing: SETTLE_EASING,
      });
      navigateTo(index);
    },
    [indicatorX, navigateTo, tabWidth],
  );

  // ── Drag gesture ──────────────────────────────────────────────────
  // Runs 100% on the UI thread during drag. Only calls runOnJS once
  // at the very end (onFinalize) to trigger navigation.
  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(8)
        .activeOffsetX([-8, 8])
        .failOffsetY([-12, 12])
        .onStart(() => {
          'worklet';
          isDragging.value = true;
          dragStartX.value = indicatorX.value;
        })
        .onUpdate((e) => {
          'worklet';
          const tw = tabWidth.value;
          if (tw <= 0) return;
          const maxX = (routeCount - 1) * tw;
          const raw = dragStartX.value + e.translationX;
          indicatorX.value = Math.max(0, Math.min(maxX, raw));
        })
        .onFinalize((e) => {
          'worklet';
          isDragging.value = false;
          const tw = tabWidth.value;
          if (tw <= 0) return;
          // Snap to nearest tab, with velocity boost for flick gestures
          const velocityBoost = Math.max(-0.45, Math.min(0.45, e.velocityX / 2400));
          const currentIndex = indicatorX.value / tw;
          const targetIndex = Math.max(
            0,
            Math.min(routeCount - 1, Math.round(currentIndex + velocityBoost)),
          );
          indicatorX.value = withTiming(targetIndex * tw, {
            duration: SETTLE_MS,
            easing: SETTLE_EASING,
          });
          runOnJS(navigateTo)(targetIndex);
        }),
    [dragStartX, indicatorX, isDragging, navigateTo, routeCount, tabWidth],
  );

  const pillStyle = useAnimatedStyle(() => ({
    width: tabWidth.value,
    transform: [{ translateX: indicatorX.value }],
  }));

  return (
    <View pointerEvents="box-none" style={[styles.barWrap, { bottom }]}>
      {/* Soft ambient glow */}
      <View pointerEvents="none" style={styles.barGlow} />

      {/* Bar background */}
      <View style={styles.bar}>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.barTint]} />
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(255,255,255,0.18)', 'rgba(255,255,255,0.04)', 'transparent']}
          locations={[0, 0.4, 1]}
          style={styles.barSheen}
        />

        <GestureDetector gesture={panGesture}>
          <Animated.View collapsable={false} onLayout={onBarLayout} style={styles.barRow}>
            {/* Active indicator pill */}
            <Animated.View pointerEvents="none" style={[styles.pill, pillStyle]}>
              <View style={styles.pillInner} />
              <View pointerEvents="none" style={styles.pillGlint} />
              <View pointerEvents="none" style={styles.pillJewel} />
            </Animated.View>

            {/* Tab buttons */}
            {state.routes.map((route, index) => {
              const { options } = descriptors[route.key];
              const focused = state.index === index;
              const label =
                typeof options.tabBarLabel === 'string'
                  ? options.tabBarLabel
                  : options.title ?? route.name;

              return (
                <Pressable
                  key={route.key}
                  onPressIn={() => selectTab(index)}
                  onPress={() => selectTab(index)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: focused }}
                  accessibilityLabel={label}
                  style={styles.tab}
                  hitSlop={{ top: 12, bottom: 12, left: 4, right: 4 }}
                >
                  <View style={focused ? styles.iconActive : styles.iconIdle}>
                    {options.tabBarIcon?.({
                      focused,
                      color: focused ? ACTIVE_COLOR : INACTIVE_COLOR,
                      size: focused ? 21 : 19,
                    })}
                  </View>
                  <Text
                    style={focused ? styles.labelActive : styles.labelIdle}
                    numberOfLines={1}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </Animated.View>
        </GestureDetector>
      </View>
    </View>
  );
}

export default function TabLayout() {
  return (
    <View style={styles.root}>
      <AmbientBackdrop />
      <Tabs
        tabBar={(props) => <FloatingTabBar {...props} />}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: 'transparent' },
          lazy: true,
          freezeOnBlur: false,
          animation: 'none',
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Home',
            tabBarIcon: ({ color }) => <AppIcon name="home" size={20} color={color} />,
          }}
        />
        <Tabs.Screen
          name="letters"
          options={{
            title: 'Letters',
            tabBarIcon: ({ color }) => <AppIcon name="mail" size={20} color={color} />,
          }}
        />
        <Tabs.Screen
          name="shayari"
          options={{
            title: 'Shayari',
            tabBarIcon: ({ color }) => <AppIcon name="book-open" size={20} color={color} />,
          }}
        />
        <Tabs.Screen
          name="gallery"
          options={{
            title: 'Gallery',
            tabBarIcon: ({ color }) => <AppIcon name="image" size={20} color={color} />,
          }}
        />
        <Tabs.Screen
          name="bookmarks"
          options={{
            title: 'Bookmarks',
            tabBarLabel: 'Saved',
            tabBarIcon: ({ color, focused }) => (
              <AppIcon name={focused ? 'bookmark-filled' : 'bookmark'} size={20} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="liked"
          options={{
            title: 'Liked',
            tabBarIcon: ({ color, focused }) => (
              <AppIcon name={focused ? 'heart-filled' : 'heart'} size={20} color={color} />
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
    backgroundColor: '#0D0018',
  },
  barWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  barGlow: {
    position: 'absolute',
    left: 24,
    right: 24,
    top: 2,
    bottom: -4,
    borderRadius: 30,
    backgroundColor: 'rgba(255, 50, 130, 0.18)',
    ...(Platform.OS !== 'android'
      ? {
          shadowColor: '#FF2A85',
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.45,
          shadowRadius: 20,
        }
      : { elevation: 6 }),
  },
  bar: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 28,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 190, 225, 0.25)',
    backgroundColor: Platform.OS === 'android' ? 'rgba(18, 4, 32, 0.92)' : 'rgba(18, 4, 32, 0.78)',
    ...(Platform.OS !== 'android'
      ? {
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.35,
          shadowRadius: 16,
        }
      : { elevation: 12 }),
  },
  barTint: {
    backgroundColor: 'rgba(28, 8, 48, 0.55)',
    borderRadius: 28,
  },
  barSheen: {
    position: 'absolute',
    top: 0,
    left: 20,
    right: 20,
    height: 1.5,
    borderRadius: 1,
  },
  barRow: {
    position: 'relative',
    flexDirection: 'row',
    padding: BAR_H_PAD,
  },
  pill: {
    position: 'absolute',
    left: BAR_H_PAD,
    top: BAR_H_PAD,
    bottom: BAR_H_PAD,
    borderRadius: 22,
    overflow: 'hidden',
  },
  pillInner: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 100, 180, 0.22)',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 230, 245, 0.65)',
  },
  pillGlint: {
    position: 'absolute',
    top: 1,
    left: 10,
    right: 10,
    height: 1.2,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
  },
  pillJewel: {
    position: 'absolute',
    bottom: 3,
    alignSelf: 'center',
    width: 14,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: '#FF8AB8',
  },
  tab: {
    zIndex: 1,
    flex: 1,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: 22,
  },
  iconIdle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconActive: {
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ translateY: -1.5 }, { scale: 1.08 }],
  },
  labelActive: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.3,
    color: ACTIVE_COLOR,
    textShadowColor: 'rgba(255, 100, 175, 0.70)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 5,
  },
  labelIdle: {
    fontSize: 9.5,
    fontWeight: '600',
    letterSpacing: 0.15,
    color: INACTIVE_COLOR,
  },
});
