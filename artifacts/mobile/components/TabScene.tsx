import React, { useCallback, useState } from 'react';
import { Platform, View } from 'react-native';
import { useFocusEffect, useNavigation } from 'expo-router';

// Transparent tab scenes stack on web; native tab navigators manage visibility themselves.
export default function TabScene({ children }: { children: React.ReactNode }) {
  const navigation = useNavigation();
  const [focused, setFocused] = useState(() => navigation.isFocused());

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'web') return;
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  if (Platform.OS !== 'web') return <>{children}</>;

  return (
    <View
      style={{ flex: 1, display: focused ? 'flex' : 'none' }}
      pointerEvents={focused ? 'auto' : 'none'}
      accessibilityElementsHidden={!focused}
      importantForAccessibility={focused ? 'auto' : 'no-hide-descendants'}
    >
      {children}
    </View>
  );
}
