import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

const ACTIVE_COLOR = '#FFE9F3';
const INACTIVE_COLOR = '#D8C8DB';
const ROW_INSET = 9;
const PILL_INSET = 3;
const PILL_SPRING = { damping: 24, stiffness: 340, mass: 0.42 };

export default function LiquidNavigationBar({ state, descriptors, navigation }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const pillIndex = useSharedValue(state.index);
  const segmentWidth = useSharedValue(0);
  const [settledIndex, setSettledIndex] = useState(state.index);
  const requestedIndex = useRef<number | null>(null);
  const pillTargetIndex = useRef(state.index);

  const commitSettledIndex = useCallback((index: number) => {
    if (pillTargetIndex.current === index) setSettledIndex(index);
  }, []);

  const animatePillToIndex = useCallback((index: number) => {
    pillTargetIndex.current = index;
    pillIndex.value = withSpring(index, PILL_SPRING, (finished) => {
      if (finished) runOnJS(commitSettledIndex)(index);
    });
  }, [commitSettledIndex, pillIndex]);

  useEffect(() => {
    if (requestedIndex.current !== null) {
      if (requestedIndex.current === state.index) requestedIndex.current = null;
      return;
    }
    if (pillTargetIndex.current !== state.index) animatePillToIndex(state.index);
  }, [animatePillToIndex, state.index]);

  const pillStyle = useAnimatedStyle(() => ({
    width: Math.max(0, segmentWidth.value - PILL_INSET * 2),
    transform: [{ translateX: segmentWidth.value * pillIndex.value }],
    opacity: segmentWidth.value > 0 ? 1 : 0,
  }));

  const handleTabPress = useCallback((index: number, routeName: string, params: object | undefined) => {
    if (requestedIndex.current === index) return;
    if (state.index === index && requestedIndex.current === null) return;

    requestedIndex.current = index;
    animatePillToIndex(index);
    navigation.navigate(routeName, params);
  }, [animatePillToIndex, navigation, state.index]);

  return (
    <View style={[styles.container, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      <View style={styles.shell}>
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(255,255,255,0.17)', 'rgba(255,255,255,0.07)', 'rgba(22,8,34,0.78)']}
          locations={[0, 0.3, 1]}
          start={{ x: 0.15, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View pointerEvents="none" style={styles.shellHighlight} />
        <View
          style={styles.row}
          onLayout={(event) => {
            const width = Math.max(0, event.nativeEvent.layout.width - ROW_INSET * 2);
            segmentWidth.value = width / state.routes.length;
          }}
        >
          <Animated.View pointerEvents="none" style={[styles.pill, pillStyle]}>
            <LinearGradient
              colors={['rgba(255,255,255,0.34)', 'rgba(255,172,211,0.22)', 'rgba(247,89,164,0.12)']}
              locations={[0, 0.42, 1]}
              start={{ x: 0.25, y: 0 }}
              end={{ x: 0.8, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <View pointerEvents="none" style={styles.pillSheen} />
          </Animated.View>

          {state.routes.map((route, index) => {
            const { options } = descriptors[route.key];
            const isSettled = settledIndex === index;
            const label =
              typeof options.tabBarLabel === 'string'
                ? options.tabBarLabel
                : options.title ?? route.name;
            const color = isSettled ? ACTIVE_COLOR : INACTIVE_COLOR;

            return (
              <Pressable
                key={route.key}
                onPress={() => {
                  const event = navigation.emit({
                    type: 'tabPress',
                    target: route.key,
                    canPreventDefault: true,
                  });
                  if (!event.defaultPrevented) {
                    handleTabPress(index, route.name, route.params);
                  }
                }}
                onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
                accessibilityRole="tab"
                accessibilityState={{ selected: state.index === index }}
                accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
                testID={options.tabBarButtonTestID}
                android_ripple={
                  Platform.OS === 'android' ? { color: 'rgba(255,210,232,0.14)', borderless: false } : undefined
                }
                style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
              >
                {options.tabBarIcon?.({ focused: isSettled, color, size: 20 })}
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
    paddingTop: 7,
  },
  shell: {
    minHeight: 72,
    borderRadius: 36,
    overflow: 'hidden',
    backgroundColor: 'rgba(32,16,46,0.94)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,238,248,0.42)',
  },
  shellHighlight: {
    position: 'absolute',
    top: 1,
    left: 28,
    right: 28,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.76)',
  },
  row: {
    minHeight: 70,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: ROW_INSET,
    position: 'relative',
  },
  pill: {
    position: 'absolute',
    left: ROW_INSET + PILL_INSET,
    top: 5,
    bottom: 5,
    borderRadius: 31,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.56)',
    backgroundColor: 'rgba(255,155,201,0.13)',
  },
  pillSheen: {
    position: 'absolute',
    top: 1,
    left: 14,
    right: 14,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.9)',
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 1,
    borderRadius: 28,
    zIndex: 1,
  },
  pressed: {
    opacity: 0.8,
  },
  label: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '700',
  },
});
