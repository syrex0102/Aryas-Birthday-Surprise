import React, { useCallback, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from 'expo-router';

/**
 * Provides synchronous screen focus state without triggering a second
 * useFocusEffect -> setState commit on tab changes.
 */
export function useScreenFocused(): boolean {
  const navigation = useNavigation();
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const unsubscribeFocus = navigation.addListener('focus', onStoreChange);
      const unsubscribeBlur = navigation.addListener('blur', onStoreChange);
      return () => {
        unsubscribeFocus();
        unsubscribeBlur();
      };
    },
    [navigation],
  );
  const getSnapshot = useCallback(() => navigation.isFocused(), [navigation]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/**
 * Lightweight tab scene wrapper. BottomTabView/Screen already manages
 * inactive scene visibility synchronously during navigation commits, so
 * duplicating display:'none' via useFocusEffect + setState is avoided to
 * prevent extra React commits and Yoga relayouts during rapid tab switches.
 */
export default function TabScene({ children }: { children: React.ReactNode }) {
  const focused = useScreenFocused();

  return (
    <View
      style={styles.container}
      pointerEvents={focused ? 'auto' : 'none'}
      accessibilityElementsHidden={!focused}
      importantForAccessibility={focused ? 'auto' : 'no-hide-descendants'}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
