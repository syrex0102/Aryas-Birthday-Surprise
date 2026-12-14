import React from 'react';
import { Redirect } from 'expo-router';
import { usePrivateAccess } from './PrivateAccessContext';

export default function PrivateContentGate({
  children,
}: {
  children: React.ReactNode;
  sectionLabel?: string;
}) {
  const { ready, unlocked } = usePrivateAccess();
  if (!ready) return null;
  if (!unlocked) return <Redirect href="/(tabs)" />;
  return <>{children}</>;
}
