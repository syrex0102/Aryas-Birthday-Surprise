import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useNavigation } from 'expo-router';

/**
 * Ensures inactive tab scenes are completely unpainted/hidden with display: 'none'
 * on all platforms (Android, iOS, Web). This eliminates screen bleeding and overlapping
 * when tabs have transparent backgrounds and improves low-end device performance.
 */
export default function TabScene({ children }: { children: React.ReactNode }) {
  const navigation = useNavigation();
  const [focused, setFocused] = useState(() => navigation.isFocused());

  useEffect(() => {
    const unsubFocus = navigation.addListener('focus', () => setFocused(true));
    const unsubBlur = navigation.addListener('blur', () => setFocused(false));
    return () => {
      unsubFocus();
      unsubBlur();
    };
  }, [navigation]);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => {
        setFocused(false);
      };
    }, []),
  );

  return (
    <View
      style={[styles.container, { display: focused ? 'flex' : 'none' }]}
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
