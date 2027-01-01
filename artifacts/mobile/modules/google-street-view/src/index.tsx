import React from 'react';
import { Platform, type ViewProps } from 'react-native';
import { requireOptionalNativeModule, requireNativeViewManager } from 'expo-modules-core';

export interface PanoramaChangeEventPayload {
  available: boolean;
  panoId: string | null;
  latitude: number | null;
  longitude: number | null;
  linksCount: number;
}

export interface PanoramaCameraChangePayload {
  bearing: number;
  tilt: number;
  zoom: number;
}

export interface GoogleMapsConfigDiagnostics {
  hasManifestApiKey: boolean;
  packageName: string;
  signingSha1Hex: string | null;
  googlePlayServicesAvailable: boolean;
  googlePlayServicesCode: number;
}

export interface GoogleStreetViewProps extends ViewProps {
  coordinate: { latitude: number; longitude: number };
  panoId?: string | null;
  radiusMeters?: number;
  streetNamesEnabled?: boolean;
  userNavigationEnabled?: boolean;
  zoomGesturesEnabled?: boolean;
  panningGesturesEnabled?: boolean;
  onPanoramaChange?: (ev: { nativeEvent: PanoramaChangeEventPayload }) => void;
  onPanoramaCameraChange?: (ev: { nativeEvent: PanoramaCameraChangePayload }) => void;
  onPanoramaError?: (ev: { nativeEvent: { message: string } }) => void;
}

interface NativeGoogleStreetViewModule {
  getGoogleMapsConfigDiagnostics(): Promise<GoogleMapsConfigDiagnostics>;
  openAndroidLocationSettings(): Promise<boolean>;
  openAppDetailsSettings(): Promise<boolean>;
}

const nativeModule =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<NativeGoogleStreetViewModule>('GoogleStreetView')
    : null;

let CachedNativePanoramaView: React.ComponentType<GoogleStreetViewProps> | null = null;
function getNativePanoramaView(): React.ComponentType<GoogleStreetViewProps> | null {
  if (Platform.OS !== 'android') return null;
  if (!CachedNativePanoramaView) {
    try {
      CachedNativePanoramaView = requireNativeViewManager<GoogleStreetViewProps>(
        'GoogleStreetView',
        'GoogleStreetViewExpoView',
      );
    } catch {
      return null;
    }
  }
  return CachedNativePanoramaView;
}

export const isGoogleStreetViewNativeAvailable = Boolean(nativeModule);

export async function getGoogleMapsConfigDiagnostics(): Promise<GoogleMapsConfigDiagnostics | null> {
  if (!nativeModule?.getGoogleMapsConfigDiagnostics) return null;
  try {
    return await nativeModule.getGoogleMapsConfigDiagnostics();
  } catch {
    return null;
  }
}

export async function openAndroidLocationSettings(): Promise<boolean> {
  if (!nativeModule?.openAndroidLocationSettings) return false;
  try {
    return await nativeModule.openAndroidLocationSettings();
  } catch {
    return false;
  }
}

export async function openAppDetailsSettings(): Promise<boolean> {
  if (!nativeModule?.openAppDetailsSettings) return false;
  try {
    return await nativeModule.openAppDetailsSettings();
  } catch {
    return false;
  }
}

export function GoogleStreetViewPanorama(props: GoogleStreetViewProps) {
  const NativeView = getNativePanoramaView();
  if (!NativeView) return null;
  return <NativeView {...props} />;
}
