import { Linking, Platform } from 'react-native';
import * as Location from 'expo-location';
import {
  buildAccuracyCirclePolygon,
  deriveAccuracyKind,
  formatCachedTimeLabel,
  getLocationStatusMessage,
  isValidCoordinatePair,
  normalizeHeadingDelta,
  type AccuracyKind,
  type CurrentLocationSnapshot,
  type LocationActivationState,
  type LocationFixResult,
  type LocationLookupStatus,
} from './locationHelpers';
export async function openSystemLocationSettings(): Promise<boolean> {
  if (Platform.OS === 'android') {
    try {
      await Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS');
      return true;
    } catch {
      // Fallback to app settings if OEM blocks direct location-source intent
    }
  }
  try {
    await Linking.openSettings();
    return true;
  } catch {
    return false;
  }
}

export async function openAppSettings(): Promise<boolean> {
  try {
    await Linking.openSettings();
    return true;
  } catch {
    return false;
  }
}

export {
  buildAccuracyCirclePolygon,
  deriveAccuracyKind,
  formatCachedTimeLabel,
  getLocationStatusMessage,
  isValidCoordinatePair,
  normalizeHeadingDelta,
  type AccuracyKind,
  type CurrentLocationSnapshot,
  type LocationActivationState,
  type LocationFixResult,
  type LocationLookupStatus,
};

export async function inspectLocationActivationState(): Promise<LocationActivationState> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    const granted = Boolean(perm.granted);
    const canAskAgain = Boolean(perm.canAskAgain);
    const servicesEnabled = await Location.hasServicesEnabledAsync();
    const androidAccuracy = (perm as { android?: { accuracy?: string } }).android?.accuracy;
    const precisionScope: 'fine' | 'coarse' | 'none' = !granted
      ? 'none'
      : androidAccuracy === 'coarse'
      ? 'coarse'
      : 'fine';
    return {
      granted,
      canAskAgain,
      servicesEnabled,
      permanentlyDenied: !granted && !canAskAgain,
      precisionScope,
      needsActivationPrompt: !granted || !servicesEnabled,
    };
  } catch {
    return {
      granted: false,
      canAskAgain: true,
      servicesEnabled: false,
      permanentlyDenied: false,
      precisionScope: 'none',
      needsActivationPrompt: true,
    };
  }
}

function toSnapshot(
  pos: Location.LocationObject,
  isCached: boolean,
): CurrentLocationSnapshot | null {
  const lat = pos?.coords?.latitude;
  const lng = pos?.coords?.longitude;
  if (!isValidCoordinatePair(lat, lng)) return null;

  const rawAcc = pos.coords.accuracy;
  const accuracyMeters =
    typeof rawAcc === 'number' && Number.isFinite(rawAcc) && rawAcc > 0 ? rawAcc : null;
  const rawHeading = pos.coords.heading;
  const headingDeg =
    typeof rawHeading === 'number' && Number.isFinite(rawHeading) && rawHeading >= 0
      ? rawHeading % 360
      : null;

  return {
    latitude: lat,
    longitude: lng,
    accuracyMeters,
    accuracyKind: deriveAccuracyKind(accuracyMeters),
    headingDeg,
    timestampMs: typeof pos.timestamp === 'number' && pos.timestamp > 0 ? pos.timestamp : Date.now(),
    isCached,
    sourceLabel: isCached ? 'Cached Device Location' : 'Foreground Device Location',
  };
}

/**
 * Foreground-only one-shot location fix triggered solely by an explicit user tap.
 * Never requests ACCESS_BACKGROUND_LOCATION or starts background location updates.
 */
export async function fetchForegroundDeviceLocation(options?: {
  attemptEnableServices?: boolean;
  onStatus?: (status: LocationLookupStatus, snapshot?: CurrentLocationSnapshot | null) => void;
}): Promise<LocationFixResult> {
  const emit = options?.onStatus;
  try {
    emit?.('requesting_permission', null);
    let perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) {
      perm = await Location.requestForegroundPermissionsAsync();
    }
    if (!perm.granted) {
      const permanentlyDenied = !perm.canAskAgain;
      const msg = permanentlyDenied
        ? 'Location permission is turned off in Android App Settings.'
        : getLocationStatusMessage('permission_denied');
      emit?.('permission_denied', null);
      return {
        status: 'permission_denied',
        snapshot: null,
        message: msg,
        canAskAgain: perm.canAskAgain,
        permanentlyDenied,
      };
    }

    let servicesEnabled = await Location.hasServicesEnabledAsync();
    if (!servicesEnabled && options?.attemptEnableServices !== false) {
      try {
        await Location.enableNetworkProviderAsync();
        servicesEnabled = await Location.hasServicesEnabledAsync();
      } catch {
        servicesEnabled = await Location.hasServicesEnabledAsync();
      }
    }

    if (!servicesEnabled) {
      const msg = getLocationStatusMessage('services_disabled');
      emit?.('services_disabled', null);
      return {
        status: 'services_disabled',
        snapshot: null,
        message: msg,
        needsSystemSettings: true,
      };
    }

    emit?.('obtaining_location', null);

    let cachedSnap: CurrentLocationSnapshot | null = null;
    try {
      const lastKnown = await Location.getLastKnownPositionAsync({
        maxAge: 180_000,
        requiredAccuracy: 800,
      });
      if (lastKnown) {
        cachedSnap = toSnapshot(lastKnown, true);
        if (cachedSnap) {
          emit?.('obtaining_location', cachedSnap);
        }
      }
    } catch {
      // Ignore cached lookup failure and proceed directly to active fix.
    }

    const freshPromise = Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });
    const timeoutPromise = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), 11_000),
    );
    const freshObj = await Promise.race([freshPromise, timeoutPromise]);
    const freshSnap = freshObj ? toSnapshot(freshObj, false) : null;

    if (freshSnap) {
      const msg = getLocationStatusMessage('location_found', freshSnap);
      emit?.('location_found', freshSnap);
      return { status: 'location_found', snapshot: freshSnap, message: msg };
    }

    if (cachedSnap) {
      const msg = getLocationStatusMessage('location_found', cachedSnap);
      emit?.('location_found', cachedSnap);
      return { status: 'location_found', snapshot: cachedSnap, message: msg };
    }

    const unavailableMsg = getLocationStatusMessage('location_unavailable');
    emit?.('location_unavailable', null);
    return { status: 'location_unavailable', snapshot: null, message: unavailableMsg };
  } catch {
    const errMsg = getLocationStatusMessage('error');
    emit?.('error', null);
    return { status: 'error', snapshot: null, message: errMsg };
  }
}

export async function subscribeForegroundHeading(
  onHeading: (headingDeg: number) => void,
): Promise<() => void> {
  let active = true;
  let lastAccepted: number | null = null;
  let sub: Location.LocationSubscription | null = null;
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted || !active) return () => {};
    sub = await Location.watchHeadingAsync((heading) => {
      if (!active) return;
      const raw =
        Number.isFinite(heading.trueHeading) && heading.trueHeading >= 0
          ? heading.trueHeading
          : heading.magHeading;
      const smoothed = normalizeHeadingDelta(lastAccepted, raw);
      if (smoothed !== null && smoothed !== lastAccepted) {
        lastAccepted = smoothed;
        onHeading(smoothed);
      }
    });
  } catch {
    return () => {};
  }
  return () => {
    active = false;
    try {
      sub?.remove();
    } catch {
      // Ignore sensor cleanup error on unmount
    }
  };
}
