import React, { useCallback, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppIcon from '@/components/AppIcon';
import AmbientBackdrop from '@/components/AmbientBackdrop';
import BottomNavigation from '@/components/BottomNavigation';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';

function LockedLandingScreen() {
  const { activateHiddenAccess } = usePrivateAccess();
  const taps = useRef({ count: 0, lastAt: 0 });

  const handleTap = useCallback(() => {
    const now = Date.now();
    const previous = taps.current;
    const count = now - previous.lastAt > 1800 ? 1 : previous.count + 1;
    taps.current = { count, lastAt: now };
    if (count < 7) return;
    taps.current = { count: 0, lastAt: 0 };
    void activateHiddenAccess();
  }, [activateHiddenAccess]);

  return (
    <SafeAreaView style={styles.lockedRoot}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Arya"
        onPress={handleTap}
        style={styles.lockedTarget}
      >
        <Text style={styles.lockedName}>Arya</Text>
      </Pressable>
    </SafeAreaView>
  );
}

export default function TabLayout() {
  const { unlocked } = usePrivateAccess();

  if (!unlocked) return <LockedLandingScreen />;

  return (
    <View style={styles.root}>
      <AmbientBackdrop />
      <Tabs
        tabBar={(props) => <BottomNavigation {...props} />}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: 'transparent' },
          lazy: true,
          freezeOnBlur: true,
          animation: 'none',
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Home',
            tabBarIcon: ({ color }) => <AppIcon name="home" size={20} color={color} />,
          }}
        />
        <Tabs.Screen
          name="letters"
          options={{
            title: 'Letters',
            tabBarIcon: ({ color }) => <AppIcon name="mail" size={20} color={color} />,
          }}
        />
        <Tabs.Screen
          name="shayari"
          options={{
            title: 'Shayari',
            tabBarIcon: ({ color }) => <AppIcon name="book-open" size={20} color={color} />,
          }}
        />
        <Tabs.Screen
          name="gallery"
          options={{
            title: 'Gallery',
            tabBarIcon: ({ color }) => <AppIcon name="image" size={20} color={color} />,
          }}
        />
        <Tabs.Screen
          name="bookmarks"
          options={{
            title: 'Bookmarks',
            tabBarLabel: 'Saved',
            tabBarIcon: ({ color, focused }) => (
              <AppIcon name={focused ? 'bookmark-filled' : 'bookmark'} size={20} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="liked"
          options={{
            title: 'Liked',
            tabBarIcon: ({ color, focused }) => (
              <AppIcon name={focused ? 'heart-filled' : 'heart'} size={20} color={color} />
            ),
          }}
        />
      </Tabs>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0D0018',
  },
  lockedRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0D0018',
  },
  lockedTarget: {
    minWidth: 120,
    minHeight: 120,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockedName: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
});
