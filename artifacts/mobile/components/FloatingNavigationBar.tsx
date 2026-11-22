import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

const ACTIVE_COLOR = '#FFE0EF';
const INACTIVE_COLOR = '#C5B8CC';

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
              <View style={[styles.icon, isActive && styles.activeIconGlow]}>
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
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  bar: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: '#21152A',
    elevation: 3,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 62,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 1,
    borderRadius: 15,
  },
  icon: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 15,
  },
  activeIconGlow: {
    backgroundColor: 'rgba(255,224,239,0.12)',
    borderColor: 'rgba(255,224,239,0.22)',
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#FFB6D7',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 5,
    elevation: 3,
  },
  pressed: {
    opacity: 0.72,
  },
  label: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '500',
  },
  activeLabel: {
    fontWeight: '700',
  },
});
