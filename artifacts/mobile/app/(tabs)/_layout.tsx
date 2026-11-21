import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Tabs } from 'expo-router';
import AppIcon from '@/components/AppIcon';
import AmbientBackdrop from '@/components/AmbientBackdrop';
import { GlassView } from '@/components/Glass';

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

const ACTIVE_COLOR = '#FFFFFF';
const INACTIVE_COLOR = 'rgba(235, 205, 225, 0.62)';
const BAR_GUTTER = 5;
// Fast-response high-precision spring: ~85ms settling with zero overshoot
const TAB_SETTLE_SPRING = { damping: 28, stiffness: 420, mass: 0.22 };

function FloatingTabBar({ state, descriptors, navigation }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 10) + (Platform.OS === 'web' ? 10 : 4);
  const routeCount = state.routes.length;

  const initialTabWidth = useMemo(() => {
    const screenW = Dimensions.get('window').width;
    const estBarW = Math.min(screenW - 28, 440) - BAR_GUTTER * 2;
    return Math.max(0, estBarW / Math.max(1, routeCount));
  }, [routeCount]);

  const tabWidth = useSharedValue(initialTabWidth);
  const indicatorPosition = useSharedValue(state.index);
  const dragStartPos = useSharedValue(state.index);
  const isDragging = useSharedValue(false);
  const lastHapticTab = useSharedValue(state.index);

  // Synchronous display index for instantaneous visual feedback on touch
  const [activeTab, setActiveTab] = useState(state.index);

  // Keep activeTab and indicator in sync with router navigation state
  useEffect(() => {
    setActiveTab(state.index);
    if (!isDragging.value) {
      indicatorPosition.value = withSpring(state.index, TAB_SETTLE_SPRING);
    }
  }, [indicatorPosition, isDragging, state.index]);

  const onBarLayout = useCallback((event: LayoutChangeEvent) => {
    const layoutW = event.nativeEvent.layout.width;
    if (layoutW > 0) {
      const contentWidth = layoutW - BAR_GUTTER * 2;
      tabWidth.value = Math.max(0, contentWidth / routeCount);
    }
  }, [routeCount, tabWidth]);

  // Instantaneous zero-lag tab selection
  const selectTab = useCallback((index: number) => {
    const route = state.routes[index];
    if (!route) return;

    // 1. Immediately spring the indicator on the UI thread with zero lag
    indicatorPosition.value = withSpring(index, TAB_SETTLE_SPRING);

    // 2. Synchronous UI feedback
    setActiveTab(index);

    // 3. Tactile feedback
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync().catch(() => undefined);
    }

    // 4. Navigate
    const event = navigation.emit({
      type: 'tabPress',
      target: route.key,
      canPreventDefault: true,
    });

    if (!event.defaultPrevented && state.index !== index) {
      navigation.navigate(route.name, route.params);
    }
  }, [indicatorPosition, navigation, state.index, state.routes]);

  const triggerHapticTick = useCallback(() => {
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync().catch(() => undefined);
    }
  }, []);

  const triggerHapticStart = useCallback(() => {
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    }
  }, []);

  const finalizeDrag = useCallback((index: number) => {
    setActiveTab(index);
    const route = state.routes[index];
    if (route && state.index !== index) {
      if (Platform.OS !== 'web') {
        void Haptics.selectionAsync().catch(() => undefined);
      }
      navigation.navigate(route.name, route.params);
    }
  }, [navigation, state.index, state.routes]);

  // Fluid drag-to-slide gesture with minDistance to prevent accidental tap delays
  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(8)
        .activeOffsetX([-8, 8])
        .failOffsetY([-14, 14])
        .onStart(() => {
          'worklet';
          isDragging.value = true;
          dragStartPos.value = indicatorPosition.value;
          lastHapticTab.value = Math.round(indicatorPosition.value);
          runOnJS(triggerHapticStart)();
        })
        .onUpdate((event) => {
          'worklet';
          const width = tabWidth.value;
          if (width <= 0) return;

          // Direct 1:1 translation tracking on the UI thread
          const rawPos = dragStartPos.value + event.translationX / width;
          const clampedPos = Math.max(0, Math.min(routeCount - 1, rawPos));
          indicatorPosition.value = clampedPos;

          // Haptic tick when gliding across tab thresholds
          const hoverTab = Math.round(clampedPos);
          if (hoverTab !== lastHapticTab.value) {
            lastHapticTab.value = hoverTab;
            runOnJS(triggerHapticTick)();
          }
        })
        .onFinalize((event) => {
          'worklet';
          isDragging.value = false;
          const width = tabWidth.value;
          if (width <= 0) return;

          const velocityBonus = Math.max(-0.55, Math.min(0.55, event.velocityX / 2200));
          const targetIndex = Math.max(
            0,
            Math.min(routeCount - 1, Math.round(indicatorPosition.value + velocityBonus)),
          );

          indicatorPosition.value = withSpring(targetIndex, TAB_SETTLE_SPRING);
          runOnJS(finalizeDrag)(targetIndex);
        }),
    [dragStartPos, finalizeDrag, indicatorPosition, isDragging, lastHapticTab, routeCount, tabWidth, triggerHapticStart, triggerHapticTick],
  );

  const indicatorStyle = useAnimatedStyle(() => {
    const baseWidth = tabWidth.value;
    if (baseWidth <= 0) return {};

    return {
      width: baseWidth,
      transform: [
        { translateX: indicatorPosition.value * baseWidth },
      ],
    };
  });

  return (
    <View pointerEvents="box-none" style={[styles.barWrap, { bottom }]}>
      {/* Soft romantic outer aura glow behind the floating bar */}
      <View pointerEvents="none" style={styles.barAura} />

      <GlassView
        radius={32}
        intensity={60}
        floating
        tintColor="rgba(22, 5, 38, 0.45)"
        style={styles.bar}
      >
        <GestureDetector gesture={panGesture}>
          <Animated.View collapsable={false} onLayout={onBarLayout} style={styles.barRow}>
            {/* Liquid Crystal Active Pill Indicator */}
            <Animated.View pointerEvents="none" style={[styles.activePill, indicatorStyle]}>
              {/* Iridescent refraction gradient */}
              <LinearGradient
                colors={[
                  'rgba(255, 255, 255, 0.48)',
                  'rgba(255, 140, 205, 0.32)',
                  'rgba(255, 55, 150, 0.22)',
                  'rgba(255, 255, 255, 0.20)',
                ]}
                locations={[0, 0.28, 0.72, 1]}
                start={{ x: 0.1, y: 0 }}
                end={{ x: 0.9, y: 1 }}
                style={StyleSheet.absoluteFillObject}
              />
              {/* High-gloss caustic highlight */}
              <LinearGradient
                pointerEvents="none"
                colors={['rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.20)', 'transparent']}
                locations={[0, 0.5, 1]}
                style={styles.activePillCaustic}
              />
              <View pointerEvents="none" style={styles.activePillRim} />
              <View pointerEvents="none" style={styles.activePillHighlight} />
              <View pointerEvents="none" style={styles.activePillBottomGlow} />
              {/* Glowing active jewel accent dot */}
              <View pointerEvents="none" style={styles.activeJewel} />
            </Animated.View>

            {/* Tab Items */}
            {state.routes.map((route, index) => {
              const { options } = descriptors[route.key];
              const focused = activeTab === index;
              const label =
                typeof options.tabBarLabel === 'string'
                  ? options.tabBarLabel
                  : options.title ?? route.name;
              const iconColor = focused ? ACTIVE_COLOR : INACTIVE_COLOR;

              return (
                <Pressable
                  key={route.key}
                  onPressIn={() => selectTab(index)}
                  onPress={() => selectTab(index)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: focused }}
                  accessibilityLabel={label}
                  style={({ pressed }) => [styles.tab, pressed && styles.tabPressed]}
                  hitSlop={{ top: 10, bottom: 10, left: 5, right: 5 }}
                >
                  <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
                    {options.tabBarIcon?.({ focused, color: iconColor, size: focused ? 21 : 19 })}
                  </View>
                  <Text
                    style={[styles.label, focused ? styles.labelActive : styles.labelInactive]}
                    numberOfLines={1}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </Animated.View>
        </GestureDetector>
      </GlassView>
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
          // Keep tab changes immediate so transparent scenes never cross-fade to a blank backdrop.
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
    paddingHorizontal: 14,
  },
  barAura: {
    position: 'absolute',
    left: 20,
    right: 20,
    top: 4,
    bottom: -6,
    borderRadius: 36,
    backgroundColor: 'rgba(255, 45, 135, 0.22)',
    shadowColor: '#FF2A85',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.55,
    shadowRadius: 24,
    elevation: 8,
  },
  bar: {
    width: '100%',
    maxWidth: 440,
    borderWidth: 1.2,
    borderColor: 'rgba(255, 195, 230, 0.32)',
  },
  barRow: {
    position: 'relative',
    flexDirection: 'row',
    padding: BAR_GUTTER,
  },
  tab: {
    zIndex: 1,
    flex: 1,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    borderRadius: 24,
  },
  tabPressed: {
    transform: [{ scale: 0.93 }],
    opacity: 0.88,
  },
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapActive: {
    transform: [{ translateY: -2 }, { scale: 1.1 }],
  },
  activePill: {
    position: 'absolute',
    left: BAR_GUTTER,
    top: BAR_GUTTER,
    bottom: BAR_GUTTER,
    overflow: 'hidden',
    borderRadius: 24,
    backgroundColor: 'rgba(255, 130, 190, 0.20)',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 238, 250, 0.78)',
    shadowColor: '#FF4FA0',
    shadowOpacity: 0.55,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 2 },
    elevation: Platform.OS === 'android' ? 0 : 6,
    ...(Platform.OS === 'web'
      ? ({
          boxShadow:
            '0 8px 24px rgba(255, 60, 150, 0.50), inset 0 1.5px 2px rgba(255, 255, 255, 0.85), inset 0 -1.5px 2px rgba(255, 120, 200, 0.35)',
        } as ViewStyle)
      : {}),
  },
  activePillCaustic: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '52%',
    borderRadius: 24,
  },
  activePillRim: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.55)',
  },
  activePillHighlight: {
    position: 'absolute',
    top: 1.5,
    left: 7,
    right: 7,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.98)',
  },
  activePillBottomGlow: {
    position: 'absolute',
    bottom: 2,
    left: 8,
    right: 8,
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 130, 205, 0.75)',
  },
  activeJewel: {
    position: 'absolute',
    bottom: 3.5,
    alignSelf: 'center',
    width: 16,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#FF8AB8',
    shadowColor: '#FF69B4',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 1,
    shadowRadius: 5,
    elevation: 3,
  },
  label: {
    fontSize: 10,
    letterSpacing: 0.2,
  },
  labelActive: {
    color: ACTIVE_COLOR,
    fontWeight: '800',
    letterSpacing: 0.35,
    textShadowColor: 'rgba(255, 105, 180, 0.80)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  labelInactive: {
    color: INACTIVE_COLOR,
    fontWeight: '600',
  },
});

