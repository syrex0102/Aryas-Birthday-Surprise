import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type AccessibilityActionEvent } from 'react-native';
import { Tabs } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];
type TabBarIconRenderer = NonNullable<TabBarProps['descriptors'][string]['options']['tabBarIcon']>;

const ACTIVE_COLOR = '#FFF1F8';
const INACTIVE_COLOR = 'rgba(220, 198, 232, 0.78)';
const TAB_ROW_INSET = 4;
const PILL_TIMING = { duration: 140, easing: Easing.out(Easing.cubic) };
const HAPTIC_COOLDOWN_MS = 60;

// Tab items render a plain View: only the single active pill animates on the
// UI thread, so tapping a tab never runs per-frame animation work for every
// tab label and icon.
const BottomTabItem = React.memo(
  function BottomTabItem({
    index,
    focused,
    label,
    accessibilityLabel,
    testID,
    renderIcon,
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
    onSelectIndex: (index: number) => void;
    onLongPressRoute: (routeKey: string) => void;
    routeKey: string;
  }) {
    const color = focused ? ACTIVE_COLOR : INACTIVE_COLOR;
    const iconElement = renderIcon?.({ focused, color, size: 20 });

    const handlePress = useCallback(() => {
      onSelectIndex(index);
    }, [index, onSelectIndex]);

    const handleLongPress = useCallback(() => {
      onLongPressRoute(routeKey);
    }, [onLongPressRoute, routeKey]);

    return (
      <Pressable
        onPress={handlePress}
        onLongPress={handleLongPress}
        delayLongPress={380}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={(event: AccessibilityActionEvent) => {
          if (event.nativeEvent.actionName === 'activate') {
            handlePress();
          }
        }}
        testID={testID}
        style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
      >
        <View style={[styles.tabInner, focused && styles.tabInnerFocused]}>
          {iconElement}
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.1}
            style={[styles.label, focused && styles.labelFocused, { color }]}
          >
            {label}
          </Text>
        </View>
      </Pressable>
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
  const [pillWidth, setPillWidth] = useState(0);

  const activeIndex = useSharedValue(state.index);
  const selectedIndex = useSharedValue(state.index);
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
    selectedIndex.value = state.index;
    if (!isDragging.value && Math.round(activeIndex.value) !== state.index) {
      activeIndex.value = withTiming(state.index, PILL_TIMING);
    }
  }, [activeIndex, isDragging, selectedIndex, state.index]);

  const handleSelectIndex = useCallback(
    (index: number, animatePill = true) => {
      const currentState = stateRef.current;
      const nav = navigationRef.current;
      const route = currentState.routes[index];
      if (!route) return;

      triggerTabHaptic();

      if (currentState.index === index) {
        return;
      }

      if (animatePill) {
        selectedIndex.value = index;
        activeIndex.value = withTiming(index, PILL_TIMING);
      }

      const event = nav.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });

      if (event.defaultPrevented) {
        selectedIndex.value = currentState.index;
        activeIndex.value = withTiming(currentState.index, PILL_TIMING);
        return;
      }

      nav.navigate(route.name, route.params);
    },
    [activeIndex, selectedIndex, triggerTabHaptic],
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
    return Gesture.Pan()
      // Require a clear horizontal drag so a normal tab tap (with small finger
      // jitter) never activates the swipe gesture and sends the user to the
      // wrong tab.
      .activeOffsetX([-24, 24])
      .failOffsetY([-24, 24])
      .onStart(() => {
        isDragging.value = true;
        dragStartIndex.value = selectedIndex.value;
        lastHapticIndex.value = Math.round(selectedIndex.value);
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
        const startIndex = Math.round(dragStartIndex.value);
        const targetIndex = Math.max(0, Math.min(routeCount - 1, Math.round(activeIndex.value)));
        isDragging.value = false;
        if (targetIndex !== startIndex) {
          activeIndex.value = withTiming(targetIndex, PILL_TIMING);
          runOnJS(handleSelectFromGesture)(targetIndex);
        } else {
          // Not enough movement to change tabs: snap the pill back to the
          // real selected tab and do not navigate at all.
          activeIndex.value = withTiming(selectedIndex.value, PILL_TIMING);
        }
      })
      .onFinalize(() => {
        isDragging.value = false;
      });
  }, [
    activeIndex,
    dragStartIndex,
    handleSelectFromGesture,
    isDragging,
    lastHapticIndex,
    routeCount,
    selectedIndex,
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
              <Animated.View
                pointerEvents="none"
                renderToHardwareTextureAndroid
                style={[styles.activePill, { width: pillWidth }, pillStyle]}
              />
            )}
            {state.routes.map((route, index) => {
              const { options } = descriptors[route.key];
              const focused = state.index === index;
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
    backgroundColor: 'rgba(255, 92, 170, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(255, 166, 214, 0.62)',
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
  tabInnerFocused: {
    transform: [{ translateY: -1 }, { scale: 1.04 }],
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
