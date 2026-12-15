import React, { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { LikesProvider } from '@/context/LikesContext';
import { BookmarksProvider } from '@/context/BookmarksContext';
import { LettersExperienceProvider } from '@/context/LettersExperienceContext';
import { PrivateSpaceProvider } from '@/context/PrivateSpaceContext';
import { GalleryViewProvider } from '@/components/gallery/GalleryViewContext';
import { AdaptivePerformanceProvider } from '@/modules/adaptive-performance';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { setAudioModeAsync } from 'expo-audio';
import { PrivateAccessProvider } from '@/modules/private-vault/PrivateAccessContext';
import { VaultSyncProvider } from '@/modules/private-vault/VaultSyncContext';
import { AppDisguise } from '@/modules/app-disguise';
import { MusicPlayerProvider } from '@/context/MusicPlayerContext';
import { CallManagerProvider } from '@/services/calls/CallManagerContext';
import { CallOverlay } from '@/components/messenger/CallOverlay';
import { SharedMusicSyncCoordinator } from '@/components/audio/SharedMusicSyncCoordinator';

SplashScreen.preventAutoHideAsync();

function RootLayoutNav() {
  return (
    <>
      <StatusBar style="light" backgroundColor="#0D0018" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#0D0018' } }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="messenger"
          options={{ headerShown: false, animation: 'slide_from_right' }}
        />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  useEffect(() => {
    void setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    }).catch((error) => console.warn('Audio session could not be configured:', error));
  }, []);

  useEffect(() => {
    void SplashScreen.hideAsync();
    void AppDisguise.syncTaskDescription();
  }, []);

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <AdaptivePerformanceProvider>
          <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#0D0018' }}>
            <PrivateAccessProvider>
              <MusicPlayerProvider>
                <LikesProvider>
                  <BookmarksProvider>
                    <LettersExperienceProvider>
                      <PrivateSpaceProvider>
                        <CallManagerProvider>
                          <VaultSyncProvider>
                            <KeyboardProvider>
                              <GalleryViewProvider>
                                <RootLayoutNav />
                                <SharedMusicSyncCoordinator />
                                <CallOverlay />
                              </GalleryViewProvider>
                            </KeyboardProvider>
                          </VaultSyncProvider>
                        </CallManagerProvider>
                      </PrivateSpaceProvider>
                    </LettersExperienceProvider>
                  </BookmarksProvider>
                </LikesProvider>
              </MusicPlayerProvider>
            </PrivateAccessProvider>
          </GestureHandlerRootView>
        </AdaptivePerformanceProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
