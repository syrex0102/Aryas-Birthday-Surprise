import React, { useEffect, useState } from 'react';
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
import { router, Stack, usePathname, useRootNavigationState } from 'expo-router';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { setAudioModeAsync } from 'expo-audio';
import { PrivateAccessProvider, usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import { loadLastAppRoute, saveLastAppRoute } from '@/services/navigation/lastSectionNavigation';
import { VaultSyncProvider } from '@/modules/private-vault/VaultSyncContext';
import { AppDisguise } from '@/modules/app-disguise';
import { MusicPlayerProvider } from '@/context/MusicPlayerContext';
import { CallManagerProvider } from '@/services/calls/CallManagerContext';
import { CallOverlay } from '@/components/messenger/CallOverlay';
import { AppDialogHost } from '@/components/AppDialogHost';
import { SharedMusicSyncCoordinator } from '@/components/audio/SharedMusicSyncCoordinator';
import { MediaBridgeRuntimeHost } from '@/components/features/MediaBridgeRuntimeHost';
import { ProfileAvatarSyncCoordinator } from '@/services/profile/profileAvatarSync';
import { CarromProvider } from '@/context/CarromContext';
import { CarromInviteBanner } from '@/components/carrom/CarromInviteBanner';
import CelebrationOverlay from '@/components/common/CelebrationOverlay';
import { InAppNotificationHost } from '@/components/ui/InAppNotificationHost';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import {
  canDispatchStartupNavigation,
  resolveNotificationTargetRoute,
  type StartupNotificationRoute,
} from '@/services/navigation/startupGuards';
import { enableFreeze } from 'react-native-screens';

// Freeze inactive tab screens so only the visible tab runs JS work.
// Guarded so early headless/native activity recreation can never crash startup.
try {
  enableFreeze(true);
} catch (error) {
  console.warn('Screen freeze setup skipped:', error);
}

try {
  void SplashScreen.preventAutoHideAsync().catch(() => undefined);
} catch {
  // Splash screen may already be dismissed on warm Activity resume.
}

try {
  // Show private message and call notifications while the app is in the foreground.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
} catch (error) {
  console.warn('Notification handler registration skipped:', error);
}

function ThemedGestureRoot({ children }: { children: React.ReactNode }) {
  const theme = useSanctuaryTheme();
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.bgPage }}>
      {children}
    </GestureHandlerRootView>
  );
}

function RootLayoutNav() {
  const theme = useSanctuaryTheme();
  const pathname = usePathname();
  const { unlocked } = usePrivateAccess();
  const restoredStackRef = React.useRef(false);

  // Preserve open non-tab stack routes (e.g. /messenger, /games, /tournaments)
  // across Android activity recreation / timeout re-unlock while keeping locked launch strict.
  useEffect(() => {
    if (!unlocked) {
      restoredStackRef.current = false;
      return;
    }
    if (!restoredStackRef.current) {
      restoredStackRef.current = true;
      void loadLastAppRoute().then((savedRoute) => {
        if (savedRoute && (pathname === '/' || pathname === '/(tabs)' || pathname === '/index')) {
          try {
            router.navigate(savedRoute as never);
          } catch {
            // Safe ignore if navigator not mounted
          }
        }
      });
      return;
    }
    if (pathname) {
      void saveLastAppRoute(pathname);
    }
  }, [pathname, unlocked]);

  return (
    <>
      <StatusBar style={theme.isLight ? 'dark' : 'light'} />
      <Stack screenOptions={{ headerShown: false, freezeOnBlur: true, contentStyle: { backgroundColor: theme.bgPage } }}>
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
          name="mystery-envelope"
          options={{ headerShown: false, animation: 'slide_from_right' }}
        />
        <Stack.Screen
          name="constellation"
          options={{ headerShown: false, animation: 'slide_from_right' }}
        />
        <Stack.Screen
          name="scrapbook"
          options={{ headerShown: false, animation: 'slide_from_right' }}
        />
        <Stack.Screen
          name="heartbeat"
          options={{ headerShown: false, animation: 'slide_from_right' }}
        />
        <Stack.Screen
          name="date-night"
          options={{ headerShown: false, animation: 'slide_from_right' }}
        />
        <Stack.Screen
          name="shared-canvas"
          options={{ headerShown: false, animation: 'slide_from_right' }}
        />
        <Stack.Screen
          name="keepsakes"
          options={{ headerShown: false, animation: 'slide_from_right' }}
        />
        <Stack.Screen
          name="flower-studio"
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
  const rootNavigationState = useRootNavigationState();
  const [pendingNotificationRoute, setPendingNotificationRoute] =
    useState<StartupNotificationRoute | null>(null);

  useEffect(() => {
    void setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    }).catch((error) => console.warn('Audio session could not be configured:', error));
  }, []);

  useEffect(() => {
    try {
      void SplashScreen.hideAsync().catch(() => undefined);
    } catch {
      // Ignore duplicate splash dismissal attempts.
    }
    try {
      void AppDisguise.syncTaskDescription().catch(() => undefined);
    } catch {
      // App disguise task description sync is best-effort on launch.
    }
  }, []);

  // Capture notification taps safely and queue navigation until RootNavigationState is mounted.
  useEffect(() => {
    let handledColdResponse = false;
    const queueFromResponse = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const targetRoute = resolveNotificationTargetRoute(
        response.notification.request.content.data,
      );
      if (!targetRoute) return;
      setPendingNotificationRoute(targetRoute);
    };

    try {
      void Notifications.getLastNotificationResponseAsync()
        .then((response) => {
          if (handledColdResponse || !response) return;
          handledColdResponse = true;
          queueFromResponse(response);
        })
        .catch(() => undefined);
    } catch {
      // Ignore notification cold-response check errors on unsupported contexts.
    }

    let sub: Notifications.EventSubscription | null = null;
    try {
      sub = Notifications.addNotificationResponseReceivedListener((response) => {
        try {
          queueFromResponse(response);
        } catch {
          // Malformed notification payloads must never crash launch or resume.
        }
      });
    } catch {
      sub = null;
    }

    return () => {
      try {
        sub?.remove();
      } catch {
        // Ignore cleanup failure on activity teardown.
      }
    };
  }, []);

  useEffect(() => {
    if (
      !canDispatchStartupNavigation({
        rootNavKey: rootNavigationState?.key,
        pendingRoute: pendingNotificationRoute,
      })
    ) {
      return;
    }
    const route = pendingNotificationRoute!;
    setPendingNotificationRoute(null);
    const timer = setTimeout(() => {
      try {
        router.push(route as never);
      } catch (error) {
        console.warn('Deferred notification navigation skipped:', error);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [pendingNotificationRoute, rootNavigationState?.key]);

  // A remote call_dismiss push stops an active ring when the call is cancelled,
  // rejected, answered on another device, or times out.
  useEffect(() => {
    let received: Notifications.EventSubscription | null = null;
    try {
      received = Notifications.addNotificationReceivedListener((notification) => {
        const data = notification.request.content.data as { type?: string } | null;
        if (data?.type !== 'call_dismiss') return;
        void Notifications.dismissNotificationAsync(notification.request.identifier).catch(() => undefined);
        if (AaruAudioSystem.hasNativeIncomingCallRing()) {
          void AaruAudioSystem.stopIncomingCallRing().catch(() => undefined);
        }
      });
    } catch {
      received = null;
    }
    return () => {
      try {
        received?.remove();
      } catch {
        // Ignore listener removal errors during shutdown.
      }
    };
  }, []);

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <ThemePreferenceProvider>
        <AdaptivePerformanceProvider>
          <ThemedGestureRoot>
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
                                  <ErrorBoundary>
                                    <RootLayoutNav />
                                  </ErrorBoundary>
                                  <SharedMusicSyncCoordinator />
                                  <MediaBridgeRuntimeHost />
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
          </ThemedGestureRoot>
        </AdaptivePerformanceProvider>
        </ThemePreferenceProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
