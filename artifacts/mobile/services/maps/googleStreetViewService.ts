function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export type StreetViewCheckStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'nearby_available'
  | 'no_coverage'
  | 'api_config_error'
  | 'billing_or_quota_error'
  | 'network_error'
  | 'viewer_error';

export interface StreetViewCheckResult {
  status: StreetViewCheckStatus;
  requestedLatitude: number;
  requestedLongitude: number;
  panoId: string | null;
  panoLatitude: number | null;
  panoLongitude: number | null;
  distanceMeters: number | null;
  copyright: string | null;
  captureDate: string | null;
  message: string;
  searchRadiusMeters: number;
  canOpenNativeViewer: boolean;
}

export interface GoogleStreetViewMetadataResponse {
  status?: string;
  error_message?: string;
  pano_id?: string;
  copyright?: string;
  date?: string;
  location?: {
    lat?: number;
    lng?: number;
  };
}

export function classifyMetadataFailureStatus(
  apiStatus: string,
  errorMessage?: string | null,
): 'no_coverage' | 'api_config_error' | 'billing_or_quota_error' {
  const s = (apiStatus || '').trim().toUpperCase();
  const msg = (errorMessage || '').toLowerCase();

  if (s === 'ZERO_RESULTS' || s === 'NOT_FOUND') {
    return 'no_coverage';
  }
  if (s === 'OVER_DAILY_LIMIT' || s === 'OVER_QUERY_LIMIT') {
    return 'billing_or_quota_error';
  }
  if (
    msg.includes('billing') ||
    msg.includes('quota') ||
    msg.includes('exceeded') ||
    msg.includes('payment')
  ) {
    return 'billing_or_quota_error';
  }
  if (
    s === 'REQUEST_DENIED' ||
    s === 'INVALID_REQUEST' ||
    msg.includes('api key') ||
    msg.includes('not authorized') ||
    msg.includes('referer') ||
    msg.includes('android') ||
    msg.includes('api project')
  ) {
    return 'api_config_error';
  }
  return 'api_config_error';
}

export function evaluateStreetViewMetadataPayload(
  raw: unknown,
  requestedLat: number,
  requestedLng: number,
  searchRadiusMeters: number,
): StreetViewCheckResult {
  if (!raw || typeof raw !== 'object') {
    return {
      status: 'network_error',
      requestedLatitude: requestedLat,
      requestedLongitude: requestedLng,
      panoId: null,
      panoLatitude: null,
      panoLongitude: null,
      distanceMeters: null,
      copyright: null,
      captureDate: null,
      message: 'Received malformed Street View metadata response from Google Maps.',
      searchRadiusMeters,
      canOpenNativeViewer: false,
    };
  }

  const data = raw as GoogleStreetViewMetadataResponse;
  const apiStatus = String(data.status || '').trim().toUpperCase();

  if (apiStatus === 'OK') {
    const panoLat = Number(data.location?.lat);
    const panoLng = Number(data.location?.lng);
    const validCoords = Number.isFinite(panoLat) && Number.isFinite(panoLng);
    const distanceMeters = validCoords
      ? Math.round(haversineMeters(requestedLat, requestedLng, panoLat, panoLng))
      : 0;
    const isExact = distanceMeters <= 35;

    return {
      status: isExact ? 'available' : 'nearby_available',
      requestedLatitude: requestedLat,
      requestedLongitude: requestedLng,
      panoId: typeof data.pano_id === 'string' && data.pano_id.trim() ? data.pano_id.trim() : null,
      panoLatitude: validCoords ? panoLat : requestedLat,
      panoLongitude: validCoords ? panoLng : requestedLng,
      distanceMeters,
      copyright: typeof data.copyright === 'string' ? data.copyright : null,
      captureDate: typeof data.date === 'string' ? data.date : null,
      message: isExact
        ? 'Google Street View imagery available here.'
        : `No exact panorama on this spot; closest Street View is ${distanceMeters} m away.`,
      searchRadiusMeters,
      canOpenNativeViewer: true,
    };
  }

  const classified = classifyMetadataFailureStatus(apiStatus, data.error_message);
  if (classified === 'no_coverage') {
    return {
      status: 'no_coverage',
      requestedLatitude: requestedLat,
      requestedLongitude: requestedLng,
      panoId: null,
      panoLatitude: null,
      panoLongitude: null,
      distanceMeters: null,
      copyright: null,
      captureDate: null,
      message: `No Google Street View imagery coverage within ${searchRadiusMeters} m of this location.`,
      searchRadiusMeters,
      canOpenNativeViewer: false,
    };
  }

  if (classified === 'billing_or_quota_error') {
    return {
      status: 'billing_or_quota_error',
      requestedLatitude: requestedLat,
      requestedLongitude: requestedLng,
      panoId: null,
      panoLatitude: null,
      panoLongitude: null,
      distanceMeters: null,
      copyright: null,
      captureDate: null,
      message:
        data.error_message?.trim() ||
        'Google Maps Platform billing or quota limit prevents Street View requests.',
      searchRadiusMeters,
      canOpenNativeViewer: false,
    };
  }

  return {
    status: 'api_config_error',
    requestedLatitude: requestedLat,
    requestedLongitude: requestedLng,
    panoId: null,
    panoLatitude: null,
    panoLongitude: null,
    distanceMeters: null,
    copyright: null,
    captureDate: null,
    message:
      data.error_message?.trim() ||
      'Google Street View API key or restriction configuration error.',
    searchRadiusMeters,
    canOpenNativeViewer: false,
  };
}

async function queryMetadataOnce(
  lat: number,
  lng: number,
  radiusMeters: number,
  apiKey: string,
  androidHeaders?: { packageName?: string; certSha1?: string | null },
): Promise<StreetViewCheckResult> {
  const params = new URLSearchParams({
    location: `${lat.toFixed(6)},${lng.toFixed(6)}`,
    radius: String(radiusMeters),
    source: 'outdoor',
    key: apiKey,
  });

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (androidHeaders?.packageName) {
    headers['X-Android-Package'] = androidHeaders.packageName;
  }
  if (androidHeaders?.certSha1) {
    headers['X-Android-Cert'] = androidHeaders.certSha1;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(
      `https://maps.googleapis.com/maps/api/streetview/metadata?${params.toString()}`,
      { headers, signal: controller.signal },
    );
    clearTimeout(timer);
    if (!res.ok) {
      return {
        status: res.status === 403 ? 'api_config_error' : 'network_error',
        requestedLatitude: lat,
        requestedLongitude: lng,
        panoId: null,
        panoLatitude: null,
        panoLongitude: null,
        distanceMeters: null,
        copyright: null,
        captureDate: null,
        message: `Google Street View metadata request returned HTTP ${res.status}.`,
        searchRadiusMeters: radiusMeters,
        canOpenNativeViewer: false,
      };
    }
    const json = (await res.json()) as unknown;
    return evaluateStreetViewMetadataPayload(json, lat, lng, radiusMeters);
  } catch {
    clearTimeout(timer);
    return {
      status: 'network_error',
      requestedLatitude: lat,
      requestedLongitude: lng,
      panoId: null,
      panoLatitude: null,
      panoLongitude: null,
      distanceMeters: null,
      copyright: null,
      captureDate: null,
      message: 'Network error while checking Google Street View coverage.',
      searchRadiusMeters: radiusMeters,
      canOpenNativeViewer: false,
    };
  }
}

/**
 * Checks real Google Street View metadata coverage progressively (50m -> 250m -> 1000m)
 * before opening the viewer, distinguishing no-coverage from missing keys, billing, or network errors.
 */
export async function checkGoogleStreetViewCoverage(options: {
  latitude: number;
  longitude: number;
  apiKey: string;
  hasManifestKey: boolean;
  packageName?: string;
  certSha1?: string | null;
}): Promise<StreetViewCheckResult> {
  const { latitude, longitude, apiKey, hasManifestKey, packageName, certSha1 } = options;
  const trimmedKey = apiKey.trim();

  if (!trimmedKey && !hasManifestKey) {
    return {
      status: 'api_config_error',
      requestedLatitude: latitude,
      requestedLongitude: longitude,
      panoId: null,
      panoLatitude: null,
      panoLongitude: null,
      distanceMeters: null,
      copyright: null,
      captureDate: null,
      message:
        'Google Maps Platform API key is not configured for this build. Enable Maps SDK for Android and Street View Static API in Google Cloud Console and add your Android key.',
      searchRadiusMeters: 50,
      canOpenNativeViewer: false,
    };
  }

  // Manifest key present natively without a REST-accessible JS key:
  // allow opening the native Android StreetViewPanoramaView directly at 150m radius;
  // StreetViewPanoramaView itself validates coverage via onStreetViewPanoramaChange.
  if (!trimmedKey && hasManifestKey) {
    return {
      status: 'available',
      requestedLatitude: latitude,
      requestedLongitude: longitude,
      panoId: null,
      panoLatitude: latitude,
      panoLongitude: longitude,
      distanceMeters: 0,
      copyright: null,
      captureDate: null,
      message: 'Checking panorama via native Android Google Street View SDK…',
      searchRadiusMeters: 150,
      canOpenNativeViewer: true,
    };
  }

  for (const radius of [50, 250, 1000]) {
    const attempt = await queryMetadataOnce(latitude, longitude, radius, trimmedKey, {
      packageName,
      certSha1,
    });
    if (attempt.status === 'available' || attempt.status === 'nearby_available') {
      return attempt;
    }
    if (
      attempt.status === 'api_config_error' ||
      attempt.status === 'billing_or_quota_error' ||
      attempt.status === 'network_error'
    ) {
      // If REST metadata is denied solely due to Android app-only key restriction while manifest key exists,
      // allow the native StreetViewPanoramaView SDK to verify coverage directly on Android.
      if (attempt.status === 'api_config_error' && hasManifestKey) {
        return {
          status: 'available',
          requestedLatitude: latitude,
          requestedLongitude: longitude,
          panoId: null,
          panoLatitude: latitude,
          panoLongitude: longitude,
          distanceMeters: 0,
          copyright: null,
          captureDate: null,
          message: 'Android-restricted key detected — loading panorama via Google Street View SDK…',
          searchRadiusMeters: 150,
          canOpenNativeViewer: true,
        };
      }
      return attempt;
    }
  }

  return {
    status: 'no_coverage',
    requestedLatitude: latitude,
    requestedLongitude: longitude,
    panoId: null,
    panoLatitude: null,
    panoLongitude: null,
    distanceMeters: null,
    copyright: null,
    captureDate: null,
    message:
      'No Google Street View imagery coverage exists within 1,000 m of this location.',
    searchRadiusMeters: 1000,
    canOpenNativeViewer: false,
  };
}
