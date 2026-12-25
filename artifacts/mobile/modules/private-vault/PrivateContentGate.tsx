import React from 'react';
import { View } from 'react-native';
import { Redirect, useSegments } from 'expo-router';
import { usePrivateAccess } from './PrivateAccessContext';
import { ErrorBoundary } from '@/components/ErrorBoundary';

export default function PrivateContentGate({
  children,
}: {
  children: React.ReactNode;
  sectionLabel?: string;
}) {
  const { ready, unlocked } = usePrivateAccess();
  const segments = useSegments();
  if (!ready) return null;
  if (!unlocked) {
    // Inside `(tabs)`, TabLayout already swaps in LockedLandingScreen and preserves
    // `lastActiveTabRoute`. Emitting `<Redirect href="/(tabs)" />` there resets
    // active tab state back to Home (`index`). Only redirect non-tab stack routes.
    if (segments[0] === '(tabs)') {
      return <View style={{ flex: 1, backgroundColor: '#0D0018' }} />;
    }
    return <Redirect href="/(tabs)" />;
  }
  // Local ErrorBoundary keeps any transient screen error isolated to this section
  // so it can never unmount PrivateAccessProvider and kick the user back to the
  // 7-tap disguise screen + fingerprint prompt.
  return <ErrorBoundary>{children}</ErrorBoundary>;
}
