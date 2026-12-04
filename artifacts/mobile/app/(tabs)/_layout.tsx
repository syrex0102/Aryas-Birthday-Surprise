import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router';
import AppIcon from '@/components/AppIcon';
import AmbientBackdrop from '@/components/AmbientBackdrop';
import BottomNavigation from '@/components/BottomNavigation';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';

export default function TabLayout() {
  const { unlocked } = usePrivateAccess();

  return (
    <View style={styles.root}>
      <AmbientBackdrop />
      <Tabs
        tabBar={(props) => unlocked ? <BottomNavigation {...props} /> : null}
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
});
