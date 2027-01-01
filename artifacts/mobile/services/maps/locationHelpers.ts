export type LocationLookupStatus =
  | 'idle'
  | 'requesting_permission'
  | 'obtaining_location'
  | 'location_found'
  | 'location_unavailable'
  | 'permission_denied'
  | 'services_disabled'
  | 'error';

export type AccuracyKind = 'gps' | 'approximate' | 'unknown';

export interface CurrentLocationSnapshot {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  accuracyKind: AccuracyKind;
  headingDeg: number | null;
  timestampMs: number;
  isCached: boolean;
  sourceLabel: string;
}

export interface LocationFixResult {
  status: LocationLookupStatus;
  snapshot: CurrentLocationSnapshot | null;
  message: string;
  canAskAgain?: boolean;
  permanentlyDenied?: boolean;
  needsSystemSettings?: boolean;
}

export interface LocationActivationState {
  granted: boolean;
  canAskAgain: boolean;
  servicesEnabled: boolean;
  permanentlyDenied: boolean;
  precisionScope: 'fine' | 'coarse' | 'none';
  needsActivationPrompt: boolean;
}

const EARTH_RADIUS_METERS = 6378137;

export function isValidCoordinatePair(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function deriveAccuracyKind(accuracyMeters: number | null | undefined): AccuracyKind {
  if (typeof accuracyMeters !== 'number' || !Number.isFinite(accuracyMeters) || accuracyMeters <= 0) {
    return 'unknown';
  }
  return accuracyMeters <= 35 ? 'gps' : 'approximate';
}

export function formatCachedTimeLabel(timestampMs: number): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return 'earlier';
  const d = new Date(timestampMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function getLocationStatusMessage(
  status: LocationLookupStatus,
  snapshot?: CurrentLocationSnapshot | null,
): string {
  switch (status) {
    case 'idle':
      return 'Tap location button to find where you are';
    case 'requesting_permission':
      return 'Requesting foreground location permission…';
    case 'obtaining_location':
      return 'Obtaining current device location…';
    case 'location_found':
      if (!snapshot) return 'Current location ready';
      if (snapshot.isCached) {
        return `Cached fix (${formatCachedTimeLabel(snapshot.timestampMs)})`;
      }
      if (snapshot.accuracyMeters != null) {
        const prefix = snapshot.accuracyKind === 'gps' ? 'GPS' : 'Approx.';
        return `${prefix} ±${Math.round(snapshot.accuracyMeters)}m`;
      }
      return 'Live device location ready';
    case 'location_unavailable':
      return 'Current location unavailable right now. Move near a window or retry.';
    case 'permission_denied':
      return 'Location permission denied. Manual pinning still works normally.';
    case 'services_disabled':
      return 'Android location services are turned off. Enable GPS/Location to locate.';
    case 'error':
      return 'Could not read device location from Android provider.';
  }
}

/**
 * Generates a geodesic GeoJSON polygon circle matching real horizontal accuracy
 * in meters so no fake or exaggerated accuracy ring is ever shown.
 */
export function buildAccuracyCirclePolygon(
  longitude: number,
  latitude: number,
  accuracyMeters: number | null | undefined,
  steps = 48,
): GeoJSON.FeatureCollection {
  if (
    !isValidCoordinatePair(latitude, longitude) ||
    typeof accuracyMeters !== 'number' ||
    !Number.isFinite(accuracyMeters) ||
    accuracyMeters <= 2 ||
    accuracyMeters > 50000
  ) {
    return { type: 'FeatureCollection', features: [] };
  }

  const clampedSteps = Math.max(16, Math.min(96, Math.round(steps)));
  const latRad = (latitude * Math.PI) / 180;
  const lngScale = Math.max(0.15, Math.cos(latRad));
  const ring: [number, number][] = [];

  for (let i = 0; i <= clampedSteps; i++) {
    const theta = (i / clampedSteps) * 2 * Math.PI;
    const dLat = ((accuracyMeters * Math.sin(theta)) / EARTH_RADIUS_METERS) * (180 / Math.PI);
    const dLng =
      ((accuracyMeters * Math.cos(theta)) / (EARTH_RADIUS_METERS * lngScale)) * (180 / Math.PI);
    ring.push([longitude + dLng, latitude + dLat]);
  }

  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { accuracyMeters: Math.round(accuracyMeters) },
        geometry: {
          type: 'Polygon',
          coordinates: [ring],
        },
      },
    ],
  };
}

export function normalizeHeadingDelta(prevDeg: number | null, nextDeg: number): number | null {
  if (!Number.isFinite(nextDeg) || nextDeg < 0) return prevDeg;
  const wrapped = ((nextDeg % 360) + 360) % 360;
  if (prevDeg === null) return wrapped;
  const diff = Math.abs((((wrapped - prevDeg) % 360) + 540) % 360 - 180);
  return diff >= 3 ? wrapped : prevDeg;
}
