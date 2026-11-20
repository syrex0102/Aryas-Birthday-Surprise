import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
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
const TAB_SPRING = { damping: 20, stiffness: 300, mass: 0.62 };

function FloatingTabBar({ state, descriptors, navigation }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 10) + (Platform.OS === 'web' ? 10 : 2);
  const routeCount = state.routes.length;
  const tabWidth = useSharedValue(0);
  const indicatorPosition = useSharedValue(state.index);
  const liquidStretch = useSharedValue(1);
  const selectedIndex = useSharedValue(state.index);
  const requestedIndex = useRef(state.index);

  useEffect(() => {
    selectedIndex.value = state.index;
    if (requestedIndex.current !== state.index) {
      requestedIndex.current = state.index;
      indicatorPosition.value = withSpring(state.index, TAB_SPRING);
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
      indicatorPosition.value = withSpring(state.index, TAB_SPRING);
      return;
    }
    if (requestedIndex.current === index || focused) return;

    requestedIndex.current = index;
    selectedIndex.value = index;
    indicatorPosition.value = withSpring(index, TAB_SPRING);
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
  }, []);
  const completeDrag = useCallback((index: number, shouldSelect: boolean) => {
    if (shouldSelect) selectTab(index);
    if (dragResetFrame.current !== null) cancelAnimationFrame(dragResetFrame.current);
    dragResetFrame.current = requestAnimationFrame(() => {
      dragInProgress.current = false;
      dragResetFrame.current = null;
    });
  }, [selectTab]);
  const onTabPress = useCallback((index: number) => {
    if (dragInProgress.current) return;
    selectTab(index);
  }, [selectTab]);

  const dragGesture = useMemo(
    () => Gesture.Pan()
      .activeOffsetX([-8, 8])
      .failOffsetY([-14, 14])
      .onStart(() => {
        runOnJS(markDragInProgress)();
      })
      .onUpdate((event) => {
        const width = tabWidth.value;
        if (width <= 0) return;

        const nextPosition = (event.x - BAR_GUTTER) / width - 0.5;
        indicatorPosition.value = Math.max(0, Math.min(routeCount - 1, nextPosition));
        const velocityStretch = Math.min(Math.abs(event.velocityX) / 3600, 0.16);
        liquidStretch.value = 1 + velocityStretch;
      })
      .onFinalize((_event, successful) => {
        const nextIndex = Math.max(0, Math.min(routeCount - 1, Math.round(indicatorPosition.value)));
        const movedEnoughToSelect = Math.abs(indicatorPosition.value - selectedIndex.value) >= 0.35;
        const shouldSelect = (successful || movedEnoughToSelect) && nextIndex !== selectedIndex.value;

        liquidStretch.value = withSpring(1, { damping: 10, stiffness: 280, mass: 0.6 });
        indicatorPosition.value = withSpring(shouldSelect ? nextIndex : selectedIndex.value, TAB_SPRING);
        runOnJS(completeDrag)(nextIndex, shouldSelect);
      }),
    [completeDrag, indicatorPosition, liquidStretch, markDragInProgress, routeCount, selectedIndex, tabWidth],
  );

  const indicatorStyle = useAnimatedStyle(() => {
    const baseWidth = tabWidth.value;
    const stretch = liquidStretch.value;
    const width = baseWidth * stretch;
    return {
      width,
      transform: [
        { translateX: indicatorPosition.value * baseWidth - (width - baseWidth) / 2 },
        { scaleY: 1 - (stretch - 1) * 0.2 },
      ],
    };
  });

  return (
    <View pointerEvents="box-none" style={[styles.barWrap, { bottom }]}>
      <GlassView radius={32} intensity={55} floating style={styles.bar}>
        <GestureDetector gesture={dragGesture}>
          <Animated.View collapsable={false} onLayout={onBarLayout} style={styles.barRow}>
            <Animated.View pointerEvents="none" style={[styles.activePill, indicatorStyle]}>
              <LinearGradient
                colors={['rgba(255,255,255,0.22)', 'rgba(255,138,184,0.22)', 'rgba(255,255,255,0.08)']}
                locations={[0, 0.55, 1]}
                start={{ x: 0.1, y: 0 }}
                end={{ x: 0.9, y: 1 }}
                style={StyleSheet.absoluteFillObject}
              />
              <View pointerEvents="none" style={styles.activePillRim} />
              <View pointerEvents="none" style={styles.activePillHighlight} />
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
          freezeOnBlur: true,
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
    backgroundColor: 'rgba(255, 138, 184, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 214, 234, 0.54)',
    shadowColor: '#FF8AB8',
    shadowOpacity: 0.22,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  activePillRim: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  activePillHighlight: {
    position: 'absolute',
    top: 2,
    left: 10,
    right: 10,
    height: 1,
    borderRadius: 1,
    backgroundColor: 'rgba(255,255,255,0.72)',
  },
  label: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
