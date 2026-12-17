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
import { router, Stack } from 'expo-router';
import * as Notifications from 'expo-notifications';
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
import { ProfileAvatarSyncCoordinator } from '@/services/profile/profileAvatarSync';

SplashScreen.preventAutoHideAsync();

// Show private message and call notifications while the app is in the foreground.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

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

  // Open the Messenger screen when the user taps a private message notification.
  useEffect(() => {
    let handled = false;
    const openFromResponse = (response: Notifications.NotificationResponse | null) => {
      if (!response || handled) return;
      const data = response.notification.request.content.data as { type?: string } | null;
      if (data?.type !== 'chat_message') return;
      handled = true;
      router.push('/messenger');
    };
    void Notifications.getLastNotificationResponseAsync()
      .then(openFromResponse)
      .catch(() => undefined);
    const sub = Notifications.addNotificationResponseReceivedListener(openFromResponse);
    return () => sub.remove();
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
                                <ProfileAvatarSyncCoordinator />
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
