import React, { useCallback, useRef } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type AccessibilityActionEvent,
} from 'react-native';
import { Tabs } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];
type TabBarIconRenderer = NonNullable<TabBarProps['descriptors'][string]['options']['tabBarIcon']>;

const ACTIVE_COLOR = '#FFF5FA';
const INACTIVE_COLOR = 'rgba(220, 198, 232, 0.72)';
const HAPTIC_COOLDOWN_MS = 45;

// Active pill renders directly from the authoritative `focused` boolean with zero
// Reanimated shared values and zero hardware-texture caching, so the pill can
// NEVER lag behind or get stuck on the wrong tab on low-end Android devices.
const BottomTabItem = React.memo(
  function BottomTabItem({
    index,
    focused,
    compact,
    iconSize,
    isLowTier,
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
    compact: boolean;
    iconSize: number;
    isLowTier: boolean;
    label: string;
    accessibilityLabel?: string;
    testID?: string;
    renderIcon?: TabBarIconRenderer;
    onSelectIndex: (index: number) => void;
    onLongPressRoute: (routeKey: string) => void;
    routeKey: string;
  }) {
    const color = focused ? ACTIVE_COLOR : INACTIVE_COLOR;
    const iconElement = renderIcon?.({ focused, color, size: iconSize });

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
        delayLongPress={420}
        hitSlop={{ top: 6, bottom: 8, left: 0, right: 0 }}
        android_disableSound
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
        style={({ pressed }) => [
          styles.tab,
          pressed && !focused && styles.pressedTab,
        ]}
      >
        <View
          style={[
            styles.tabPill,
            focused && (isLowTier ? styles.tabPillActiveLow : styles.tabPillActive),
          ]}
        >
          {focused && <View pointerEvents="none" style={styles.activeTopGlow} />}
          <View style={styles.iconSlot}>{iconElement}</View>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.06}
            style={[
              styles.label,
              compact && styles.labelCompact,
              focused ? styles.labelFocused : styles.labelInactive,
            ]}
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
    prev.compact === next.compact &&
    prev.iconSize === next.iconSize &&
    prev.isLowTier === next.isLowTier &&
    prev.label === next.label &&
    prev.accessibilityLabel === next.accessibilityLabel &&
    prev.testID === next.testID &&
    prev.routeKey === next.routeKey,
);

export default function BottomNavigation({ state, descriptors, navigation }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const { width: viewportWidth } = useWindowDimensions();
  const { tier } = useAdaptivePerformance();
  const isLowTier = Platform.OS === 'android' && tier === 'low';
  const compact = viewportWidth < 372;
  const iconSize = compact ? 18 : 19;

  const stateRef = useRef(state);
  const navigationRef = useRef(navigation);
  const lastHapticAt = useRef(0);
  stateRef.current = state;
  navigationRef.current = navigation;

  const triggerTabHaptic = useCallback(() => {
    if (Platform.OS === 'web') return;
    const now = Date.now();
    if (now - lastHapticAt.current < HAPTIC_COOLDOWN_MS) return;
    lastHapticAt.current = now;
    void Haptics.selectionAsync().catch(() => undefined);
  }, []);

  const handleSelectIndex = useCallback(
    (index: number) => {
      const currentState = stateRef.current;
      const nav = navigationRef.current;
      const route = currentState.routes[index];
      if (!route) return;

      const event = nav.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });

      triggerTabHaptic();
      if (currentState.index === index || event.defaultPrevented) {
        return;
      }

      nav.navigate(route.name, route.params);
    },
    [triggerTabHaptic],
  );

  const handleLongPressRoute = useCallback((routeKey: string) => {
    navigationRef.current.emit({ type: 'tabLongPress', target: routeKey });
  }, []);

  const dockPaddingBottom = Math.max(insets.bottom, 10);

  return (
    <View
      style={[
        styles.container,
        compact && styles.containerCompact,
        { paddingBottom: dockPaddingBottom },
      ]}
    >
      <View style={[styles.dockOuter, !isLowTier && styles.dockShadow]}>
        {isLowTier ? (
          <View style={[styles.dockSurface, styles.dockSurfaceLow]}>
            <View style={styles.row}>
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
                    compact={compact}
                    iconSize={iconSize}
                    isLowTier={isLowTier}
                    label={label}
                    accessibilityLabel={options.tabBarAccessibilityLabel}
                    testID={options.tabBarButtonTestID}
                    renderIcon={options.tabBarIcon}
                    onSelectIndex={handleSelectIndex}
                    onLongPressRoute={handleLongPressRoute}
                  />
                );
              })}
            </View>
          </View>
        ) : (
          <LinearGradient
            colors={['rgba(34, 10, 56, 0.97)', 'rgba(16, 4, 30, 0.985)', 'rgba(10, 2, 20, 0.995)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.dockSurface}
          >
            <View style={styles.row}>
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
                    compact={compact}
                    iconSize={iconSize}
                    isLowTier={isLowTier}
                    label={label}
                    accessibilityLabel={options.tabBarAccessibilityLabel}
                    testID={options.tabBarButtonTestID}
                    renderIcon={options.tabBarIcon}
                    onSelectIndex={handleSelectIndex}
                    onLongPressRoute={handleLongPressRoute}
                  />
                );
              })}
            </View>
          </LinearGradient>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: 'transparent',
    paddingHorizontal: 8,
    paddingTop: 6,
  },
  containerCompact: {
    paddingHorizontal: 5,
  },
  dockOuter: {
    borderRadius: 28,
  },
  dockShadow: {
    shadowColor: '#D92D8A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 10,
  },
  dockSurface: {
    minHeight: 66,
    borderRadius: 28,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(244, 148, 202, 0.26)',
  },
  dockSurfaceLow: {
    backgroundColor: '#160526',
  },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 1,
  },
  pressedTab: {
    opacity: 0.72,
    transform: [{ scale: 0.94 }],
  },
  tabPill: {
    width: '100%',
    minHeight: 52,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2.5,
    paddingHorizontal: 1,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tabPillActive: {
    backgroundColor: 'rgba(232, 68, 152, 0.30)',
    borderColor: 'rgba(255, 204, 158, 0.42)',
    overflow: 'hidden',
  },
  tabPillActiveLow: {
    backgroundColor: 'rgba(232, 68, 152, 0.34)',
    borderColor: 'rgba(255, 168, 214, 0.42)',
    overflow: 'hidden',
  },
  activeTopGlow: {
    position: 'absolute',
    top: 0,
    width: 22,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: '#FFD99E',
  },
  iconSlot: {
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    maxWidth: '100%',
    fontSize: 9.2,
    lineHeight: 11,
    letterSpacing: -0.1,
  },
  labelCompact: {
    fontSize: 8.6,
    letterSpacing: -0.2,
  },
  labelFocused: {
    color: ACTIVE_COLOR,
    fontWeight: '700',
  },
  labelInactive: {
    color: INACTIVE_COLOR,
    fontWeight: '600',
  },
});
