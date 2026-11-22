import React, { useEffect } from 'react';
import { InteractionManager, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

const ACTIVE_COLOR = '#FF9FC4';
const INACTIVE_COLOR = '#C9B9CC';
const TAB_ROW_INSET = 4;
const PILL_TIMING = { duration: 160, easing: Easing.out(Easing.cubic) };

export default function BottomNavigation({ state, descriptors, navigation }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const galleryRoute = state.routes.find((route) => route.name === 'gallery');
  const activeIndex = useSharedValue(state.index);
  const tabWidth = useSharedValue(0);
  const pillStyle = useAnimatedStyle(() => ({
    width: tabWidth.value,
    transform: [{ translateX: tabWidth.value * activeIndex.value }],
    opacity: tabWidth.value > 0 ? 1 : 0,
  }));

  useEffect(() => {
    activeIndex.value = withTiming(state.index, PILL_TIMING);
  }, [activeIndex, state.index]);

  useEffect(() => {
    if (!galleryRoute) return;
    const task = InteractionManager.runAfterInteractions(() => {
      navigation.preload(galleryRoute.name);
    });
    return () => task.cancel();
  }, [galleryRoute?.name, navigation]);

  return (
    <View style={[styles.container, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      <View style={styles.glass}>
        <View pointerEvents="none" style={styles.topHighlight} />
        <View
          style={styles.row}
          onLayout={(event) => {
            const contentWidth = Math.max(
              0,
              event.nativeEvent.layout.width - TAB_ROW_INSET * 2,
            );
            tabWidth.value = contentWidth / state.routes.length;
          }}
        >
          <Animated.View pointerEvents="none" style={[styles.activePill, pillStyle]} />
          {state.routes.map((route, index) => {
            const { options } = descriptors[route.key];
            const focused = state.index === index;
            const label =
              typeof options.tabBarLabel === 'string'
                ? options.tabBarLabel
                : options.title ?? route.name;
            const color = focused ? ACTIVE_COLOR : INACTIVE_COLOR;

            return (
              <Pressable
                key={route.key}
                onPress={() => {
                  const event = navigation.emit({
                    type: 'tabPress',
                    target: route.key,
                    canPreventDefault: true,
                  });
                  if (!focused && !event.defaultPrevented) {
                    activeIndex.value = withTiming(index, PILL_TIMING);
                    navigation.navigate(route.name, route.params);
                  }
                }}
                onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
                testID={options.tabBarButtonTestID}
                android_ripple={
                  Platform.OS === 'android' ? { color: 'rgba(255,159,196,0.14)' } : undefined
                }
                style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
              >
                {options.tabBarIcon?.({ focused, color, size: 20 })}
                <Text numberOfLines={1} style={[styles.label, { color }]}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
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
    minHeight: 62,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: 'rgba(32, 16, 46, 0.92)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,220,238,0.32)',
  },
  row: {
    minHeight: 60,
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
    borderRadius: 20,
    backgroundColor: 'rgba(8, 4, 16, 0.46)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 1,
    borderRadius: 18,
    zIndex: 1,
  },
  pressed: {
    opacity: 0.72,
  },
  label: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '600',
  },
  topHighlight: {
    position: 'absolute',
    top: 0,
    left: 20,
    right: 20,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.55)',
  },
});
