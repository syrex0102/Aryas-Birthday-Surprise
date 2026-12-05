import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

const ACTIVE_COLOR = '#FFA6CA';
const INACTIVE_COLOR = '#CEBBD4';
const TAB_ROW_INSET = 4;
const PILL_TIMING = { duration: 105, easing: Easing.out(Easing.cubic) };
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
        transform: [
          { translateY: -1.5 * closeness },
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

  const stateRef = useRef(state);
  const navigationRef = useRef(navigation);
  stateRef.current = state;
  navigationRef.current = navigation;

  const pendingTargetRef = useRef<number | null>(null);
  const pendingClearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduledNavRef = useRef<number | null>(null);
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
    if (pendingTargetRef.current !== null) {
      if (pendingTargetRef.current === state.index) {
        pendingTargetRef.current = null;
        if (pendingClearTimer.current) {
          clearTimeout(pendingClearTimer.current);
          pendingClearTimer.current = null;
        }
        setVisualIndex(state.index);
      }
      return;
    }
    setVisualIndex(state.index);
    activeIndex.value = withTiming(state.index, PILL_TIMING);
  }, [activeIndex, state.index]);

  useEffect(
    () => () => {
      if (pendingClearTimer.current) clearTimeout(pendingClearTimer.current);
      if (scheduledNavRef.current !== null) cancelAnimationFrame(scheduledNavRef.current);
    },
    [],
  );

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

      if (pendingTargetRef.current === index && currentState.index === index) {
        return;
      }

      setVisualIndex(index);

      const event = nav.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });

      if (event.defaultPrevented) {
        pendingTargetRef.current = null;
        if (pendingClearTimer.current) {
          clearTimeout(pendingClearTimer.current);
          pendingClearTimer.current = null;
        }
        if (scheduledNavRef.current !== null) {
          cancelAnimationFrame(scheduledNavRef.current);
          scheduledNavRef.current = null;
        }
        setVisualIndex(currentState.index);
        activeIndex.value = withTiming(currentState.index, PILL_TIMING);
        return;
      }

      if (currentState.index !== index || pendingTargetRef.current !== null) {
        pendingTargetRef.current = index;
        if (pendingClearTimer.current) clearTimeout(pendingClearTimer.current);
        pendingClearTimer.current = setTimeout(() => {
          pendingClearTimer.current = null;
          if (pendingTargetRef.current !== null) {
            pendingTargetRef.current = null;
            const committedIndex = stateRef.current.index;
            setVisualIndex(committedIndex);
            activeIndex.value = withTiming(committedIndex, PILL_TIMING);
          }
        }, 350);

        if (scheduledNavRef.current !== null) {
          cancelAnimationFrame(scheduledNavRef.current);
        }
        const targetRoute = route;
        // Let the UI-thread pill glide begin cleanly on the very first frame before React mounts the tab.
        scheduledNavRef.current = requestAnimationFrame(() => {
          scheduledNavRef.current = null;
          startTransition(() => {
            navigationRef.current.navigate(targetRoute.name, targetRoute.params);
          });
        });
      }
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
      .activeOffsetX([-18, 18])
      .failOffsetY([-12, 12])
      .onStart(() => {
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
      .onEnd((event) => {
        const width = tabWidth.value;
        if (width <= 0) return;
        const velocityBias = Math.max(-0.45, Math.min(0.45, event.velocityX / 2400));
        const targetIndex = Math.max(
          0,
          Math.min(routeCount - 1, Math.round(activeIndex.value + velocityBias)),
        );
        activeIndex.value = withTiming(targetIndex, PILL_TIMING);
        runOnJS(handleSelectFromGesture)(targetIndex);
      });

    if (Platform.OS === 'web') {
      return panGesture;
    }

    const tapGesture = Gesture.Tap()
      .maxDistance(14)
      .maxDuration(250)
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
  }, [activeIndex, dragStartIndex, handleSelectFromGesture, lastHapticIndex, routeCount, tabWidth, triggerTabHaptic]);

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
    <View style={[styles.container, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      <View style={styles.glass}>
        <View pointerEvents="none" style={styles.topHighlight} />
        <GestureDetector gesture={barGesture}>
          <Animated.View style={styles.row} onLayout={handleRowLayout}>
            {pillWidth > 0 && (
              <Animated.View pointerEvents="none" style={[styles.activePill, { width: pillWidth }, pillStyle]}>
                <LinearGradient
                  colors={['rgba(255, 118, 186, 0.24)', 'rgba(28, 8, 46, 0.56)']}
                  start={{ x: 0.5, y: 0 }}
                  end={{ x: 0.5, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <View pointerEvents="none" style={styles.pillTopSheen} />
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
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: 'transparent',
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  glass: {
    minHeight: 64,
    borderRadius: 26,
    overflow: 'hidden',
    backgroundColor: 'rgba(28, 12, 42, 0.94)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 200, 230, 0.34)',
  },
  row: {
    minHeight: 62,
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
    borderRadius: 21,
    overflow: 'hidden',
    backgroundColor: 'rgba(18, 6, 32, 0.56)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 190, 224, 0.36)',
  },
  pillTopSheen: {
    position: 'absolute',
    top: 0,
    left: 14,
    right: 14,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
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
    fontSize: 9.2,
    lineHeight: 12,
    letterSpacing: -0.15,
    fontWeight: '600',
  },
  labelFocused: {
    fontWeight: '700',
  },
  topHighlight: {
    position: 'absolute',
    top: 0,
    left: 22,
    right: 22,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.58)',
  },
});
