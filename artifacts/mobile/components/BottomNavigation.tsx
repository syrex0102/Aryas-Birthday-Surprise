import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
  type ScrollViewInstance,
} from 'react-native';
import { Tabs } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import {
  computeAutoCenterScrollX,
  resolveBottomDockLayout,
} from '@/services/navigation/bottomDockLayout';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];
type TabBarIconRenderer = NonNullable<TabBarProps['descriptors'][string]['options']['tabBarIcon']>;

const HAPTIC_COOLDOWN_MS = 35;

// Active pill renders directly from the authoritative `focused` boolean with zero
// Reanimated shared values and zero hardware-texture caching, so the pill can
// NEVER lag behind or get stuck on the wrong tab on low-end Android devices.
const BottomTabItem = React.memo(
  function BottomTabItem({
    index,
    focused,
    itemWidth,
    iconSize,
    labelFontSize,
    labelLineHeight,
    activeColor,
    inactiveColor,
    pillBg,
    pillBorder,
    topGlowColor,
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
    itemWidth?: number;
    iconSize: number;
    labelFontSize: number;
    labelLineHeight: number;
    activeColor: string;
    inactiveColor: string;
    pillBg: string;
    pillBorder: string;
    topGlowColor: string;
    label: string;
    accessibilityLabel?: string;
    testID?: string;
    renderIcon?: TabBarIconRenderer;
    onSelectIndex: (index: number) => void;
    onLongPressRoute: (routeKey: string) => void;
    routeKey: string;
  }) {
    const color = focused ? activeColor : inactiveColor;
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
          itemWidth !== undefined
            ? { width: itemWidth, flexGrow: 0, flexShrink: 0 }
            : styles.tabFixed,
          WEB_TOUCH_STYLE,
          pressed && !focused && styles.pressedTab,
        ]}
      >
        <View
          style={[
            styles.tabPill,
            focused && {
              backgroundColor: pillBg,
              borderColor: pillBorder,
              overflow: 'hidden',
            },
          ]}
        >
          {focused && <View pointerEvents="none" style={[styles.activeTopGlow, { backgroundColor: topGlowColor }]} />}
          <View style={styles.iconSlot}>{iconElement}</View>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.78}
            maxFontSizeMultiplier={1.06}
            style={[
              styles.label,
              {
                fontSize: labelFontSize,
                lineHeight: labelLineHeight,
                color,
                fontWeight: focused ? '700' : '600',
              },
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
    prev.itemWidth === next.itemWidth &&
    prev.iconSize === next.iconSize &&
    prev.labelFontSize === next.labelFontSize &&
    prev.labelLineHeight === next.labelLineHeight &&
    prev.activeColor === next.activeColor &&
    prev.inactiveColor === next.inactiveColor &&
    prev.pillBg === next.pillBg &&
    prev.pillBorder === next.pillBorder &&
    prev.topGlowColor === next.topGlowColor &&
    prev.label === next.label &&
    prev.accessibilityLabel === next.accessibilityLabel &&
    prev.testID === next.testID &&
    prev.routeKey === next.routeKey,
);

const WEB_TOUCH_STYLE: any = Platform.OS === 'web'
  ? {
      touchAction: 'manipulation',
      WebkitTapHighlightColor: 'transparent',
      userSelect: 'none',
    }
  : null;

const WEB_SCROLL_BAR_STYLE: any = Platform.OS === 'web'
  ? {
      scrollbarWidth: 'none',
      msOverflowStyle: 'none',
      overscrollBehaviorX: 'contain',
      WebkitOverflowScrolling: 'touch',
    }
  : null;

export default function BottomNavigation({
  state,
  descriptors,
  emitter,
  navigateToTab,
}: TabBarProps) {
  const insets = useSafeAreaInsets();
  const { width: viewportWidth, fontScale } = useWindowDimensions();
  const { tier } = useAdaptivePerformance();
  const theme = useSanctuaryTheme();
  const isLowTier = Platform.OS === 'android' && tier === 'low';
  const dockLayout = resolveBottomDockLayout(viewportWidth, state.routes.length, fontScale);
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const [scrollContainerWidth, setScrollContainerWidth] = useState(
    Math.max(240, viewportWidth - dockLayout.horizontalGutter * 2),
  );

  const stateRef = useRef(state);
  const emitterRef = useRef(emitter);
  const navigateToTabRef = useRef(navigateToTab);
  const lastHapticAt = useRef(0);
  stateRef.current = state;
  emitterRef.current = emitter;
  navigateToTabRef.current = navigateToTab;

  useEffect(() => {
    if (dockLayout.mode !== 'scrollable' || !dockLayout.itemWidth) return;
    const targetX = computeAutoCenterScrollX({
      activeIndex: state.index,
      itemWidth: dockLayout.itemWidth,
      containerWidth: scrollContainerWidth,
      totalItems: state.routes.length,
      horizontalPadding: 6,
    });
    const raf = requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ x: targetX, animated: !isLowTier });
    });
    return () => cancelAnimationFrame(raf);
  }, [
    dockLayout.itemWidth,
    dockLayout.mode,
    isLowTier,
    scrollContainerWidth,
    state.index,
    state.routes.length,
  ]);

  const handleScrollContainerLayout = useCallback((event: LayoutChangeEvent) => {
    const nextWidth = Math.round(event.nativeEvent.layout.width);
    if (nextWidth > 0) {
      setScrollContainerWidth((prev) => (prev === nextWidth ? prev : nextWidth));
    }
  }, []);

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
      const route = currentState.routes[index];
      if (!route) return;

      const event = emitterRef.current.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });

      triggerTabHaptic();
      if (currentState.index === index || event.defaultPrevented) {
        return;
      }

      navigateToTabRef.current(route.key);
    },
    [triggerTabHaptic],
  );

  const handleLongPressRoute = useCallback((routeKey: string) => {
    emitterRef.current.emit({ type: 'tabLongPress', target: routeKey });
  }, []);

  const dockPaddingBottom = Math.max(insets.bottom, 8);
  const topGlowColor = theme.isLight ? 'rgba(255,255,255,0.78)' : '#FFD99E';
  const pillActiveBg = theme.isLight ? theme.accentGradient[0] : theme.bottomNavActivePillBg;
  const pillActiveBorder = theme.isLight ? theme.accentSecondary : theme.bottomNavActivePillBorder;
  const activeColor = theme.isLight ? theme.textOnAccent : theme.bottomNavActiveText;
  const inactiveColor = theme.bottomNavInactiveText;
  const edgeFadeSolid = theme.isLight
    ? 'rgba(255, 255, 255, 0.55)'
    : 'rgba(18, 4, 32, 0.55)';
  const edgeFadeTransparent = theme.isLight ? 'rgba(255, 255, 255, 0)' : 'rgba(18, 4, 32, 0)';

  const items = state.routes.map((route, index) => {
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
        itemWidth={dockLayout.itemWidth}
        iconSize={dockLayout.iconSize}
        labelFontSize={dockLayout.labelFontSize}
        labelLineHeight={dockLayout.labelLineHeight}
        activeColor={activeColor}
        inactiveColor={inactiveColor}
        pillBg={pillActiveBg}
        pillBorder={pillActiveBorder}
        topGlowColor={topGlowColor}
        label={label}
        accessibilityLabel={options.tabBarAccessibilityLabel}
        testID={options.tabBarButtonTestID}
        renderIcon={options.tabBarIcon}
        onSelectIndex={handleSelectIndex}
        onLongPressRoute={handleLongPressRoute}
      />
    );
  });

  const innerContent =
    dockLayout.mode === 'scrollable' ? (
      <View style={styles.scrollWrap} onLayout={handleScrollContainerLayout}>
        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          bounces={false}
          overScrollMode="never"
          decelerationRate="fast"
          snapToInterval={dockLayout.itemWidth}
          snapToAlignment="center"
          scrollEventThrottle={16}
          style={[styles.scrollView, WEB_SCROLL_BAR_STYLE]}
          contentContainerStyle={[styles.scrollRow, { minHeight: dockLayout.dockHeight }]}
        >
          {items}
        </ScrollView>
        {dockLayout.showEdgeFades && (
          <>
            <LinearGradient
              pointerEvents="none"
              colors={[edgeFadeSolid, edgeFadeTransparent]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={[styles.edgeFade, styles.edgeFadeLeft]}
            />
            <LinearGradient
              pointerEvents="none"
              colors={[edgeFadeTransparent, edgeFadeSolid]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={[styles.edgeFade, styles.edgeFadeRight]}
            />
          </>
        )}
      </View>
    ) : (
      <View style={[styles.row, { minHeight: dockLayout.dockHeight }]}>{items}</View>
    );

  return (
    <View
      style={[
        styles.container,
        {
          paddingHorizontal: dockLayout.horizontalGutter,
          paddingBottom: dockPaddingBottom,
        },
      ]}
    >
      <View style={[styles.dockOuter, !isLowTier && styles.dockShadow, !isLowTier && { shadowColor: theme.accentPrimary }]}>
        {isLowTier ? (
          <View
            style={[
              styles.dockSurface,
              {
                minHeight: dockLayout.dockHeight,
                backgroundColor: theme.surfaceNav,
                borderColor: theme.surfaceNavBorder,
              },
            ]}
          >
            {innerContent}
          </View>
        ) : (
          <LinearGradient
            colors={theme.bottomDockGradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[
              styles.dockSurface,
              {
                minHeight: dockLayout.dockHeight,
                borderColor: theme.surfaceNavBorder,
              },
            ]}
          >
            <View
              pointerEvents="none"
              style={[
                styles.dockTopSheen,
                {
                  backgroundColor: theme.isLight
                    ? 'rgba(255, 255, 255, 0.72)'
                    : 'rgba(255, 220, 242, 0.16)',
                },
              ]}
            />
            {innerContent}
          </LinearGradient>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: 'transparent',
    paddingTop: 4,
  },
  dockOuter: {
    borderRadius: 28,
  },
  dockShadow: {
    shadowColor: '#D92D8A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 8,
  },
  dockSurface: {
    minHeight: 60,
    borderRadius: 28,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(244, 148, 202, 0.26)',
  },
  dockTopSheen: {
    position: 'absolute',
    top: 0,
    left: 28,
    right: 28,
    height: 1,
    zIndex: 2,
  },
  scrollWrap: {
    position: 'relative',
    width: '100%',
  },
  scrollView: {
    width: '100%',
  },
  scrollRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  edgeFade: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    width: 10,
    zIndex: 4,
  },
  edgeFadeLeft: {
    left: 0,
  },
  edgeFadeRight: {
    right: 0,
  },
  row: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 3,
    paddingVertical: 4,
  },
  tab: {
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 1,
  },
  tabFixed: {
    flex: 1,
    minWidth: 0,
  },
  pressedTab: {
    opacity: 0.82,
    transform: [{ scale: 0.94 }],
  },
  tabPill: {
    width: '100%',
    height: 48,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 1,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  activeTopGlow: {
    position: 'absolute',
    top: 0,
    width: 22,
    height: 2,
    borderRadius: 2,
  },
  iconSlot: {
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    maxWidth: '100%',
    textAlign: 'center',
    letterSpacing: -0.1,
  },
});
