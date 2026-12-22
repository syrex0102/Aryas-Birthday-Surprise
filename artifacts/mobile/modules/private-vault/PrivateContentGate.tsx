import React from 'react';
import { Redirect } from 'expo-router';
import { usePrivateAccess } from './PrivateAccessContext';
import { ErrorBoundary } from '@/components/ErrorBoundary';

export default function PrivateContentGate({
  children,
}: {
  children: React.ReactNode;
  sectionLabel?: string;
}) {
  const { ready, unlocked } = usePrivateAccess();
  if (!ready) return null;
  if (!unlocked) return <Redirect href="/(tabs)" />;
  // Local ErrorBoundary keeps any transient screen error isolated to this section
  // so it can never unmount PrivateAccessProvider and kick the user back to the
  // 7-tap disguise screen + fingerprint prompt.
  return <ErrorBoundary>{children}</ErrorBoundary>;
}
