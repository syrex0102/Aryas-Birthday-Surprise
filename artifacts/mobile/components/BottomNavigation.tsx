import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type AccessibilityActionEvent } from 'react-native';
import { Tabs } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];
type TabBarIconRenderer = NonNullable<TabBarProps['descriptors'][string]['options']['tabBarIcon']>;

const ACTIVE_COLOR = '#FFF1F8';
const INACTIVE_COLOR = 'rgba(220, 198, 232, 0.78)';
const TAB_ROW_INSET = 4;
const PILL_TIMING = { duration: 180, easing: Easing.bezier(0.22, 1, 0.36, 1) };
const HAPTIC_COOLDOWN_MS = 35;

const BottomTabItem = React.memo(
  function BottomTabItem({
    index,
    focused,
    label,
    accessibilityLabel,
    testID,
    renderIcon,
    activeIndex,
    onSelectIndex,
    onLongPressRoute,
    routeKey,
  }: {
    index: number;
    focused: boolean;
    label: string;
    accessibilityLabel?: string;
    testID?: string;
    renderIcon?: TabBarIconRenderer;
    activeIndex: SharedValue<number>;
    onSelectIndex: (index: number) => void;
    onLongPressRoute: (routeKey: string) => void;
    routeKey: string;
  }) {
    const animatedContentStyle = useAnimatedStyle(() => {
      const closeness = interpolate(
        Math.abs(activeIndex.value - index),
        [0, 1],
        [1, 0],
        Extrapolation.CLAMP,
      );
      return {
        opacity: 0.76 + 0.24 * closeness,
        transform: [
          { translateY: -2 * closeness },
          { scale: 1 + 0.08 * closeness },
        ],
      };
    });

    const color = focused ? ACTIVE_COLOR : INACTIVE_COLOR;
    const iconElement = renderIcon?.({ focused, color, size: 20 });

    const content = (
      <Animated.View style={[styles.tabInner, animatedContentStyle]}>
        {iconElement}
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={1.1}
          style={[styles.label, focused && styles.labelFocused, { color }]}
        >
          {label}
        </Text>
      </Animated.View>
    );

    if (Platform.OS === 'web') {
      return (
        <Pressable
          onPress={() => onSelectIndex(index)}
          onLongPress={() => onLongPressRoute(routeKey)}
          accessibilityRole="tab"
          accessibilityState={{ selected: focused }}
          accessibilityLabel={accessibilityLabel ?? label}
          testID={testID}
          style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
        >
          {content}
        </Pressable>
      );
    }

    return (
      <View
        accessible
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={(event: AccessibilityActionEvent) => {
          if (event.nativeEvent.actionName === 'activate') {
            onSelectIndex(index);
          }
        }}
        testID={testID}
        style={styles.tab}
      >
        {content}
      </View>
    );
  },
  (prev, next) =>
    prev.index === next.index &&
    prev.focused === next.focused &&
    prev.label === next.label &&
    prev.accessibilityLabel === next.accessibilityLabel &&
    prev.testID === next.testID &&
    prev.routeKey === next.routeKey,
);

export default function BottomNavigation({ state, descriptors, navigation }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const routeCount = state.routes.length;
  const [visualIndex, setVisualIndex] = useState(state.index);
  const [pillWidth, setPillWidth] = useState(0);

  const activeIndex = useSharedValue(state.index);
  const dragStartIndex = useSharedValue(state.index);
  const lastHapticIndex = useSharedValue(state.index);
  const tabWidth = useSharedValue(0);
  const isDragging = useSharedValue(false);

  const stateRef = useRef(state);
  const navigationRef = useRef(navigation);
  stateRef.current = state;
  navigationRef.current = navigation;

  const lastHapticAt = useRef(0);

  const triggerTabHaptic = useCallback(() => {
    if (Platform.OS === 'web') return;
    const now = Date.now();
    if (now - lastHapticAt.current < HAPTIC_COOLDOWN_MS) return;
    lastHapticAt.current = now;
    void Haptics.selectionAsync().catch(() => undefined);
  }, []);

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tabWidth.value * activeIndex.value }],
  }));

  useEffect(() => {
    setVisualIndex(state.index);
    if (!isDragging.value) {
      activeIndex.value = withTiming(state.index, PILL_TIMING);
    }
  }, [activeIndex, isDragging, state.index]);

  const handleSelectIndex = useCallback(
    (index: number, animatePill = true) => {
      const currentState = stateRef.current;
      const nav = navigationRef.current;
      const route = currentState.routes[index];
      if (!route) return;

      triggerTabHaptic();

      if (animatePill) {
        activeIndex.value = withTiming(index, PILL_TIMING);
      }

      if (currentState.index === index) {
        setVisualIndex(index);
        return;
      }

      setVisualIndex(index);

      const event = nav.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });

      if (event.defaultPrevented) {
        setVisualIndex(currentState.index);
        activeIndex.value = withTiming(currentState.index, PILL_TIMING);
        return;
      }

      nav.navigate(route.name, route.params);
    },
    [activeIndex, triggerTabHaptic],
  );

  const handleSelectFromGesture = useCallback(
    (index: number) => {
      handleSelectIndex(index, false);
    },
    [handleSelectIndex],
  );

  const handleLongPressRoute = useCallback((routeKey: string) => {
    navigationRef.current.emit({ type: 'tabLongPress', target: routeKey });
  }, []);

  const barGesture = useMemo(() => {
    const panGesture = Gesture.Pan()
      .activeOffsetX([-12, 12])
      .failOffsetY([-12, 12])
      .onStart(() => {
        isDragging.value = true;
        dragStartIndex.value = activeIndex.value;
        lastHapticIndex.value = Math.round(activeIndex.value);
        runOnJS(triggerTabHaptic)();
      })
      .onUpdate((event) => {
        const width = tabWidth.value;
        if (width <= 0) return;
        const clamped = Math.max(0, Math.min(routeCount - 1, dragStartIndex.value + event.translationX / width));
        activeIndex.value = clamped;
        const hovered = Math.max(0, Math.min(routeCount - 1, Math.round(clamped)));
        if (hovered !== lastHapticIndex.value) {
          lastHapticIndex.value = hovered;
          runOnJS(triggerTabHaptic)();
        }
      })
      .onEnd(() => {
        const targetIndex = Math.max(0, Math.min(routeCount - 1, Math.round(activeIndex.value)));
        isDragging.value = false;
        activeIndex.value = withTiming(targetIndex, PILL_TIMING);
        runOnJS(handleSelectFromGesture)(targetIndex);
      })
      .onFinalize(() => {
        isDragging.value = false;
      });

    if (Platform.OS === 'web') {
      return panGesture;
    }

    const tapGesture = Gesture.Tap()
      .maxDistance(22)
      .maxDuration(450)
      .onEnd((event, success) => {
        if (!success) return;
        const width = tabWidth.value;
        if (width <= 0) return;
        const localX = event.x - TAB_ROW_INSET;
        const tappedIndex = Math.max(0, Math.min(routeCount - 1, Math.floor(localX / width)));
        activeIndex.value = withTiming(tappedIndex, PILL_TIMING);
        runOnJS(handleSelectFromGesture)(tappedIndex);
      });

    return Gesture.Race(panGesture, tapGesture);
  }, [
    activeIndex,
    dragStartIndex,
    handleSelectFromGesture,
    isDragging,
    lastHapticIndex,
    routeCount,
    tabWidth,
    triggerTabHaptic,
  ]);

  const handleRowLayout = useCallback(
    (event: { nativeEvent: { layout: { width: number } } }) => {
      const contentWidth = Math.max(0, event.nativeEvent.layout.width - TAB_ROW_INSET * 2);
      const singleWidth = routeCount > 0 ? contentWidth / routeCount : 0;
      tabWidth.value = singleWidth;
      setPillWidth((current) => (Math.abs(current - singleWidth) < 0.5 ? current : singleWidth));
    },
    [routeCount, tabWidth],
  );

  return (
    <View style={[styles.container, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      <LinearGradient
        colors={['rgba(36, 12, 58, 0.96)', 'rgba(18, 5, 34, 0.98)', 'rgba(12, 3, 24, 0.99)']}
        start={{ x: 0.15, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={styles.glass}
      >
        <View pointerEvents="none" style={styles.topHighlight} />
        <GestureDetector gesture={barGesture}>
          <Animated.View style={styles.row} onLayout={handleRowLayout}>
            {pillWidth > 0 && (
              <Animated.View pointerEvents="none" style={[styles.activePill, { width: pillWidth }, pillStyle]}>
                <LinearGradient
                  colors={['rgba(255, 75, 158, 0.44)', 'rgba(168, 85, 247, 0.26)', 'rgba(26, 8, 46, 0.65)']}
                  start={{ x: 0.5, y: 0 }}
                  end={{ x: 0.5, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <View pointerEvents="none" style={styles.pillTopSheen} />
                <View pointerEvents="none" style={styles.pillBottomGlow} />
              </Animated.View>
            )}
            {state.routes.map((route, index) => {
              const { options } = descriptors[route.key];
              const focused = visualIndex === index;
              const label =
                typeof options.tabBarLabel === 'string'
                  ? options.tabBarLabel
                  : options.title ?? route.name;

              return (
                <BottomTabItem
                  key={route.key}
                  index={index}
                  routeKey={route.key}
                  focused={focused}
                  label={label}
                  accessibilityLabel={options.tabBarAccessibilityLabel}
                  testID={options.tabBarButtonTestID}
                  renderIcon={options.tabBarIcon}
                  activeIndex={activeIndex}
                  onSelectIndex={handleSelectIndex}
                  onLongPressRoute={handleLongPressRoute}
                />
              );
            })}
          </Animated.View>
        </GestureDetector>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: 'transparent',
    paddingHorizontal: 8,
    paddingTop: 8,
  },
  glass: {
    minHeight: 66,
    borderRadius: 28,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.36)',
    shadowColor: '#D92D8A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 12,
  },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: TAB_ROW_INSET,
    position: 'relative',
  },
  activePill: {
    position: 'absolute',
    left: TAB_ROW_INSET,
    top: 4,
    bottom: 4,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: 'rgba(18, 6, 32, 0.56)',
    borderWidth: 1,
    borderColor: 'rgba(255, 166, 214, 0.58)',
  },
  pillTopSheen: {
    position: 'absolute',
    top: 0,
    left: 12,
    right: 12,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 224, 240, 0.78)',
  },
  pillBottomGlow: {
    position: 'absolute',
    bottom: 2,
    alignSelf: 'center',
    width: 14,
    height: 2,
    borderRadius: 1,
    backgroundColor: '#FF72B6',
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 0,
    borderRadius: 19,
    zIndex: 1,
  },
  tabInner: {
    maxWidth: '100%',
    paddingHorizontal: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  pressed: {
    opacity: 0.85,
  },
  label: {
    maxWidth: '100%',
    fontSize: 8.8,
    lineHeight: 11,
    letterSpacing: -0.15,
    fontWeight: '600',
  },
  labelFocused: {
    fontWeight: '700',
  },
  topHighlight: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 1,
    backgroundColor: 'rgba(255, 226, 242, 0.45)',
  },
});
