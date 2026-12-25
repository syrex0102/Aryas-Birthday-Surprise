import React, { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { ThemePreferenceProvider } from '@/context/ThemePreferenceContext';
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
import { AppDialogHost } from '@/components/AppDialogHost';
import { SharedMusicSyncCoordinator } from '@/components/audio/SharedMusicSyncCoordinator';
import { ProfileAvatarSyncCoordinator } from '@/services/profile/profileAvatarSync';
import { CarromProvider } from '@/context/CarromContext';
import { CarromInviteBanner } from '@/components/carrom/CarromInviteBanner';
import CelebrationOverlay from '@/components/common/CelebrationOverlay';
import { InAppNotificationHost } from '@/components/ui/InAppNotificationHost';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';
import { enableFreeze } from 'react-native-screens';

// Freeze inactive tab screens so only the visible tab runs JS work.
// This keeps the bottom bar and tab switches smooth.
enableFreeze(true);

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
        <Stack.Screen
          name="carrom"
          options={{ headerShown: false, animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="games"
          options={{ headerShown: false, animation: 'slide_from_right' }}
        />
        <Stack.Screen
          name="ludo"
          options={{ headerShown: false, animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="snakes"
          options={{ headerShown: false, animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="rope"
          options={{ headerShown: false, animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="dots"
          options={{ headerShown: false, animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="connect4"
          options={{ headerShown: false, animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="cardmatch"
          options={{ headerShown: false, animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="tictactoe"
          options={{ headerShown: false, animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="airhockey"
          options={{ headerShown: false, animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="chess"
          options={{ headerShown: false, animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="tournaments"
          options={{ headerShown: false, animation: 'slide_from_right' }}
        />
        <Stack.Screen
          name="collection"
          options={{ headerShown: false, animation: 'slide_from_right' }}
        />
        <Stack.Screen
          name="player-profile"
          options={{ headerShown: false, animation: 'slide_from_right' }}
        />
        <Stack.Screen
          name="journey"
          options={{ headerShown: false, animation: 'slide_from_right' }}
        />
        <Stack.Screen
          name="surprises"
          options={{ headerShown: false, animation: 'slide_from_right' }}
        />
        <Stack.Screen
          name="bucket-list"
          options={{ headerShown: false, animation: 'slide_from_right' }}
        />
        <Stack.Screen
          name="achievements"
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
    void SplashScreen.hideAsync().catch(() => undefined);
    void AppDisguise.syncTaskDescription().catch(() => undefined);
  }, []);

  // Open the Messenger or Game Lounge screen when the user taps a notification.
  useEffect(() => {
    let handled = false;
    const openFromResponse = (response: Notifications.NotificationResponse | null) => {
      if (!response || handled) return;
      const data = response.notification.request.content.data as {
        type?: string;
        gameType?: string;
      } | null;
      if (data?.type === 'game_invite') {
        handled = true;
        router.push('/games' as never);
        return;
      }
      if (data?.type !== 'chat_message' && data?.type !== 'incoming_call') return;
      handled = true;
      router.push('/messenger');
    };
    void Notifications.getLastNotificationResponseAsync()
      .then(openFromResponse)
      .catch(() => undefined);
    const sub = Notifications.addNotificationResponseReceivedListener(openFromResponse);
    return () => sub.remove();
  }, []);

  // A remote call_dismiss push stops an active ring when the call is cancelled,
  // rejected, answered on another device, or times out.
  useEffect(() => {
    const received = Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data as { type?: string } | null;
      if (data?.type !== 'call_dismiss') return;
      void Notifications.dismissNotificationAsync(notification.request.identifier).catch(() => undefined);
      if (AaruAudioSystem.hasNativeIncomingCallRing()) {
        void AaruAudioSystem.stopIncomingCallRing().catch(() => undefined);
      }
    });
    return () => received.remove();
  }, []);

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <ThemePreferenceProvider>
        <AdaptivePerformanceProvider>
          <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#0D0018' }}>
            <PrivateAccessProvider>
              <MusicPlayerProvider>
                <LikesProvider>
                  <BookmarksProvider>
                    <LettersExperienceProvider>
                      <PrivateSpaceProvider>
                        <CarromProvider>
                          <CallManagerProvider>
                            <VaultSyncProvider>
                              <KeyboardProvider>
                                <GalleryViewProvider>
                                  <RootLayoutNav />
                                  <SharedMusicSyncCoordinator />
                                  <ProfileAvatarSyncCoordinator />
                                  <CarromInviteBanner />
                                  <CallOverlay />
                                  <CelebrationOverlay />
                                  <InAppNotificationHost />
                                  <AppDialogHost />
                                </GalleryViewProvider>
                              </KeyboardProvider>
                            </VaultSyncProvider>
                          </CallManagerProvider>
                        </CarromProvider>
                      </PrivateSpaceProvider>
                    </LettersExperienceProvider>
                  </BookmarksProvider>
                </LikesProvider>
              </MusicPlayerProvider>
            </PrivateAccessProvider>
          </GestureHandlerRootView>
        </AdaptivePerformanceProvider>
        </ThemePreferenceProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
