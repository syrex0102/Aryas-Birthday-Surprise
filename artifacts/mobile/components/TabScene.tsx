import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useNavigation } from 'expo-router';

// Tab scenes are transparent, so on web the inactive ones would stay visible
// stacked under the active tab. Hide everything that isn't focused.
export default function TabScene({ children }: { children: React.ReactNode }) {
  const navigation = useNavigation();
  const [focused, setFocused] = useState(() => navigation.isFocused());

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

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
