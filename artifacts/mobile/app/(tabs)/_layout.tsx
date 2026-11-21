import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Tabs } from 'expo-router';
import AppIcon from '@/components/AppIcon';
import AmbientBackdrop from '@/components/AmbientBackdrop';
import { GlassView } from '@/components/Glass';

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

const ACTIVE = '#FF8AB8';
const INACTIVE = 'rgba(236, 206, 226, 0.62)';
const BAR_GUTTER = 6;
const TAB_JELLY_SPRING = { damping: 12, stiffness: 200, mass: 0.6 };
const TAB_SNAP_SPRING = { damping: 11, stiffness: 220, mass: 0.45 };

function FloatingTabBar({ state, descriptors, navigation }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 10) + (Platform.OS === 'web' ? 10 : 2);
  const routeCount = state.routes.length;
  const tabWidth = useSharedValue(0);
  const indicatorPosition = useSharedValue(state.index);
  const dragStartPosition = useSharedValue(state.index);
  const liquidStretch = useSharedValue(1);
  const isDraggingPill = useSharedValue(false);
  const lastHapticTab = useSharedValue(state.index);
  const selectedIndex = useSharedValue(state.index);
  const requestedIndex = useRef(state.index);
  const isDraggingRef = useRef(false);

  useEffect(() => {
    selectedIndex.value = state.index;
    requestedIndex.current = state.index;
    if (!isDraggingRef.current) {
      indicatorPosition.value = withSpring(state.index, TAB_JELLY_SPRING);
    }
  }, [indicatorPosition, selectedIndex, state.index]);

  const onBarLayout = useCallback((event: LayoutChangeEvent) => {
    const contentWidth = event.nativeEvent.layout.width - BAR_GUTTER * 2;
    tabWidth.value = Math.max(0, contentWidth / routeCount);
  }, [routeCount, tabWidth]);

  const selectTab = useCallback((index: number) => {
    const route = state.routes[index];
    if (!route) return;

    const focused = state.index === index;
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (event.defaultPrevented) {
      requestedIndex.current = state.index;
      selectedIndex.value = state.index;
      indicatorPosition.value = withSpring(state.index, TAB_JELLY_SPRING);
      return;
    }
    if (requestedIndex.current === index || focused) return;

    requestedIndex.current = index;
    selectedIndex.value = index;
    indicatorPosition.value = withSpring(index, TAB_JELLY_SPRING);
    if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => undefined);
    navigation.navigate(route.name, route.params);
  }, [indicatorPosition, navigation, selectedIndex, state.index, state.routes]);

  const dragInProgress = useRef(false);
  const dragResetFrame = useRef<number | null>(null);

  useEffect(() => () => {
    if (dragResetFrame.current !== null) cancelAnimationFrame(dragResetFrame.current);
  }, []);

  const markDragInProgress = useCallback(() => {
    if (dragResetFrame.current !== null) cancelAnimationFrame(dragResetFrame.current);
    dragResetFrame.current = null;
    dragInProgress.current = true;
    isDraggingRef.current = true;
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    }
  }, []);

  const triggerHapticTick = useCallback(() => {
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync().catch(() => undefined);
    }
  }, []);

  const completeDrag = useCallback((index: number) => {
    if (state.index !== index) {
      const route = state.routes[index];
      if (route) {
        if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => undefined);
        requestedIndex.current = index;
        navigation.navigate(route.name);
      }
    }
    if (dragResetFrame.current !== null) cancelAnimationFrame(dragResetFrame.current);
    dragResetFrame.current = requestAnimationFrame(() => {
      dragInProgress.current = false;
      isDraggingRef.current = false;
      dragResetFrame.current = null;
    });
  }, [navigation, state.index, state.routes]);

  const onTabPress = useCallback((index: number) => {
    if (isDraggingRef.current) return;
    selectTab(index);
  }, [selectTab]);

  const dragGesture = useMemo(
    () => Gesture.Pan()
      .activeOffsetX([-8, 8])
      .failOffsetY([-12, 12])
      .onStart(() => {
        isDraggingPill.value = true;
        dragStartPosition.value = indicatorPosition.value;
        lastHapticTab.value = Math.round(indicatorPosition.value);
        runOnJS(markDragInProgress)();
      })
      .onUpdate((event) => {
        const width = tabWidth.value;
        if (width <= 0) return;

        // Smooth 1:1 translation tracking from exact grab point with zero jump
        const rawPos = dragStartPosition.value + event.translationX / width;
        let clampedPos = rawPos;
        if (rawPos < 0) {
          clampedPos = rawPos * 0.35;
        } else if (rawPos > routeCount - 1) {
          clampedPos = (routeCount - 1) + (rawPos - (routeCount - 1)) * 0.35;
        }
        indicatorPosition.value = clampedPos;

        // Fluid jelly elasticity: stretch smoothly with velocity
        const speed = Math.abs(event.velocityX);
        const stretchAmount = Math.min(speed / 2000, 0.32);
        liquidStretch.value = withSpring(1 + stretchAmount, { damping: 14, stiffness: 240 });

        // Tactile haptic tick when gliding across tab boundaries
        const hoverTab = Math.max(0, Math.min(routeCount - 1, Math.round(clampedPos)));
        if (hoverTab !== lastHapticTab.value) {
          lastHapticTab.value = hoverTab;
          runOnJS(triggerHapticTick)();
        }
      })
      .onFinalize((event) => {
        isDraggingPill.value = false;
        const width = tabWidth.value;
        if (width <= 0) return;

        // Momentum flick bonus allows natural fluid swipes to adjacent tabs
        const velocityBonus = Math.max(-1.1, Math.min(1.1, event.velocityX / 1800));
        const nextIndex = Math.max(0, Math.min(routeCount - 1, Math.round(indicatorPosition.value + velocityBonus)));

        // Jelly rebound settling animation
        liquidStretch.value = withSpring(1, { damping: 10, stiffness: 260, mass: 0.4 });
        indicatorPosition.value = withSpring(nextIndex, TAB_SNAP_SPRING);

        runOnJS(completeDrag)(nextIndex);
      }),
    [completeDrag, dragStartPosition, indicatorPosition, isDraggingPill, lastHapticTab, liquidStretch, markDragInProgress, routeCount, tabWidth, triggerHapticTick],
  );

  const indicatorStyle = useAnimatedStyle(() => {
    const baseWidth = tabWidth.value;
    if (baseWidth <= 0) return {};
    const stretch = liquidStretch.value;
    const isDragging = isDraggingPill.value;
    const width = baseWidth * stretch;

    // Organic jelly volume preservation:
    // When width stretches horizontally (stretch > 1), height compresses (squishY < 1)
    const squishY = Math.max(0.76, 1 - (stretch - 1) * 0.42);
    // Subtle scale pop while being held like jelly
    const pressScale = isDragging ? 1.05 : 1;

    return {
      width,
      transform: [
        { translateX: indicatorPosition.value * baseWidth - (width - baseWidth) / 2 },
        { scaleX: pressScale },
        { scaleY: squishY * pressScale },
      ],
    };
  });

  return (
    <View pointerEvents="box-none" style={[styles.barWrap, { bottom }]}>
      <GlassView radius={32} intensity={60} floating tintColor="rgba(24, 6, 42, 0.28)" style={styles.bar}>
        <GestureDetector gesture={dragGesture}>
          <Animated.View collapsable={false} onLayout={onBarLayout} style={styles.barRow}>
            <Animated.View pointerEvents="none" style={[styles.activePill, indicatorStyle]}>
              {/* Multi-stop liquid crystal iridescent refraction */}
              <LinearGradient
                colors={[
                  'rgba(255, 255, 255, 0.44)',
                  'rgba(255, 175, 218, 0.28)',
                  'rgba(255, 85, 168, 0.18)',
                  'rgba(255, 255, 255, 0.20)',
                ]}
                locations={[0, 0.32, 0.72, 1]}
                start={{ x: 0.1, y: 0 }}
                end={{ x: 0.9, y: 1 }}
                style={StyleSheet.absoluteFillObject}
              />
              {/* Glossy top-half caustic arc */}
              <LinearGradient
                pointerEvents="none"
                colors={['rgba(255, 255, 255, 0.85)', 'rgba(255, 255, 255, 0.15)', 'transparent']}
                locations={[0, 0.5, 1]}
                style={styles.activePillCaustic}
              />
              <View pointerEvents="none" style={styles.activePillRim} />
              <View pointerEvents="none" style={styles.activePillHighlight} />
              <View pointerEvents="none" style={styles.activePillBottomGlow} />
            </Animated.View>
            {state.routes.map((route, index) => {
              const { options } = descriptors[route.key];
              const focused = state.index === index;
              const label =
                typeof options.tabBarLabel === 'string'
                  ? options.tabBarLabel
                  : options.title ?? route.name;
              const color = focused ? ACTIVE : INACTIVE;

              return (
                <Pressable
                  key={route.key}
                  onPress={() => onTabPress(index)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: focused }}
                  accessibilityLabel={label}
                  style={styles.tab}
                >
                  {options.tabBarIcon?.({ focused, color, size: 20 })}
                  <Text style={[styles.label, { color }]} numberOfLines={1}>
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
  bar: {
    width: '100%',
    maxWidth: 440,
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
  activePill: {
    position: 'absolute',
    left: BAR_GUTTER,
    top: BAR_GUTTER,
    bottom: BAR_GUTTER,
    overflow: 'hidden',
    borderRadius: 24,
    backgroundColor: 'rgba(255, 140, 195, 0.16)',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 235, 248, 0.65)',
    shadowColor: '#FF69B4',
    shadowOpacity: 0.42,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 2 },
    elevation: 5,
    ...(Platform.OS === 'web'
      ? ({
          boxShadow:
            '0 6px 20px rgba(255, 75, 160, 0.45), inset 0 1.5px 2px rgba(255, 255, 255, 0.75), inset 0 -1.5px 2px rgba(255, 120, 200, 0.30)',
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
    borderColor: 'rgba(255, 255, 255, 0.48)',
  },
  activePillHighlight: {
    position: 'absolute',
    top: 2,
    left: 8,
    right: 8,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
  },
  activePillBottomGlow: {
    position: 'absolute',
    bottom: 2,
    left: 10,
    right: 10,
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 140, 205, 0.55)',
  },
  label: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
