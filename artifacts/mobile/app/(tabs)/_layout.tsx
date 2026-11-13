import React from 'react';
import { Platform, StyleSheet, useColorScheme, View } from 'react-native';
import AppIcon from '@/components/AppIcon';
import { BlurView } from 'expo-blur';
import { Tabs } from 'expo-router';

export default function TabLayout() {
  const isDark = true; // Always dark for this romantic app

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: '#FF1493',
        tabBarInactiveTintColor: '#6B3060',
        headerShown: false,
        tabBarStyle: {
          position: 'absolute',
          backgroundColor: Platform.OS === 'ios' ? 'transparent' : '#0D0018',
          borderTopWidth: 0,
          borderTopColor: 'transparent',
          elevation: 0,
          height: Platform.OS === 'web' ? 84 : 70,
          paddingBottom: Platform.OS === 'web' ? 34 : 10,
          shadowColor: '#FF1493',
          shadowOffset: { width: 0, height: -2 },
          shadowOpacity: 0.3,
          shadowRadius: 12,
        },
        tabBarBackground: () =>
          Platform.OS === 'ios' ? (
            <BlurView
              intensity={80}
              tint="dark"
              style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(13,0,24,0.85)' }]}
            />
          ) : (
            <View
              style={[
                StyleSheet.absoluteFill,
                {
                  backgroundColor: '#0D0018',
                  borderTopWidth: 1,
                  borderTopColor: 'rgba(255,20,147,0.2)',
                },
              ]}
            />
          ),
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          letterSpacing: 0.3,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => (
            <AppIcon name="home" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="letters"
        options={{
          title: 'Letters',
          tabBarIcon: ({ color, size }) => (
            <AppIcon name="mail" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="shayari"
        options={{
          title: 'Shayari',
          tabBarIcon: ({ color, size }) => (
            <AppIcon name="book-open" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="gallery"
        options={{
          title: 'Gallery',
          tabBarIcon: ({ color, size }) => (
            <AppIcon name="image" size={size} color={color} />
          ),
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
  );
}
