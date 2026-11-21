import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent, type ViewStyle } from 'react-native';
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
const TAB_SETTLE_SPRING = { damping: 26, stiffness: 320, mass: 0.3 };

function FloatingTabBar({ state, descriptors, navigation }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 10) + (Platform.OS === 'web' ? 10 : 2);
  const routeCount = state.routes.length;
  const initialTabWidth = useMemo(() => {
    const screenW = Dimensions.get('window').width;
    const estBarW = Math.min(screenW - 28, 440) - BAR_GUTTER * 2;
    return Math.max(0, estBarW / Math.max(1, routeCount));
  }, [routeCount]);
  const tabWidth = useSharedValue(initialTabWidth);
  const indicatorPosition = useSharedValue(state.index);
  const dragStartPosition = useSharedValue(state.index);
  const isDraggingPill = useSharedValue(false);
  const lastHapticTab = useSharedValue(state.index);
  const selectedIndex = useSharedValue(state.index);
  const requestedIndex = useRef(state.index);
  const isDraggingRef = useRef(false);

  // Synchronous display index for instantaneous visual feedback on touch
  const [activeTab, setActiveTab] = useState(state.index);

  useEffect(() => {
    setActiveTab(state.index);
    selectedIndex.value = state.index;
    requestedIndex.current = state.index;
    if (!isDraggingRef.current) {
      indicatorPosition.value = withSpring(state.index, TAB_SETTLE_SPRING);
    }
  }, [indicatorPosition, selectedIndex, state.index]);

  const onBarLayout = useCallback((event: LayoutChangeEvent) => {
    const layoutW = event.nativeEvent.layout.width;
    if (layoutW > 0) {
      const contentWidth = layoutW - BAR_GUTTER * 2;
      tabWidth.value = Math.max(0, contentWidth / routeCount);
    }
  }, [routeCount, tabWidth]);

  const selectTab = useCallback((index: number) => {
    const route = state.routes[index];
    if (!route) return;

    setActiveTab(index);
    requestedIndex.current = index;
    selectedIndex.value = index;
    indicatorPosition.value = withSpring(index, TAB_SETTLE_SPRING);

    if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => undefined);

    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (!event.defaultPrevented && state.index !== index) {
      navigation.navigate(route.name, route.params);
    }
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
    setActiveTab(index);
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
      .activeOffsetX([-18, 18])
      .failOffsetY([-12, 12])
      .onStart(() => {
        isDraggingPill.value = true;
        dragStartPosition.value = indicatorPosition.value;
        lastHapticTab.value = Math.round(indicatorPosition.value);
        runOnJS(markDragInProgress)();
      })
      .onUpdate((event) => {
        'worklet';
        const width = tabWidth.value;
        if (width <= 0) return;

        // Direct 1:1 translation tracking from exact grab point with zero lag
        const rawPos = dragStartPosition.value + event.translationX / width;
        const clampedPos = Math.max(0, Math.min(routeCount - 1, rawPos));
        indicatorPosition.value = clampedPos;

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

        const velocityBonus = Math.max(-0.6, Math.min(0.6, event.velocityX / 2200));
        const nextIndex = Math.max(0, Math.min(routeCount - 1, Math.round(indicatorPosition.value + velocityBonus)));

        indicatorPosition.value = withSpring(nextIndex, TAB_SETTLE_SPRING);
        runOnJS(completeDrag)(nextIndex);
      }),
    [completeDrag, dragStartPosition, indicatorPosition, isDraggingPill, lastHapticTab, markDragInProgress, routeCount, tabWidth, triggerHapticTick],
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
              const focused = activeTab === index;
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
                  hitSlop={4}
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
    elevation: Platform.OS === 'android' ? 0 : 5,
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
