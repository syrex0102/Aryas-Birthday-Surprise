import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

const ACTIVE_COLOR = '#FFE6F1';
const INACTIVE_COLOR = '#BDAFC5';

export default function FloatingNavigationBar({ state, descriptors, navigation }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const [activeIndex, setActiveIndex] = useState(state.index);
  const requestedIndex = useRef<number | null>(null);

  useEffect(() => {
    if (requestedIndex.current !== null) {
      if (requestedIndex.current === state.index) requestedIndex.current = null;
      return;
    }
    setActiveIndex(state.index);
  }, [state.index]);

  return (
    <View style={[styles.container, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      <View style={styles.bar}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const isActive = activeIndex === index;
          const label =
            typeof options.tabBarLabel === 'string'
              ? options.tabBarLabel
              : options.title ?? route.name;
          const color = isActive ? ACTIVE_COLOR : INACTIVE_COLOR;

          return (
            <Pressable
              key={route.key}
              onPress={() => {
                const event = navigation.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
                if (event.defaultPrevented) return;

                if (state.index === index && requestedIndex.current === null) {
                  setActiveIndex(index);
                  return;
                }

                requestedIndex.current = state.index === index ? null : index;
                setActiveIndex(index);
                navigation.navigate(route.name, route.params);
              }}
              onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
              testID={options.tabBarButtonTestID}
              android_ripple={
                Platform.OS === 'android' ? { color: 'rgba(255,255,255,0.12)', borderless: false } : undefined
              }
              style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
            >
              <View style={styles.icon}>
                {isActive && (
                  <>
                    <View pointerEvents="none" style={styles.activeIconHalo} />
                    <View pointerEvents="none" style={styles.activeIconGlow} />
                  </>
                )}
                {options.tabBarIcon?.({ focused: isActive, color, size: 20 })}
              </View>
              <Text numberOfLines={1} style={[styles.label, { color }, isActive && styles.activeLabel]}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: 'transparent',
    paddingHorizontal: 15,
    paddingTop: 7,
  },
  bar: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 19,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,239,248,0.16)',
    backgroundColor: '#24192D',
    elevation: 4,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 64,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 1,
    borderRadius: 17,
  },
  icon: {
    position: 'relative',
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
  },
  activeIconGlow: {
    position: 'absolute',
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,184,215,0.15)',
    borderColor: 'rgba(255,222,239,0.34)',
    borderWidth: StyleSheet.hairlineWidth,
  },
  activeIconHalo: {
    position: 'absolute',
    top: -3,
    left: -3,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,159,200,0.10)',
  },
  pressed: {
    opacity: 0.76,
  },
  label: {
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: '500',
    letterSpacing: 0.1,
  },
  activeLabel: {
    fontWeight: '700',
  },
});
